import type { NodeViewRenderer } from "@tiptap/core";
import type { ViewMutationRecord } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { safeColour } from "../../core/tableSanitize";
import { boundaryDrag } from "./drag";
import { swapHandle } from "./swap";

/**
 * Rows are flex lines of fixed-width cells. A cell with rowspan > 1 is taken out of flow (absolute, at the top of its row) and
 * sized to the rows it covers; hidden borders are drawn by the `data-hide` attribute the plugin in index.ts sets (a shared edge needs both cells); the plugin in index.ts gives every in-flow cell the left margin that leaves room for it.
 */
const paintCell = (dom: HTMLElement, node: PMNode): void => {
  const a = node.attrs;
  const s = dom.style;
  s.width = `${a.w}px`;
  s.textAlign = String(a.align);
  s.justifyContent = a.valign === "middle" ? "center" : a.valign === "bottom" ? "flex-end" : "flex-start";
  s.background = safeColour(a.fill) ?? ""; // a saved or pasted value that is not a plain colour is never written to CSS
  dom.classList.toggle("nt-span", Number(a.rowspan) > 1);
  if (Number(a.rowspan) <= 1) s.height = ""; // a cell that stopped spanning must not keep the span's fixed height
  dom.setAttribute("data-rowspan", String(a.rowspan));
};

/** Sets the height of each spanning cell to the sum of the heights of the rows it covers (needs layout, so runs after paint). */
export function syncSpans(table: HTMLElement): void {
  const rows = Array.from(table.querySelectorAll<HTMLElement>(":scope > .nt-row"));
  rows.forEach((row) => {
    row.style.minHeight = "";
    row.querySelectorAll<HTMLElement>(":scope > .nt-span").forEach((c) => { c.style.height = ""; }); // measure the content, not the last height
  });
  rows.forEach((row, i) => {
    row.querySelectorAll<HTMLElement>(":scope > .nt-span").forEach((c) => {
      const n = Number(c.getAttribute("data-rowspan"));
      const covered = rows.slice(i, i + n);
      const sum = covered.reduce((h, r) => h + r.offsetHeight, 0);
      const need = c.scrollHeight;
      if (need > sum && covered.length > 0) {
        const last = covered[covered.length - 1];
        last.style.minHeight = `${last.offsetHeight + need - sum}px`;
      }
      c.style.height = `${covered.reduce((h, r) => h + r.offsetHeight, 0)}px`;
    });
  });
}

const make = (cls: string, attr: string): HTMLElement => {
  const el = document.createElement("div");
  el.className = cls;
  el.setAttribute(attr, "");
  return el;
};

/** Cell and row styles are written by paint, syncSpans and the boundary-drag preview; ProseMirror must not re-read them as edits. */
const ignoreStyle = (m: ViewMutationRecord): boolean => m.type === "attributes";

/** The table is a wrapper: the rows are its content DOM, and the boundary-drag overlay sits beside them where ProseMirror does not look. */
export const tableView: NodeViewRenderer = ({ node, editor, getPos }) => {
  const dom = make("note-table", "data-note-table");
  const body = document.createElement("div");
  body.className = "nt-body";
  dom.append(body);
  const drag = boundaryDrag(dom, body, editor, getPos, node);
  const swap = swapHandle(dom, body, editor, getPos, node);
  const sync = (): void => { syncSpans(body); drag.place(); swap.place(); };
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
  ro?.observe(dom);
  return {
    dom,
    contentDOM: body,
    update: (n) => { if (n.type.name !== "noteTable") return false; drag.update(n); swap.update(n); queueMicrotask(sync); return true; },
    ignoreMutation: (m) => !body.contains(m.target) && m.target !== body,
    destroy: () => { ro?.disconnect(); drag.destroy(); swap.destroy(); },
  };
};

export const rowView: NodeViewRenderer = () => {
  const dom = make("nt-row", "data-note-row");
  return { dom, contentDOM: dom, update: (n) => n.type.name === "noteRow", ignoreMutation: ignoreStyle };
};

export const cellView: NodeViewRenderer = ({ node: initial }) => {
  const dom = make("nt-cell", "data-note-cell");
  paintCell(dom, initial);
  return {
    dom,
    contentDOM: dom,
    ignoreMutation: (m) => m.type === "attributes" && m.target === dom,
    update: (n) => { if (n.type.name !== "noteCell") return false; paintCell(dom, n); return true; },
  };
};
