import type { CommandProps } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState } from "@tiptap/pm/state";
import { deleteCell, deleteRow, insertCell, insertRow, mergeDown, sameRangeBelow, splitRowEven, splitSpan, type CellSpec } from "../../core/tableGeometry";
import { CELL_NAME, TABLE_NAME } from "./names";
import { tableRows } from "./nodes";
import { CellRangeSelection, cellPosIn } from "./selection";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    noteTableStructure: {
      /** Inserts an empty row above the row of the target cell, copying that row's cell widths and formatting. Inside a spanning cell, the span grows instead. */
      insertRowAbove: () => ReturnType;
      /** Same, below the last row the target cell covers. */
      insertRowBelow: () => ReturnType;
      /** Deletes the target cell's row (its first row, for a spanning cell). Refuses the last row; use Delete table. */
      deleteRow: () => ReturnType;
      /** Splits the target cell's width in half and puts an empty cell on that side; the caret goes in it. */
      insertCellLeft: () => ReturnType;
      insertCellRight: () => ReturnType;
      /** Deletes the target cell (every row it spans); a neighbour takes the width. Refuses when no neighbour can, or the row would be left empty. */
      deleteCell: () => ReturnType;
      /** Replaces the target cell by n equal cells (2 or more); the content stays in the first. */
      splitCellEven: (n: number) => ReturnType;
      /** Joins the target cell with the one below that has the same x-range; the lower cell's content is appended after the upper's. */
      mergeDown: () => ReturnType;
      /** Splits a cell that spans rows back into one cell per row; the content stays in the top cell. */
      splitSpan: () => ReturnType;
    };
  }
}

/** A cell spec that remembers its node; `fresh` marks a cell the geometry made (it takes the source's attributes and an empty paragraph). */
interface Tagged extends CellSpec { node: PMNode; fresh?: boolean }

interface Target { tablePos: number; table: PMNode; row: number; index: number; node: PMNode }

/**
 * The cell every structure command works on: the head cell of a CellRangeSelection (the one the selection was extended to),
 * otherwise the cell around the caret. Null outside a table.
 */
export function targetCell(state: EditorState): Target | null {
  const sel = state.selection;
  if (sel instanceof CellRangeSelection) {
    const $h = sel.$headCell;
    return { tablePos: $h.before($h.depth - 1), table: $h.node($h.depth - 1), row: $h.index($h.depth - 1), index: $h.index(), node: $h.nodeAfter! };
  }
  const { $from } = sel;
  for (let d = $from.depth; d > 1; d--) {
    if ($from.node(d).type.name !== CELL_NAME || $from.node(d - 2).type.name !== TABLE_NAME) continue;
    return { tablePos: $from.before(d - 2), table: $from.node(d - 2), row: $from.index(d - 2), index: $from.index(d - 1), node: $from.node(d) };
  }
  return null;
}

const tagged = (table: PMNode): Tagged[][] => table.children.map((r) => r.children.map((c) => ({ w: Number(c.attrs.w), rowspan: Number(c.attrs.rowspan), node: c })));
const spawn = (src: Tagged, w: number, rowspan: number): Tagged => ({ ...src, w, rowspan, fresh: true });
type Pick = (rows: Tagged[][]) => [number, number] | null;

