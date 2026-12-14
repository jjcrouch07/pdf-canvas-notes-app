import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { CellSpec } from "../../core/tableGeometry";
import { CELL_NAME, ROW_NAME, TABLE_NAME } from "./names";
import { cellView, rowView, tableView } from "./view";

export interface CellBorders { t: boolean; r: boolean; b: boolean; l: boolean }
export const ALL_BORDERS: CellBorders = { t: true, r: true, b: true, l: true };

/** The widths and rowspans of a table, row by row: the input of the geometry module. */
export function tableRows(table: PMNode): CellSpec[][] {
  return table.children.map((row) => row.children.map((c) => ({ w: Number(c.attrs.w), rowspan: Number(c.attrs.rowspan) })));
}

const num = (el: HTMLElement, name: string, fallback: number): number => {
  const v = Number(el.getAttribute(name));
  return el.hasAttribute(name) && Number.isFinite(v) ? v : fallback;
};
const oneOf = <T extends string>(el: HTMLElement, name: string, allowed: readonly T[], fallback: T): T => {
  const v = el.getAttribute(name) as T | null;
  return v && allowed.includes(v) ? v : fallback;
};

/** A table at the top level of the note: rows of cells with pixel widths (the geometry module lays them out). */
export const NoteTableNode = Node.create({
  name: TABLE_NAME,
  group: "block",
  content: `${ROW_NAME}+`,
  isolating: true,
  selectable: false,
  parseHTML: () => [{ tag: "div[data-note-table]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-note-table": "" }), 0],
  addNodeView: () => tableView,
});

export const NoteRowNode = Node.create({
  name: ROW_NAME,
  content: `${CELL_NAME}+`,
  isolating: true,
  selectable: false,
  parseHTML: () => [{ tag: "div[data-note-row]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-note-row": "" }), 0],
  addNodeView: () => rowView,
});

export const NoteCellNode = Node.create({
  name: CELL_NAME,
  content: "block+",
  isolating: true,
  selectable: false,
  addAttributes() {
    return {
      w: { default: 100, parseHTML: (el: HTMLElement) => num(el, "data-w", 100) },
      rowspan: { default: 1, parseHTML: (el: HTMLElement) => num(el, "data-rowspan", 1) },
      align: { default: "left", parseHTML: (el: HTMLElement) => oneOf(el, "data-align", ["left", "center", "right"], "left") },
      valign: { default: "top", parseHTML: (el: HTMLElement) => oneOf(el, "data-valign", ["top", "middle", "bottom"], "top") },
      fill: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-fill") },
      borders: {
        default: ALL_BORDERS,
        parseHTML: (el: HTMLElement) => {
          try {
            const b = JSON.parse(el.getAttribute("data-borders") ?? "") as Partial<CellBorders>;
            return { t: b.t !== false, r: b.r !== false, b: b.b !== false, l: b.l !== false };
          } catch { return ALL_BORDERS; }
        },
      },
    };
  },
  parseHTML: () => [{ tag: "div[data-note-cell]" }],
  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs;
    const data: Record<string, string> = { "data-note-cell": "", "data-w": String(a.w), "data-rowspan": String(a.rowspan), "data-align": a.align, "data-valign": a.valign, "data-borders": JSON.stringify(a.borders) };
    if (a.fill) data["data-fill"] = a.fill;
    return ["div", mergeAttributes(HTMLAttributes, data), 0];
  },
  addNodeView: () => cellView,
});
