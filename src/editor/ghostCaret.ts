import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { offsetFromRoot } from "./tabMeasure";

/**
 * SPIKE (throwaway). A "ghost caret" inside the blank spacer that right-aligns a label (`.tab-lead`). The blank is display-only,
 * so the real caret can never stop at a tab stop inside it. The ghost is drawn at each stop the blank crosses; typing there
 * inserts the Tabs needed to reach the stop, the character, and a zero-width boundary tab that ends the label's right alignment.
 */
export interface Ghost { pos: number; left: number; points: number[]; i: number }
export const ghostKey = new PluginKey<Ghost | null>("ghostCaret");

const scaleOf = (view: EditorView): number => (view.dom.offsetWidth ? view.dom.getBoundingClientRect().width / view.dom.offsetWidth : 1);

function leadAt(view: EditorView, pos: number): HTMLElement | null {
  for (const el of Array.from(view.dom.querySelectorAll<HTMLElement>(".tab-lead"))) {
    try { if (view.posAtDOM(el, 0) === pos) return el; } catch { /* not in the document */ }
  }
  return null;
}

/** Caret points across the blank that starts at `pos`: its left end, each tab stop inside it, its right end. */
function geometry(view: EditorView, pos: number): { left: number; points: number[] } | null {
  const el = leadAt(view, pos);
  if (!el) return null;
  const scale = scaleOf(view);
  const r = el.getBoundingClientRect();
  const w = r.width / scale;
  if (w < 1) return null;
  const left = offsetFromRoot(r, view.dom.getBoundingClientRect(), scale);
  const stops = ((view.state.doc.resolve(pos).parent.attrs.tabStops as number[] | undefined) ?? []).slice().sort((a, b) => a - b);
  const inside = stops.filter((s) => s > left + 0.5 && s < left + w - 0.5);
  return inside.length ? { left, points: [left, ...inside, left + w] } : null;
}

export const GhostCaret = Extension.create({
  name: "ghostCaret",
  addProseMirrorPlugins() {
    return [
      new Plugin<Ghost | null>({
        key: ghostKey,
        state: {
          init: () => null,
          apply: (tr, v) => {
            const meta = tr.getMeta(ghostKey) as Ghost | null | undefined;
            if (meta !== undefined) return meta;
            return tr.selectionSet || tr.docChanged ? null : v;
          },
        },
        props: {
          attributes: (state): Record<string, string> => (ghostKey.getState(state) ? { class: "ghost-active" } : {}),
          handleKeyDown: (view, e) => {
            if (e.shiftKey || e.metaKey || e.altKey || e.ctrlKey) return false;
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Backspace") return false;
            const sel = view.state.selection;
            if (!sel.empty) return false;
            const cur = ghostKey.getState(view.state);
            let g = cur && cur.pos === sel.from ? cur : null;
            if (!g) {
              if (e.key === "Backspace") return false;
              const geo = geometry(view, sel.from);
              if (!geo) return false;
              g = { pos: sel.from, left: geo.left, points: geo.points, i: e.key === "ArrowRight" ? 0 : geo.points.length - 1 };
            }
            const ni = g.i + (e.key === "ArrowRight" ? 1 : -1);
            if (ni < 0 || ni > g.points.length - 1) return false; // past an end: the normal caret move takes over
            view.dispatch(view.state.tr.setMeta(ghostKey, { ...g, i: ni }));
            return true;
          },
          handleTextInput: (view, from, to, text) => {
            const g = ghostKey.getState(view.state);
            if (!g || g.pos !== from || g.i <= 0 || g.i >= g.points.length - 1) return false;
            const { schema } = view.state;
            const tab = schema.nodes.tab;
            const marks = view.state.storedMarks ?? view.state.doc.resolve(from).marks();
            const char = schema.text(text, marks);
            const nodes = [...g.points.slice(1, g.i + 1).map(() => tab.create()), char, tab.create({ boundary: true })];
            const tr = view.state.tr.replaceWith(from, to, nodes);
            tr.setSelection(TextSelection.create(tr.doc, from + g.i + char.nodeSize));
            view.dispatch(tr.scrollIntoView());
            return true;
          },
          handleDOMEvents: {
            mousedown: (view, e) => {
              const el = (e.target as HTMLElement | null)?.closest?.(".tab-lead") as HTMLElement | null;
              if (!el) return false;
              let pos: number;
              try { pos = view.posAtDOM(el, 0); } catch { return false; }
              const geo = geometry(view, pos);
              if (!geo) return false;
              const x = offsetFromRoot({ left: e.clientX }, view.dom.getBoundingClientRect(), scaleOf(view));
              let i = 0;
              geo.points.forEach((p, k) => { if (p <= x) i = k; });
              e.preventDefault();
              view.focus();
              view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)).setMeta(ghostKey, { pos, left: geo.left, points: geo.points, i }));
              return true;
            },
          },
        },
        view: (view) => {
          const paint = () => {
            view.dom.querySelectorAll(".ghost-caret").forEach((n) => n.remove());
            const g = ghostKey.getState(view.state);
            const el = g ? leadAt(view, g.pos) : null;
            if (!g || !el) return;
            const c = document.createElement("span");
            c.className = "ghost-caret";
            c.style.left = `${g.points[g.i] - g.left}px`;
            el.appendChild(c);
          };
          paint();
          return { update: paint };
        },
      }),
    ];
  },
});