/** Replaces the target's table with `rows` rebuilt as nodes, in the one transaction, and puts the caret in the cell `pick` chooses. False when `rows` is null. */
function rebuild({ state, tr, dispatch }: CommandProps, t: Target, rows: Tagged[][] | null, pick: Pick): boolean {
  if (!rows) return false;
  if (dispatch) {
    const { schema } = state;
    const node = (c: Tagged): PMNode => {
      const attrs = { ...c.node.attrs, w: c.w, rowspan: c.rowspan };
      return c.fresh ? schema.nodes[CELL_NAME].create(attrs, schema.nodes.paragraph.create()) : c.node.type.create(attrs, c.node.content, c.node.marks);
    };
    const rowType = t.table.child(0).type;
    const next = t.table.type.create(t.table.attrs, rows.map((r) => rowType.create(null, r.map(node))));
    tr.replaceWith(t.tablePos, t.tablePos + t.table.nodeSize, next);
    const at = pick(rows) ?? [0, 0];
    tr.setSelection(TextSelection.near(tr.doc.resolve(cellPosIn(next, t.tablePos, at[0], at[1]) + 2), 1));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

const firstFresh = (row: number): Pick => (rows) => {
  const i = rows[row]?.findIndex((c) => c.fresh) ?? -1;
  return i < 0 ? null : [row, i];
};
const sameNode = (node: PMNode): Pick => (rows) => {
  for (let r = 0; r < rows.length; r++) {
    const i = rows[r].findIndex((c) => !c.fresh && c.node === node);
    if (i >= 0) return [r, i];
  }
  return null;
};
/** The cell now nearest where the deleted one was. */
const nearest = (row: number, index: number): Pick => (rows) => {
  const r = Math.min(row, rows.length - 1);
  return [r, Math.min(index, rows[r].length - 1)];
};

const command = (run: (props: CommandProps, t: Target, rows: Tagged[][]) => boolean) => () => (props: CommandProps): boolean => {
  const t = targetCell(props.state);
  return t ? run(props, t, tagged(t.table)) : false;
};

export const structureCommands = {
  insertRowAbove: command((p, t, rows) => rebuild(p, t, insertRow(rows, t.row, "above", spawn), firstFresh(t.row))),
  insertRowBelow: command((p, t, rows) => {
    const last = t.row + t.node.attrs.rowspan - 1;
    return rebuild(p, t, insertRow(rows, last, "below", spawn), firstFresh(last + 1));
  }),
  deleteRow: command((p, t, rows) => rebuild(p, t, deleteRow(rows, t.row), nearest(t.row, t.index))),
  insertCellLeft: command((p, t, rows) => rebuild(p, t, insertCell(rows, t.row, t.index, "left", spawn), firstFresh(t.row))),
  insertCellRight: command((p, t, rows) => rebuild(p, t, insertCell(rows, t.row, t.index, "right", spawn), firstFresh(t.row))),
  deleteCell: command((p, t, rows) => rebuild(p, t, deleteCell(rows, t.row, t.index), nearest(t.row, t.index))),
  splitCellEven: (n: number) => command((p, t, rows) => rebuild(p, t, splitRowEven(rows, t.row, t.index, n, spawn), sameNode(t.node)))(),
  mergeDown: command((p, t, rows) => {
    const low = sameRangeBelow(rows, t.row, t.index);
    if (!low) return false;
    const upper = rows[t.row][t.index].node;
    const blank = (n: PMNode): boolean => n.childCount === 1 && n.child(0).type.name === "paragraph" && n.child(0).childCount === 0;
    const lower = rows[low.row][low.index].node;
    // An empty cell adds no blank line: its neighbour's content stands alone.
    const content = blank(lower) ? upper.content : blank(upper) ? lower.content : upper.content.append(Fragment.from(lower.content));
    const merged = upper.type.create(upper.attrs, content, upper.marks);
    const next = rows.map((r) => r.map((c) => (c.node === upper ? { ...c, node: merged } : c)));
    return rebuild(p, t, mergeDown(next, t.row, t.index), sameNode(merged));
  }),
  splitSpan: command((p, t, rows) => rebuild(p, t, splitSpan(rows, t.row, t.index, spawn), sameNode(t.node))),
};

/** Which structure commands apply to the target cell, for the ribbon's disabled states. Null outside a table. */
export interface CellOps { canMergeDown: boolean; canSplitSpan: boolean; canDeleteRow: boolean; canDeleteCell: boolean }

export function cellOps(state: EditorState): CellOps | null {
  const t = targetCell(state);
  if (!t) return null;
  const rows = tableRows(t.table);
  return {
    canMergeDown: mergeDown(rows, t.row, t.index) !== null,
    canSplitSpan: t.node.attrs.rowspan > 1,
    canDeleteRow: deleteRow(rows, t.row) !== null,
    canDeleteCell: deleteCell(rows, t.row, t.index) !== null,
  };
}
