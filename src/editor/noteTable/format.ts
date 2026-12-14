import type { Node as PMNode, Mark } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { PlacedCell } from "../../core/tableGeometry";
import { CELL_NAME } from "./names";
import type { CellBorders } from "./nodes";

export type CellAlign = "left" | "center" | "right";
export type CellValign = "top" | "middle" | "bottom";

/**
 * Position (right before the cell) and node of every cell the selection covers: one per range (a CellRangeSelection has one range
 * per cell), each resolved to the cell around it. Empty outside a table.
 */
export function selectedCells(state: EditorState): { pos: number; node: PMNode }[] {
  const out: { pos: number; node: PMNode }[] = [];
  for (const r of state.selection.ranges) {
    const { $from } = r;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name !== CELL_NAME) continue;
      if (!out.some((c) => c.pos === $from.before(d))) out.push({ pos: $from.before(d), node: $from.node(d) });
      break;
    }
  }
  return out;
}

/** Writes `attrs(cell)` onto every selected cell, all in the dispatched transaction (one undo step). False outside a table. */
export function setCellAttrs(state: EditorState, tr: Transaction, attrs: (n: PMNode) => Record<string, unknown>): boolean {
  const cells = selectedCells(state);
  if (cells.length === 0) return false;
  for (const { pos, node } of cells) tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs(node) });
  return true;
}

const highlightOf = (m: readonly Mark[]): Mark | undefined => m.find((x) => x.type.name === "highlight");

/**
 * Highlights all text inside the selected cells (gaps between cells stay as they are). When every selected cell's text
 * already has exactly `color`, removes the highlight instead. A null colour always removes it.
 */
export function highlightCells(state: EditorState, tr: Transaction, color: string | null): boolean {
  const cells = selectedCells(state);
  const type = state.schema.marks.highlight;
  if (cells.length === 0 || !type) return false;
  let any = false;
  let all = true;
  for (const { node } of cells) {
    node.descendants((n) => {
      if (!n.isText) return;
      any = true;
      if (highlightOf(n.marks)?.attrs.color !== color) all = false;
    });
  }
  const off = color === null || (any && all);
  for (const { pos, node } of cells) {
    const from = pos + 1;
    const to = pos + node.nodeSize - 1;
    if (off) tr.removeMark(from, to, type);
    else tr.addMark(from, to, type.create({ color }));
  }
  return true;
}

export interface CellFormat {
  /** null when the selected cells disagree. */
  align: CellAlign | null;
  valign: CellValign | null;
  /** The shared fill, or null for no fill or (see fillMixed) a disagreement. */
  fill: string | null;
  fillMixed: boolean;
  /** Per side: on, off, or null when the selected cells disagree. */
  borders: { [K in keyof CellBorders]: boolean | null };
}

const same = <T>(values: T[]): T | null => (values.every((v) => v === values[0]) ? values[0] : null);

/** The format shared by the selected cells; null outside a table. */
export function cellFormat(state: EditorState): CellFormat | null {
  const cells = selectedCells(state).map((c) => c.node.attrs);
  if (cells.length === 0) return null;
  const fills = cells.map((a) => (a.fill as string | null) ?? null);
  const side = (k: keyof CellBorders) => same(cells.map((a) => (a.borders as CellBorders)[k]));
  return {
    align: same(cells.map((a) => a.align as CellAlign)),
    valign: same(cells.map((a) => a.valign as CellValign)),
    fill: same(fills),
    fillMixed: new Set(fills).size > 1,
    borders: { t: side("t"), r: side("r"), b: side("b"), l: side("l") },
  };
}

const EPS = 0.5;

/**
 * For each placed cell, the sides whose edge is hidden as letters of "trbl" (order t, r, b, l). A shared edge is drawn when
 * either cell has that side on, so a side is hidden only when it is off on the cell and on every cell facing it.
 */
export function hiddenSides(placed: PlacedCell[], borders: (p: PlacedCell) => CellBorders): Map<PlacedCell, string> {
  const rowsOverlap = (a: PlacedCell, b: PlacedCell) => a.row < b.row + b.rowspan && b.row < a.row + a.rowspan;
  const colsOverlap = (a: PlacedCell, b: PlacedCell) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS;
  const out = new Map<PlacedCell, string>();
  for (const p of placed) {
    const b = borders(p);
    const facing = (side: "t" | "r" | "b" | "l"): PlacedCell[] => placed.filter((q) => {
      if (q === p) return false;
      if (side === "r") return Math.abs(q.x - (p.x + p.w)) < EPS && rowsOverlap(p, q);
      if (side === "l") return Math.abs(q.x + q.w - p.x) < EPS && rowsOverlap(p, q);
      if (side === "b") return q.row === p.row + p.rowspan && colsOverlap(p, q);
      return q.row + q.rowspan === p.row && colsOverlap(p, q);
    });
    const opposite = { t: "b", r: "l", b: "t", l: "r" } as const;
    let hidden = "";
    for (const s of ["t", "r", "b", "l"] as const) {
      if (!b[s] && facing(s).every((q) => !borders(q)[opposite[s]])) hidden += s;
    }
    if (hidden) out.set(p, hidden);
  }
  return out;
}
