import { mergeAttributes, Node, type Editor } from "@tiptap/core";
import { BOX_DEFAULT_H, BOX_DEFAULT_W, clampBox, moveBox, resizeBox, toPageDelta, type NoteBoxBounds, type NoteBoxRect } from "../core/noteBox";
import { PAGE_MARGIN_X, TEXT_W_PX } from "../ui/ribbon/rulerGeometry";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    noteBox: {
      /** Adds a text box after the block the caret is in, at (x, y) on the page, and focuses it. */
      insertNoteBox: (at: { x: number; y: number }) => ReturnType;
      updateNoteBox: (pos: number, attrs: Partial<NoteBoxRect> & { text?: string }) => ReturnType;
      removeNoteBox: (pos: number) => ReturnType;
    };
  }
}

/** Boxes may use the page's side margins but not leave the page. */
export const NOTE_BOX_BOUNDS: NoteBoxBounds = { minX: -PAGE_MARGIN_X, maxX: TEXT_W_PX + PAGE_MARGIN_X };

/** Set by `insertNoteBox`; the next box view to be built takes focus (a restored or pasted box must not). */
let focusNext = false;

const num = (el: HTMLElement, name: string, fallback: number): number => {
  const v = Number(el.getAttribute(name));
  return el.hasAttribute(name) && Number.isFinite(v) ? v : fallback;
};

/**
 * A free-floating plain-text box on the note page. It is a block in the document (so it saves with the note and undo works)
 * but drawn out of the text flow, at (x, y) from the text area's top left, so it never moves or reflows the text.
 */
