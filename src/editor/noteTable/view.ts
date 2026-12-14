import type { NodeViewRenderer } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { CellBorders } from "./nodes";

/**
 * Rows are flex lines of fixed-width cells. A cell with rowspan > 1 is taken out of flow (absolute, at the top of its row) and
 * sized to the rows it covers; the plugin in index.ts gives every in-flow cell the left margin that leaves room for it.
 */
const paintCell = (dom: HTMLElement, node: PMNode): void => {
  const a = node.attrs;
  const b = a.borders as CellBorders;
  const s = dom.style;
  s.width = `${a.w}px`;
  s.textAlign = String(a.align);
  s.justifyContent = a.valign === "middle" ? "center" : a.valign === "bottom" ? "flex-end" : "flex-start";
  s.background = a.fill ? String(a.fill) : "";
  s.borderTopWidth = b.t ? "" : "0"; s.borderRightWidth = b.r ? "" : "0"; s.borderBottomWidth = b.b ? "" : "0"; s.borderLeftWidth = b.l ? "" : "0";
  dom.classList.toggle("nt-span", Number(a.rowspan) > 1);
  dom.setAttribute("data-rowspan", String(a.rowspan));
};

/** Sets the height of each spanning cell to the sum of the heights of the rows it covers (needs layout, so runs after paint). */
export function syncSpans(table: HTMLElement): void {
  const rows = Array.from(table.querySelectorAll<HTMLElement>(":scope > .nt-row"));
  rows.forEach((row) => {
    row.style.minHeight = "";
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

export const tableView: NodeViewRenderer = () => {
  const dom = make("note-table", "data-note-table");
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => syncSpans(dom));
  ro?.observe(dom);
  return {
    dom,
    contentDOM: dom,
    update: (n) => { if (n.type.name !== "noteTable") return false; queueMicrotask(() => syncSpans(dom)); return true; },
    destroy: () => ro?.disconnect(),
  };
};

export const rowView: NodeViewRenderer = () => {
  const dom = make("nt-row", "data-note-row");
  return { dom, contentDOM: dom, update: (n) => n.type.name === "noteRow" };
};

export const cellView: NodeViewRenderer = ({ node: initial }) => {
  const dom = make("nt-cell", "data-note-cell");
  paintCell(dom, initial);
  return {
    dom,
    contentDOM: dom,
    update: (n) => { if (n.type.name !== "noteCell") return false; paintCell(dom, n); return true; },
  };
};
