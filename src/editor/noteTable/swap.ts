import type { CommandProps, Editor } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { CELL_NAME, TABLE_NAME } from "./names";
import { tableDrag } from "./drag";
import { CellRangeSelection, cellPosIn, cellPositionsBetween } from "./selection";
import { targetCell } from "./structure";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    noteTableSwap: {
      /**
       * Swaps the content (the child nodes) of the cells at two positions (each right before a cell) in one undo step. Each cell keeps its own
       * width, rowspan, alignment, fill and borders. The caret goes into the cell that received the content of `a`, the cell that was dragged.
       * Refuses the same cell, positions that are not cells of one table, and a selection of 2 or more cells.
       */
      swapCells: (a: number, b: number) => ReturnType;
    };
  }
}

export const swapCommands = {
  swapCells: (a: number, b: number) => ({ state, tr, dispatch }: CommandProps): boolean => {
    const doc = state.doc;
    if (a === b || !Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= doc.content.size || b >= doc.content.size) return false;
    const cellA = doc.nodeAt(a);
    const cellB = doc.nodeAt(b);
    if (cellA?.type.name !== CELL_NAME || cellB?.type.name !== CELL_NAME) return false;
    const $a = doc.resolve(a);
    const $b = doc.resolve(b);
    if ($a.depth < 2 || $b.depth < 2 || $a.node($a.depth - 1).type.name !== TABLE_NAME || $a.before($a.depth - 1) !== $b.before($b.depth - 1)) return false;
    const sel = state.selection;
    if (sel instanceof CellRangeSelection && cellPositionsBetween(sel.$anchorCell, sel.$headCell).length >= 2) return false;
    if (dispatch) {
      // The later cell first, so the earlier position is still valid for the second replacement.
      const later = a < b ? { pos: b, node: cellB, content: cellA.content } : { pos: a, node: cellA, content: cellB.content };
      const earlier = a < b ? { pos: a, node: cellA, content: cellB.content } : { pos: b, node: cellB, content: cellA.content };
      for (const c of [later, earlier] as { pos: number; node: PMNode; content: Fragment }[]) tr.replaceWith(c.pos + 1, c.pos + c.node.nodeSize - 1, c.content);
      const received = tr.mapping.map(b, -1); // b's cell now holds a's content
      tr.setSelection(TextSelection.near(tr.doc.resolve(received + 1)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  },
};

/** Test seam: jsdom has no layout, so tests say which element is under the pointer. Unset, document.elementFromPoint answers. */
export const swapDrag: { hit: { current: ((x: number, y: number) => Element | null) | null } } = { hit: { current: null } };

const HANDLE_W = 16;
/** May return a boundary zone element at a column edge: that is not a cell, so the target is then none. */
const hitAt = (doc: Document, x: number, y: number): Element | null => swapDrag.hit.current?.(x, y) ?? doc.elementFromPoint?.(x, y) ?? null;

interface SwapDrag { table: PMNode; row: number; index: number; target: { row: number; index: number; el: HTMLElement } | null; stop: () => void }

/**
 * One swap handle per table, moved onto the hovered cell, or the cell holding the selection head when the pointer is elsewhere. It lives in its own
 * overlay beside the content DOM (like the boundary zones), so ProseMirror never sees it. It is a button kept out of the tab order
 * (tabindex -1; mouse only, with an aria-label for assistive tech that finds it). Dragging it onto another cell previews with `nt-swap-target`
 * and writes once on release through swapCells (one undo step).
 */
export function swapHandle(dom: HTMLElement, body: HTMLElement, editor: Editor, getPos: () => number | undefined, initial: PMNode) {
  let node = initial;
  let hover: HTMLElement | null = null;
  let drag: SwapDrag | null = null;
  const layer = document.createElement("div");
  layer.className = "nt-swap-layer";
  layer.contentEditable = "false";
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "nt-swap";
  handle.tabIndex = -1;
  handle.setAttribute("aria-label", "Drag to swap cell");
  handle.title = "Drag onto another cell to swap their content";
  layer.append(handle);
  dom.append(layer);

  const cellEls = (): HTMLElement[][] => Array.from(body.querySelectorAll<HTMLElement>(":scope > .nt-row")).map((r) => Array.from(r.querySelectorAll<HTMLElement>(":scope > .nt-cell")));
  const coords = (el: Element | null): { row: number; index: number; el: HTMLElement } | null => {
    const cell = el?.closest<HTMLElement>(".nt-cell");
    if (!cell || !body.contains(cell)) return null;
    const grid = cellEls();
    for (let r = 0; r < grid.length; r++) { const i = grid[r].indexOf(cell); if (i >= 0) return { row: r, index: i, el: cell }; }
    return null;
  };
  const zoom = (): number => tableDrag.zoom.current?.(dom) ?? (dom.offsetWidth > 0 ? dom.getBoundingClientRect().width / dom.offsetWidth : 1);

  /** The cell the handle belongs to: the one being dragged, else the hovered one, else the one holding the selection head. */
  const current = (): { row: number; index: number; el: HTMLElement } | null => {
    if (drag) return { row: drag.row, index: drag.index, el: cellEls()[drag.row]?.[drag.index] };
    if (editor.isDestroyed) return null;
    try {
      const sel = editor.state.selection;
      if (sel instanceof CellRangeSelection && cellPositionsBetween(sel.$anchorCell, sel.$headCell).length >= 2) return null; // swap is not offered over a multi-cell range
      if (hover && body.contains(hover)) return coords(hover);
      const t = targetCell(editor.state);
      if (t && t.tablePos === getPos()) { const el = cellEls()[t.row]?.[t.index]; if (el) return { row: t.row, index: t.index, el }; }
    } catch { /* the view is not ready yet */ }
    return null;
  };

  const place = (): void => {
    const c = current();
    handle.classList.toggle("nt-on", !!c?.el);
    if (!c?.el) return;
    handle.dataset.row = String(c.row);
    handle.dataset.index = String(c.index);
    const z = zoom();
    const cr = c.el.getBoundingClientRect();
    const dr = dom.getBoundingClientRect();
    handle.style.left = `${(cr.right - dr.left) / z - HANDLE_W - 6}px`; // 6px in: clear of the boundary zone, which reaches 4px into the cell
    handle.style.top = `${(cr.top - dr.top) / z + 2}px`;
  };

  const setTarget = (t: SwapDrag["target"]): void => {
    if (drag?.target?.el !== t?.el) drag?.target?.el.classList.remove("nt-swap-target");
    t?.el.classList.add("nt-swap-target");
    if (drag) drag.target = t;
  };

  const finish = (commit: boolean, release?: PointerEvent): void => {
    const d = drag;
    if (!d) return;
    drag = null; // cleared first: a second release or a throw below cannot write twice
    d.stop();
    d.target?.el.classList.remove("nt-swap-target");
    handle.classList.remove("nt-swapping");
    dom.classList.remove("nt-swap-active");
    const t = release ? coords(hitAt(dom.ownerDocument, release.clientX, release.clientY)) : null; // the release point decides, not the last move
    const pos = getPos();
    // Resolved from where the cells are now: a table that changed under the drag (undo, remote edit) is not swapped.
    if (commit && t && !(t.row === d.row && t.index === d.index) && pos != null && editor.state.doc.nodeAt(pos) === d.table && node === d.table) {
      editor.commands.swapCells(cellPosIn(d.table, pos, d.row, d.index), cellPosIn(d.table, pos, t.row, t.index));
    }
    place();
  };

  const start = (e: PointerEvent): void => {
    if (e.button !== 0 || drag) return;
    e.preventDefault();
    e.stopPropagation();
    const c = current();
    if (!c?.el) return;
    const doc = dom.ownerDocument;
    const onMove = (ev: PointerEvent): void => {
      if (!drag) return;
      const t = coords(hitAt(doc, ev.clientX, ev.clientY));
      setTarget(t && !(t.row === drag.row && t.index === drag.index) ? t : null);
    };
    const onUp = (ev: PointerEvent): void => finish(true, ev);
    const onCancel = (): void => finish(false);
    const onKey = (ev: KeyboardEvent): void => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(false); } };
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    doc.addEventListener("pointercancel", onCancel);
    doc.addEventListener("keydown", onKey, true);
    const stop = (): void => {
      doc.removeEventListener("pointermove", onMove);
      doc.removeEventListener("pointerup", onUp);
      doc.removeEventListener("pointercancel", onCancel);
      doc.removeEventListener("keydown", onKey, true);
    };
    try { handle.setPointerCapture?.(e.pointerId); } catch { /* synthetic or already released */ }
    drag = { table: node, row: c.row, index: c.index, target: null, stop };
    handle.classList.add("nt-swapping");
    dom.classList.add("nt-swap-active");
  };

  handle.addEventListener("pointerdown", start);
  handle.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); }); // no focus, and not a text or cell-range selection start
  const over = (e: MouseEvent): void => { const c = coords(e.target as Element); hover = c?.el ?? null; if (!drag) place(); };
  const leave = (): void => { hover = null; if (!drag) place(); };
  body.addEventListener("mouseover", over);
  dom.addEventListener("mouseleave", leave);
  const onSelection = (): void => { if (!drag) place(); };
  editor.on("selectionUpdate", onSelection);

  return {
    layer,
    place,
    update(n: PMNode): void {
      node = n;
      if (drag && n !== drag.table) finish(false); // the table changed under the drag: do not swap stale positions
    },
    destroy(): void {
      drag?.stop();
      drag?.target?.el.classList.remove("nt-swap-target");
      drag = null;
      editor.off("selectionUpdate", onSelection);
      body.removeEventListener("mouseover", over);
      dom.removeEventListener("mouseleave", leave);
      layer.remove();
    },
  };
}