export const NoteBox = Node.create({
  name: "noteBox",
  group: "block",
  atom: true,
  selectable: false,
  draggable: false,
  isolating: true,

  addAttributes() {
    return {
      x: { default: 0, parseHTML: (el: HTMLElement) => num(el, "data-x", 0) },
      y: { default: 0, parseHTML: (el: HTMLElement) => num(el, "data-y", 0) },
      w: { default: BOX_DEFAULT_W, parseHTML: (el: HTMLElement) => num(el, "data-w", BOX_DEFAULT_W) },
      h: { default: BOX_DEFAULT_H, parseHTML: (el: HTMLElement) => num(el, "data-h", BOX_DEFAULT_H) },
      text: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-text") ?? "" },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-note-box]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs;
    return ["div", mergeAttributes(HTMLAttributes, { "data-note-box": "", "data-x": a.x, "data-y": a.y, "data-w": a.w, "data-h": a.h, "data-text": a.text }), String(a.text)];
  },

  addCommands() {
    return {
      insertNoteBox: (at) => ({ state, tr, dispatch }) => {
        const { $from } = state.selection;
        const pos = $from.depth >= 1 ? $from.after(1) : $from.pos;
        const r = clampBox({ x: at.x, y: at.y, w: BOX_DEFAULT_W, h: BOX_DEFAULT_H }, NOTE_BOX_BOUNDS);
        const box = this.type.create({ ...r, text: "" });
        const last = pos >= state.doc.content.size;
        if (dispatch) {
          focusNext = true;
          tr.insert(pos, last ? [box, state.schema.nodes.paragraph.create()] : [box]);
          dispatch(tr);
        }
        return true;
      },
      updateNoteBox: (pos, attrs) => ({ state, tr, dispatch }) => {
        const node = state.doc.nodeAt(pos);
        if (!node || node.type !== this.type) return false;
        const next = { ...node.attrs, ...attrs };
        const r = clampBox({ x: Number(next.x), y: Number(next.y), w: Number(next.w), h: Number(next.h) }, NOTE_BOX_BOUNDS);
        if (dispatch) dispatch(tr.setNodeMarkup(pos, undefined, { ...next, ...r }));
        return true;
      },
      removeNoteBox: (pos) => ({ state, tr, dispatch }) => {
        const node = state.doc.nodeAt(pos);
        if (!node || node.type !== this.type) return false;
        if (dispatch) dispatch(tr.delete(pos, pos + node.nodeSize));
        return true;
      },
    };
  },

  addNodeView() {
    return ({ node: initial, getPos, editor }) => {
      let node = initial;
      let live: NoteBoxRect | null = null; // while dragging or resizing, the rect shown before it is saved

      const dom = document.createElement("div");
      dom.className = "note-box";
      dom.setAttribute("data-note-box", "");
      dom.contentEditable = "false";
      const bar = document.createElement("div");
      bar.className = "nb-bar";
      bar.title = "Drag to move";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "nb-del";
      del.textContent = "×";
      del.setAttribute("aria-label", "Delete text box");
      const ta = document.createElement("textarea");
      ta.className = "nb-text";
      ta.setAttribute("aria-label", "Text box");
      ta.spellcheck = true;
      const grip = document.createElement("div");
      grip.className = "nb-resize";
      grip.title = "Drag to resize";
      bar.append(del);
      dom.append(bar, ta, grip);

      const rectOf = (n: typeof node): NoteBoxRect => ({ x: Number(n.attrs.x), y: Number(n.attrs.y), w: Number(n.attrs.w), h: Number(n.attrs.h) });
      const paint = (r: NoteBoxRect) => {
        dom.style.left = `${r.x}px`; dom.style.top = `${r.y}px`; dom.style.width = `${r.w}px`; dom.style.height = `${r.h}px`;
      };
      const commit = (attrs: Partial<NoteBoxRect> & { text?: string }) => {
        const pos = getPos();
        if (pos != null) editor.commands.updateNoteBox(pos, attrs);
      };
      /** Page zoom: the page is scaled with CSS zoom, so screen pixels differ from page pixels. */
      const zoom = (): number => (dom.offsetWidth > 0 ? dom.getBoundingClientRect().width / dom.offsetWidth : 1);

      const dragger = (handle: HTMLElement, apply: (start: NoteBoxRect, dx: number, dy: number) => NoteBoxRect) => {
        let start: { x: number; y: number; r: NoteBoxRect; z: number } | null = null;
        handle.addEventListener("pointerdown", (e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest(".nb-del")) return;
          e.preventDefault();
          handle.setPointerCapture(e.pointerId);
          start = { x: e.clientX, y: e.clientY, r: rectOf(node), z: zoom() };
          live = start.r;
          dom.classList.add("nb-active");
        });
        handle.addEventListener("pointermove", (e) => {
          if (!start) return;
          const d = toPageDelta(e.clientX - start.x, e.clientY - start.y, start.z);
          live = apply(start.r, d.dx, d.dy);
          paint(live);
        });
        const end = () => {
          if (!start) return;
          const r = live;
          start = null; live = null;
          dom.classList.remove("nb-active");
          if (r) commit(r);
        };
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
      };
      dragger(bar, (r, dx, dy) => moveBox(r, dx, dy, NOTE_BOX_BOUNDS));
      dragger(grip, (r, dx, dy) => resizeBox(r, dx, dy, NOTE_BOX_BOUNDS));

      ta.addEventListener("input", () => commit({ text: ta.value }));
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ta.blur(); editor.view.focus(); }
      });
      del.addEventListener("click", () => {
        const pos = getPos();
        if (pos != null) editor.commands.removeNoteBox(pos);
      });

      paint(rectOf(node));
      ta.value = String(node.attrs.text);
      if (focusNext) {
        focusNext = false;
        requestAnimationFrame(() => ta.focus());
      }

      return {
        dom,
        update: (updated) => {
          if (updated.type !== node.type) return false;
          node = updated;
          if (!live) paint(rectOf(node));
          if (ta.value !== node.attrs.text && document.activeElement !== ta) ta.value = String(node.attrs.text);
          return true;
        },
        stopEvent: (event) => event.target instanceof globalThis.Node && dom.contains(event.target),
        ignoreMutation: () => true,
      };
    };
  },
});

/** Where a new box goes: level with the caret's line, against the right edge of the text area. */
export function defaultBoxPosition(editor: Editor): { x: number; y: number } {
  const x = TEXT_W_PX - BOX_DEFAULT_W;
  const wrap = editor.view.dom.closest(".editor-wrap") as HTMLElement | null;
  if (!wrap) return { x, y: 0 };
  const rect = wrap.getBoundingClientRect();
  const scale = wrap.offsetWidth > 0 && rect.width > 0 ? rect.width / wrap.offsetWidth : 1;
  const top = editor.view.coordsAtPos(editor.state.selection.from).top;
  const y = (top - rect.top) / scale;
  return { x, y: Number.isFinite(y) ? Math.max(0, y) : 0 };
}
