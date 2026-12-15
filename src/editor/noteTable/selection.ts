import { Fragment, Slice, type Node as PMNode, type ResolvedPos } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection, SelectionRange, TextSelection, type EditorState, type SelectionBookmark, type Transaction } from "@tiptap/pm/state";
import type { Mappable } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { cellsInRange } from "../../core/tableGeometry";
import { CELL_NAME, ROW_NAME } from "./names";
import { tableRows } from "./nodes";

/** True when `$pos` sits directly before a table cell. */
export const isCellPos = ($pos: ResolvedPos): boolean => $pos.parent.type.name === ROW_NAME && $pos.nodeAfter?.type.name === CELL_NAME;

/** The table that holds the cell before `$cell` and its position, or null when `$cell` is not directly before a cell. */
function tableOf($cell: ResolvedPos): { table: PMNode; tablePos: number } | null {
  if (!isCellPos($cell) || $cell.depth < 2) return null;
  return { table: $cell.node($cell.depth - 1), tablePos: $cell.before($cell.depth - 1) };
}

/** Document position before the cell at row/index of the table at `tablePos`. */
export function cellPosIn(table: PMNode, tablePos: number, row: number, index: number): number {
  let pos = tablePos + 1;
  for (let r = 0; r < row; r++) pos += table.child(r).nodeSize;
  pos += 1;
  for (let i = 0; i < index; i++) pos += table.child(row).child(i).nodeSize;
  return pos;
}

/** Positions before every cell between the two cells, in reading order (see cellsInRange). Empty when they are not in one table. */
export function cellPositionsBetween($anchor: ResolvedPos, $head: ResolvedPos): number[] {
  const a = tableOf($anchor);
  const h = tableOf($head);
  if (!a || !h || a.tablePos !== h.tablePos) return [];
  const at = (r: ResolvedPos) => ({ row: r.index(r.depth - 1), index: r.index() });
  try {
    return cellsInRange(tableRows(a.table), at($anchor), at($head)).map((c) => cellPosIn(a.table, a.tablePos, c.row, c.index));
  } catch { return []; } // a table whose rows do not line up has no layout to select in
}

/**
 * A rectangle of table cells. `$anchorCell` and `$headCell` are positions right before the cells where the selection started and
 * where it now ends; `ranges` holds one range per selected cell covering that cell's content. Not drawn by the browser
 * (`visible` is false): the plugin below paints `nt-selected` on each cell instead.
 */
export class CellRangeSelection extends Selection {
  readonly $anchorCell: ResolvedPos;
  readonly $headCell: ResolvedPos;

  constructor($anchorCell: ResolvedPos, $headCell: ResolvedPos = $anchorCell) {
    const doc = $anchorCell.doc;
    const ranges = cellPositionsBetween($anchorCell, $headCell).map((pos) => {
      const cell = doc.nodeAt(pos)!;
      return new SelectionRange(doc.resolve(pos + 1), doc.resolve(pos + cell.nodeSize - 1));
    });
    if (ranges.length === 0) throw new RangeError("CellRangeSelection needs two cells of one table");
    // $anchor/$head are the anchor and head cells' content starts (scroll-follow and `head` use them); $from/$to still come from ranges[0] / the last range.
    super(doc.resolve($anchorCell.pos + 1), doc.resolve($headCell.pos + 1), ranges);
    this.$anchorCell = $anchorCell;
    this.$headCell = $headCell;
  }

  /** The selection between the cells at two positions (each right before a cell), or null when they are not cells of one table. */
  static create(doc: PMNode, anchorPos: number, headPos: number): CellRangeSelection | null {
    if (anchorPos < 0 || headPos < 0 || anchorPos > doc.content.size || headPos > doc.content.size) return null;
    const a = doc.resolve(anchorPos);
    const h = doc.resolve(headPos);
    return cellPositionsBetween(a, h).length > 0 ? new CellRangeSelection(a, h) : null;
  }

  /** The browser's own selection is hidden: the painted `nt-selected` class shows the cells. */
  visible = false;
  get empty(): boolean { return false; }

  map(doc: PMNode, mapping: Mappable): Selection {
    const a = doc.resolve(mapping.map(this.$anchorCell.pos));
    const h = doc.resolve(mapping.map(this.$headCell.pos));
    if (cellPositionsBetween(a, h).length > 0) return new CellRangeSelection(a, h);
    return Selection.near(h, 1);
  }

  eq(other: Selection): boolean {
    return other instanceof CellRangeSelection && other.$anchorCell.pos === this.$anchorCell.pos && other.$headCell.pos === this.$headCell.pos;
  }

  /** The content of the selected cells, one after the other. */
  content(): Slice {
    const doc = this.$anchorCell.doc;
    const nodes: PMNode[] = [];
    for (const r of this.ranges) doc.slice(r.$from.pos, r.$to.pos).content.forEach((n) => nodes.push(n));
    return new Slice(Fragment.from(nodes), 0, 0);
  }

  /** Clears every selected cell (one empty paragraph each); a non-empty `content` is then inserted at the start of the head cell. */
  replace(tr: Transaction, content: Slice = Slice.empty): void {
    clearCells(tr, this);
    if (content.size > 0) {
      const at = tr.mapping.map(this.$headCell.pos) + 2;
      tr.replace(at, at, content);
    }
  }

