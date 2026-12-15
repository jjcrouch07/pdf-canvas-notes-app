import type { Editor } from "@tiptap/core";
import type { Node as PMNode, ResolvedPos } from "@tiptap/pm/model";
import { Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { cellAbove, cellBelow, layoutRows } from "../../core/tableGeometry";
import { CELL_NAME, ROW_NAME } from "./names";
import { clearCells, CellRangeSelection, collapseToHead } from "./selection";
import { tableRows } from "./nodes";

/** Where the caret sits in its cell: x in table-relative unzoomed px, and whether it is on the cell's first and last visual line. */
export type CaretGeometry = (view: EditorView, tablePos: number, pos: number, cellStart: number, cellEnd: number) => { x: number; firstLine: boolean; lastLine: boolean } | null;

const LINE_SLOP = 2;

const readDom: CaretGeometry = (view, tablePos, pos, cellStart, cellEnd) => {
  try {
    const table = view.nodeDOM(tablePos);
    if (!(table instanceof HTMLElement)) return null;
    const c = view.coordsAtPos(pos);
    const first = view.coordsAtPos(cellStart);
    const last = view.coordsAtPos(cellEnd);
    const tr = table.getBoundingClientRect();
    const scale = table.offsetWidth ? tr.width / table.offsetWidth : 1; // CSS zoom scales client rects but not the stored px
    return { x: (c.left - tr.left) / scale, firstLine: Math.abs(c.top - first.top) < LINE_SLOP, lastLine: Math.abs(last.bottom - c.bottom) < LINE_SLOP };
  } catch { return null; } // no layout (jsdom): leave the arrow to the default
};

/** A seam for tests: jsdom has no layout, so they supply the caret's x and line position. */
export const caretGeometry: { current: CaretGeometry | null } = { current: null };

interface Ctx { table: PMNode; tablePos: number; row: number; index: number }

/** Where keys act: inside the head cell for a cell range, else the start of the selection. */
function anchorOf(selection: Selection): ResolvedPos {
  return selection instanceof CellRangeSelection ? selection.$headCell.doc.resolve(selection.$headCell.pos + 1) : selection.$from;
}

/** The table cell the selection head is in (the innermost cell), or null. */
function context($from: ResolvedPos): Ctx | null {
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name !== CELL_NAME) continue;
    return { table: $from.node(d - 2), tablePos: $from.before(d - 2), row: $from.index(d - 2), index: $from.index(d - 1) };
  }
  return null;
}

/** Document position of the cell at row/index. */
function cellPos(ctx: Ctx, row: number, index: number): number {
  let pos = ctx.tablePos + 1;
  for (let r = 0; r < row; r++) pos += ctx.table.child(r).nodeSize;
  pos += 1; // into the row
  for (let i = 0; i < index; i++) pos += ctx.table.child(row).child(i).nodeSize;
  return pos;
}

/** The first and last cursor positions inside the cell at `pos`. */
function cellRange(editor: Editor, pos: number): { start: number; end: number } {
  const { doc } = editor.state;
  const cell = doc.nodeAt(pos)!;
  const start = Selection.findFrom(doc.resolve(pos + 1), 1, true)?.from ?? pos + 2;
  const end = Selection.findFrom(doc.resolve(pos + cell.nodeSize - 1), -1, true)?.from ?? pos + cell.nodeSize - 2;
  return { start, end };
}

type Edge = "all" | "start" | "end";

function goTo(editor: Editor, ctx: Ctx, row: number, index: number, edge: Edge): boolean {
  const { start, end } = cellRange(editor, cellPos(ctx, row, index));
  const sel = edge === "all" ? TextSelection.create(editor.state.doc, start, end) : TextSelection.create(editor.state.doc, edge === "start" ? start : end);
  editor.view.dispatch(editor.state.tr.setSelection(sel).scrollIntoView());
  return true;
}

