import { Fragment, DOMSerializer, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { sanitizeCellJSON } from "../../core/tableSanitize";
import { cellsToText, scaleToWidth, textToCells } from "../../core/tableGeometry";
import { TEXT_W_PX } from "../../ui/ribbon/rulerGeometry";
import { CELL_NAME, ROW_NAME, TABLE_NAME } from "./names";
import { cellPositionsBetween, CellRangeSelection, clearCells } from "./selection";

/** Clipboard type that carries the copied cells with their widths, spans and formatting. */
export const TABLE_MIME = "application/x-pdfnotes-table";
const FORMAT_ATTRS = ["align", "valign", "fill", "borders"] as const;
const MAX_CELLS = 2000;

const cellText = (cell: PMNode): string => cell.textBetween(0, cell.content.size, " ", " ").replace(/\s+/g, " ").trim();

/** Rows of copied cells, grouped by the table row each came from. */
function selectedRows(state: EditorState, sel: CellRangeSelection): PMNode[][] {
  const rows = new Map<number, PMNode[]>();
  for (const pos of cellPositionsBetween(sel.$anchorCell, sel.$headCell)) {
    const r = state.doc.resolve(pos).index(sel.$anchorCell.depth - 1);
    const list = rows.get(r) ?? [];
    list.push(state.doc.nodeAt(pos)!);
    rows.set(r, list);
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
}

/** The cells in a payload from the clipboard, or null when it is not a well-formed list of rows of cells. Parsed through the schema, never as HTML. */
export function readPayload(raw: string, state: EditorState): PMNode[][] | null {
  if (!raw || raw.length > 5_000_000) return null;
  try {
    const data = JSON.parse(raw) as { v?: unknown; rows?: unknown };
    if (data?.v !== 1 || !Array.isArray(data.rows) || data.rows.length === 0) return null;
    let count = 0;
    const rows: PMNode[][] = [];
    for (const r of data.rows) {
      if (!Array.isArray(r) || r.length === 0) return null;
      const cells: PMNode[] = [];
      for (const c of r) {
        const clean = ++count > MAX_CELLS ? null : sanitizeCellJSON(c);
        if (!clean) return null;
        const node = state.schema.nodeFromJSON(clean);
        node.check();
        let nested = false;
        node.descendants((n) => { if (n.type.name === TABLE_NAME || n.type.name === CELL_NAME) nested = true; });
        if (nested) return null;
        cells.push(node);
      }
      rows.push(cells);
    }
    return rows;
  } catch { return null; }
}

function writeCopy(state: EditorState, sel: CellRangeSelection, data: DataTransfer): void {
  const rows = selectedRows(state, sel);
  data.setData("text/plain", cellsToText(rows.map((r) => r.map(cellText))));
  data.setData(TABLE_MIME, JSON.stringify({ v: 1, rows: rows.map((r) => r.map((c) => c.toJSON())) }));
  const table = state.schema.nodes[TABLE_NAME].create(null, rows.map((r) => state.schema.nodes[ROW_NAME].create(null, r)));
  const holder = document.createElement("div");
  holder.append(DOMSerializer.fromSchema(state.schema).serializeNode(table));
  data.setData("text/html", holder.innerHTML);
}

/** Positions before the cells a paste overwrites: the selected range, or from the caret's cell to the end of its table. */
function targetCells(state: EditorState): number[] {
  const sel = state.selection;
  if (sel instanceof CellRangeSelection) return cellPositionsBetween(sel.$anchorCell, sel.$headCell);
  const { $from } = sel;
  for (let d = $from.depth; d > 1; d--) {
    if ($from.node(d).type.name !== CELL_NAME) continue;
    const table = $from.node(d - 2);
    const tablePos = $from.before(d - 2);
    const out: number[] = [];
    let rowPos = tablePos + 1;
    table.forEach((rowNode) => {
      let at = rowPos + 1;
      rowNode.forEach((c) => { out.push(at); at += c.nodeSize; });
      rowPos += rowNode.nodeSize;
    });
    return out.filter((p) => p >= $from.before(d));
  }
  return [];
}

/** Overwrites the target cells in reading order with `values` (cells: content and formatting; text: content only). One transaction. */
function fill(view: EditorView, values: (PMNode | string)[]): boolean {
  const { state } = view;
  const targets = targetCells(state);
  if (targets.length === 0) return false;
  const tr = state.tr;
  const sel = state.selection;
  const n = Math.min(targets.length, values.length);
  for (let i = n - 1; i >= 0; i--) {
    const pos = targets[i];
    const cell = state.doc.nodeAt(pos)!;
    const v = values[i];
    const content = typeof v === "string"
      ? Fragment.from(state.schema.nodes.paragraph.create(null, v ? state.schema.text(v) : undefined))
      : v.content;
    tr.replaceWith(pos + 1, pos + cell.nodeSize - 1, content);
    if (typeof v !== "string") {
      const attrs = { ...cell.attrs };
      for (const k of FORMAT_ATTRS) attrs[k] = v.attrs[k];
      tr.setNodeMarkup(pos, undefined, attrs);
    }
  }
  if (sel instanceof CellRangeSelection) {
    const next = CellRangeSelection.create(tr.doc, tr.mapping.map(sel.$anchorCell.pos), tr.mapping.map(sel.$headCell.pos));
    if (next) tr.setSelection(next);
  }
  view.dispatch(tr.scrollIntoView().setMeta("uiEvent", "paste"));
  return true;
}

const plainOf = (rows: PMNode[][]): string => cellsToText(rows.map((r) => r.map(cellText)));

/** Copy, cut and paste of table cells (see the module notes in index.ts). */
export function clipboardPlugin(): Plugin {
  let bypass = false; // set while handing text back to ProseMirror's own paste
  const asText = (view: EditorView, text: string): boolean => {
    if (!text) return false;
    bypass = true;
    try { view.pasteText(text); } finally { bypass = false; }
    return true;
  };
  const copyEvent = (cut: boolean) => (view: EditorView, event: Event): boolean => {
    const sel = view.state.selection;
    const data = (event as ClipboardEvent).clipboardData;
    if (!(sel instanceof CellRangeSelection) || !data) return false;
    event.preventDefault();
    writeCopy(view.state, sel, data);
    if (cut && view.editable) {
      const tr = view.state.tr;
      clearCells(tr, sel);
      view.dispatch(tr.scrollIntoView().setMeta("uiEvent", "cut"));
    }
    return true;
  };
  return new Plugin({
    key: new PluginKey("noteTableClipboard"),
    props: {
      handleDOMEvents: { copy: copyEvent(false), cut: copyEvent(true) },
      handlePaste: (view, event) => {
        if (bypass || !view.editable) return false;
        const data = event.clipboardData;
        if (!data) return false;
        const { state } = view;
        const text = data.getData("text/plain");
        const cells = readPayload(data.getData(TABLE_MIME), state);
        const inCells = state.selection instanceof CellRangeSelection || targetCells(state).length > 0;
        if (inCells) {
          if (cells) return fill(view, cells.flat());
          if (state.selection instanceof CellRangeSelection) return text ? fill(view, textToCells(text).flat()) : false;
          return false;
        }
        // A payload that is there but unusable (malformed, hostile) pastes its plain text; with none, ProseMirror's own paste runs (an HTML <table> from elsewhere loses its wrapper there and keeps its text and formatting).
        if (!cells) return data.getData(TABLE_MIME) ? asText(view, text) : false;
        // A new table goes after the top-level block the caret is in; anywhere deeper (a list item) the slice pastes as text.
        const { $from } = state.selection;
        // The copied cells may cover only part of a table's width: stretch them to the text width, or paste text when they do not form a table.
        const scaled = $from.depth === 1 ? scaleToWidth(cells.map((r) => r.map((c) => ({ w: Number(c.attrs.w), rowspan: Number(c.attrs.rowspan) }))), TEXT_W_PX) : null;
        if (!scaled) return asText(view, plainOf(cells));
        const table = state.schema.nodes[TABLE_NAME].create(null, cells.map((r, i) => state.schema.nodes[ROW_NAME].create(null, r.map((c, j) => c.type.create({ ...c.attrs, w: scaled[i][j].w }, c.content)))));
        const pos = $from.after(1);
        const tr = state.tr;
        const last = pos >= state.doc.content.size;
        tr.insert(pos, last ? [table, state.schema.nodes.paragraph.create()] : [table]);
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 3)));
        view.dispatch(tr.scrollIntoView().setMeta("uiEvent", "paste"));
        return true;
      },
    },
  });
}