  toJSON(): { type: string; anchor: number; head: number } {
    return { type: JSON_ID, anchor: this.$anchorCell.pos, head: this.$headCell.pos };
  }

  static fromJSON(doc: PMNode, json: { anchor: number; head: number }): Selection {
    return CellRangeSelection.create(doc, json.anchor, json.head) ?? Selection.atStart(doc);
  }

  getBookmark(): SelectionBookmark {
    return new RangeBookmark(this.$anchorCell.pos, this.$headCell.pos);
  }
}

class RangeBookmark implements SelectionBookmark {
  constructor(private readonly anchor: number, private readonly head: number) {}
  map(mapping: Mappable): SelectionBookmark { return new RangeBookmark(mapping.map(this.anchor), mapping.map(this.head)); }
  resolve(doc: PMNode): Selection { return CellRangeSelection.create(doc, this.anchor, this.head) ?? Selection.near(doc.resolve(Math.min(this.head, doc.content.size)), 1); }
}

const JSON_ID = "noteCellRange";
try { Selection.jsonID(JSON_ID, CellRangeSelection); } catch { /* already registered (hot reload) */ }

/** Replaces the content of every selected cell with one empty paragraph. The selection is restored on the same cells. */
export function clearCells(tr: Transaction, sel: CellRangeSelection): void {
  const paragraph = tr.doc.type.schema.nodes.paragraph;
  const anchor = sel.$anchorCell.pos;
  const head = sel.$headCell.pos;
  const from = tr.mapping.maps.length;
  for (const r of [...sel.ranges].reverse()) tr.replaceWith(r.$from.pos, r.$to.pos, paragraph.create());
  const after = tr.mapping.slice(from);
  const next = CellRangeSelection.create(tr.doc, after.map(anchor), after.map(head));
  if (next) tr.setSelection(next);
}

/** Collapses a range to a caret at the end of its head cell's content. */
export function collapseToHead(state: EditorState): Transaction | null {
  const sel = state.selection;
  if (!(sel instanceof CellRangeSelection)) return null;
  const cell = state.doc.nodeAt(sel.$headCell.pos)!;
  const end = Selection.findFrom(state.doc.resolve(sel.$headCell.pos + cell.nodeSize - 1), -1, true)?.from ?? sel.$headCell.pos + 2;
  return state.tr.setSelection(TextSelection.create(state.doc, end));
}

/** Position right before the cell under a pointer event's target, or null when it is not in a table cell. */
function cellUnder(view: EditorView, target: EventTarget | null): number | null {
  const el = target instanceof Element ? target.closest("[data-note-cell]") : null;
  if (!el || !view.dom.contains(el)) return null;
  try {
    const $in = view.state.doc.resolve(view.posAtDOM(el, 0));
    for (let d = $in.depth; d > 0; d--) if ($in.node(d).type.name === CELL_NAME) return $in.before(d);
  } catch { /* not a document position */ }
  return null;
}

const key = new PluginKey("noteTableRange");

/** Click-drag across cells, the typing rule, and the painted `nt-selected` class. Keys (Shift+arrows, Escape, Delete) live in keys.ts. */
export function rangeSelectionPlugin(): Plugin {
  let stopActive: (() => void) | null = null; // ends a drag in progress
  return new Plugin({
    key,
    view: () => ({ destroy: () => stopActive?.() }),
    props: {
      decorations: (state) => {
        const sel = state.selection;
        if (!(sel instanceof CellRangeSelection)) return null;
        return DecorationSet.create(state.doc, cellPositionsBetween(sel.$anchorCell, sel.$headCell).map((pos) => Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, { class: "nt-selected" })));
      },
      handleTextInput: (view, _from, _to, text) => {
        const tr = collapseToHead(view.state);
        if (!tr) return false;
        const at = tr.selection.from;
        tr.insertText(text, at).setSelection(TextSelection.create(tr.doc, at + text.length));
        view.dispatch(tr);
        return true;
      },
      handleDOMEvents: {
        mousedown: (view, event) => {
          if (event.button !== 0) return false;
          const start = cellUnder(view, event.target);
          if (start === null) return false;
          const doc = view.dom.ownerDocument;
          const move = (e: MouseEvent): void => {
            if (e.buttons === 0) { stop(); return; } // the button was released outside the window: no mouseup reached us
            const over = cellUnder(view, e.target);
            if (over === null) return;
            if (over === start) { // dragged back onto the start cell: the range shrinks back to a caret there
              if (view.state.selection instanceof CellRangeSelection) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(start + 1))));
              return;
            }
            const next = CellRangeSelection.create(view.state.doc, start, over);
            if (next && !view.state.selection.eq(next)) view.dispatch(view.state.tr.setSelection(next));
          };
          const stop = (): void => { doc.removeEventListener("mousemove", move); doc.removeEventListener("mouseup", stop); stopActive = null; };
          stopActive?.();
          stopActive = stop;
          doc.addEventListener("mousemove", move);
          doc.addEventListener("mouseup", stop);
          return false;
        },
      },
    },
  });
}