/** Cells in reading order: the neighbour before or after row/index, or null at either end of the table. */
function neighbour(ctx: Ctx, dir: 1 | -1): { row: number; index: number } | null {
  let { row, index } = ctx;
  index += dir;
  if (index < 0 || index >= ctx.table.child(row).childCount) {
    row += dir;
    if (row < 0 || row >= ctx.table.childCount) return null;
    index = dir === 1 ? 0 : ctx.table.child(row).childCount - 1;
  }
  return { row, index };
}

/** Appends a row under the table with the last row's widths; cells spanning into the last row are not continued. */
function addRow(editor: Editor, ctx: Ctx): boolean {
  const { schema } = editor.state;
  const rows = tableRows(ctx.table);
  const last = rows.length - 1;
  const tableW = rows[0].reduce((s, c) => s + c.w, 0);
  const covering = layoutRows(rows, tableW).filter((p) => p.row + p.rowspan > last).sort((a, b) => a.x - b.x);
  // Same widths and formatting as the row above (insert row below does the same).
  const newRow = schema.nodes[ROW_NAME].create(null, covering.map((p) => {
    const { align, valign, fill, borders } = ctx.table.child(p.row).child(p.index).attrs;
    return schema.nodes[CELL_NAME].create({ w: p.w, align, valign, fill, borders }, schema.nodes.paragraph.create());
  }));
  const at = ctx.tablePos + ctx.table.nodeSize - 1;
  const tr = editor.state.tr.insert(at, newRow);
  tr.setSelection(TextSelection.near(tr.doc.resolve(at + 3)));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Moves to the next or previous cell, appending a row after the last cell. `listKeysFirst` (the high-priority pass) leaves
 * the key alone when the caret is in a list item, or when a Shift-Tab lift was just made (Tab then restores the list):
 * ListExit and the list keymap own those. Whatever they decline reaches the low-priority pass, which always moves.
 */
function tab(editor: Editor, back: boolean, listKeysFirst: boolean): boolean {
  const $from = anchorOf(editor.state.selection);
  const ctx = context($from);
  if (!ctx) return false;
  if (listKeysFirst) {
    for (let d = $from.depth; d > 0 && $from.node(d).type.name !== CELL_NAME; d--) if ($from.node(d).type.name === "listItem") return false;
    if (!back && (editor.storage as unknown as { listExit?: { lifted?: boolean } }).listExit?.lifted) return false;
  }
  const to = neighbour(ctx, back ? -1 : 1);
  if (to) return goTo(editor, ctx, to.row, to.index, "all");
  return back ? true : addRow(editor, ctx);
}

/** Shift+arrow: extends a text selection at its cell's edge, or a cell range, by one cell in that direction. Elsewhere the browser extends the text. */
function extend(editor: Editor, key: Arrow): boolean {
  const { selection } = editor.state;
  const ctx = context(anchorOf(selection));
  if (!ctx) return false;
  const rows = tableRows(ctx.table);
  let to: { row: number; index: number } | null;
  let edge: number | null = null; // where a text selection goes when there is no cell further up or down
  if (selection instanceof CellRangeSelection) {
    if (key === "ArrowLeft" || key === "ArrowRight") to = neighbour(ctx, key === "ArrowLeft" ? -1 : 1);
    else {
      const x = layoutRows(rows, rows[0].reduce((s, c) => s + c.w, 0)).find((p) => p.row === ctx.row && p.index === ctx.index)!.x;
      to = (key === "ArrowUp" ? cellAbove : cellBelow)(rows, ctx.row, ctx.index, x);
    }
  } else {
    const here = cellRange(editor, cellPos(ctx, ctx.row, ctx.index));
    const pos = selection.head;
    if (key === "ArrowLeft" || key === "ArrowRight") {
      if (pos !== (key === "ArrowLeft" ? here.start : here.end)) return false;
      to = neighbour(ctx, key === "ArrowLeft" ? -1 : 1);
    } else {
      const geo = (caretGeometry.current ?? readDom)(editor.view, ctx.tablePos, pos, here.start, here.end);
      if (!geo || !(key === "ArrowUp" ? geo.firstLine : geo.lastLine)) return false;
      to = (key === "ArrowUp" ? cellAbove : cellBelow)(rows, ctx.row, ctx.index, geo.x);
      edge = key === "ArrowUp" ? here.start : here.end;
    }
  }
  if (!to) {
    // At the table's edge: keep the caret inside the table (never half-selected), but extend the text to the cell's start or end like a normal Shift+Up or Shift+Down.
    if (edge !== null) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, selection.anchor, edge)).scrollIntoView());
    return true;
  }
  const anchorPos = selection instanceof CellRangeSelection ? selection.$anchorCell.pos : cellPos(ctx, ctx.row, ctx.index);
  const next = CellRangeSelection.create(editor.state.doc, anchorPos, cellPos(ctx, to.row, to.index));
  if (!next) return false;
  editor.view.dispatch(editor.state.tr.setSelection(next).scrollIntoView());
  return true;
}

type Arrow = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

function arrow(editor: Editor, key: Arrow): boolean {
  const { selection } = editor.state;
  if (selection instanceof CellRangeSelection) {
    const ctx = context(anchorOf(selection));
    if (!ctx) return false;
    const { start, end } = cellRange(editor, cellPos(ctx, ctx.row, ctx.index));
    const at = key === "ArrowLeft" || key === "ArrowUp" ? start : end;
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at)).scrollIntoView());
    return true;
  }
  if (!selection.empty) return false;
  const ctx = context(selection.$from);
  if (!ctx) return false;
  const here = cellRange(editor, cellPos(ctx, ctx.row, ctx.index));
  const pos = selection.from;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const back = key === "ArrowLeft";
    if (pos !== (back ? here.start : here.end)) return false;
    const to = neighbour(ctx, back ? -1 : 1);
    return to ? goTo(editor, ctx, to.row, to.index, back ? "end" : "start") : false;
  }
  const geo = (caretGeometry.current ?? readDom)(editor.view, ctx.tablePos, pos, here.start, here.end);
  if (!geo) return false;
  const up = key === "ArrowUp";
  if (!(up ? geo.firstLine : geo.lastLine)) return false;
  const to = (up ? cellAbove : cellBelow)(tableRows(ctx.table), ctx.row, ctx.index, geo.x);
  return to ? goTo(editor, ctx, to.row, to.index, up ? "end" : "start") : false;
}

/** Shortcuts for moving between the cells of a note table; every one returns false outside a table. */
export const tableKeys = (editor: Editor): Record<string, () => boolean> => ({
  Tab: () => tab(editor, false, true),
  "Shift-Tab": () => tab(editor, true, true),
  ArrowLeft: () => arrow(editor, "ArrowLeft"),
  ArrowRight: () => arrow(editor, "ArrowRight"),
  ArrowUp: () => arrow(editor, "ArrowUp"),
  ArrowDown: () => arrow(editor, "ArrowDown"),
  "Shift-ArrowLeft": () => extend(editor, "ArrowLeft"),
  "Shift-ArrowRight": () => extend(editor, "ArrowRight"),
  "Shift-ArrowUp": () => extend(editor, "ArrowUp"),
  "Shift-ArrowDown": () => extend(editor, "ArrowDown"),
  Escape: () => {
    const tr = collapseToHead(editor.state);
    if (!tr) return false;
    editor.view.dispatch(tr.scrollIntoView());
    return true;
  },
  Delete: () => clearRange(editor),
  Backspace: () => clearRange(editor),
});

/** Delete or Backspace over a cell range empties every selected cell. */
function clearRange(editor: Editor): boolean {
  const { selection } = editor.state;
  if (!(selection instanceof CellRangeSelection)) return false;
  const tr = editor.state.tr;
  clearCells(tr, selection);
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** Low-priority pass (below tabNode): Tab and Shift-Tab nobody else claimed, e.g. a list item that cannot nest, move cell to cell. */
export const tableTabFallback = (editor: Editor): Record<string, () => boolean> => ({
  Tab: () => tab(editor, false, false),
  "Shift-Tab": () => tab(editor, true, false),
});
