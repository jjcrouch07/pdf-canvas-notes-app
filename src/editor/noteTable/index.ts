import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { layoutRows, splitEven, TABLE_MIN_CELL_W, validTable, type CellSpec } from "../../core/tableGeometry";
import { TEXT_W_PX } from "../../ui/ribbon/rulerGeometry";
import { NoteCellNode, NoteRowNode, NoteTableNode, tableRows } from "./nodes";
import { CELL_NAME, ROW_NAME, TABLE_NAME } from "./names";
import { tableKeys, tableTabFallback } from "./keys";
import { CellRangeSelection, rangeSelectionPlugin } from "./selection";
import { highlightCells, hiddenSides, setCellAttrs, type CellAlign, type CellValign } from "./format";
import type { CellBorders } from "./nodes";
import { structureCommands } from "./structure";
import { clipboardPlugin } from "./clipboard";
import { swapCommands } from "./swap";

export { tableRows } from "./nodes";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    noteTable: {
      /** Inserts a rows x cols table of equal-width cells after the top-level block the caret is in. Refuses inside a list or a cell. */
      insertNoteTable: (opts: { rows: number; cols: number }) => ReturnType;
      /** Deletes the table the caret is in. */
      deleteNoteTable: () => ReturnType;
      /** Selects the rectangle of cells between the cells at two positions (each right before a cell). Refuses positions that are not cells of one table. */
      setCellSelection: (anchorPos: number, headPos: number) => ReturnType;
      /** Sets the text alignment of the selected cells (the cell range, or the caret's cell). */
      setCellAlign: (align: CellAlign) => ReturnType;
      setCellValign: (valign: CellValign) => ReturnType;
      /** Sets the background of the selected cells; null clears it. */
      setCellFill: (colour: string | null) => ReturnType;
      /** Turns the given sides of the selected cells on or off; sides not given stay as they are. A shared edge is drawn when either cell has its side on. */
      setCellBorders: (sides: Partial<CellBorders>) => ReturnType;
      /** Highlights all text in the selected cells, or removes it when every cell's text already has exactly this colour (a null colour always removes it). */
      highlightCells: (colour: string | null) => ReturnType;
      /** Writes the widths of `rows` onto the cells of the table at `tablePos` in one undo step. Refuses a table of another shape or widths that fail validTable. */
      setTableWidths: (tablePos: number, rows: CellSpec[][]) => ReturnType;
    };
  }
}

/** Left margins that leave room for spanned cells: each in-flow cell is pushed to its laid-out x. */
const gaps = new PluginKey("noteTableGaps");

/** Runs below tabNode (50): a Tab or Shift-Tab in a cell that no list or tab handler claimed moves to the next or previous cell. */
const NoteTableTabFallback = Extension.create({
  name: "noteTableTabFallback",
  priority: 10,
  addKeyboardShortcuts() {
    return tableTabFallback(this.editor);
  },
});

export const NoteTable = Extension.create({
  name: "noteTableSupport",
  priority: 1000, // above tabNode (50), the list keymap and the default arrows, so a table claims its keys first and returns false elsewhere

  addExtensions() {
    return [NoteTableNode, NoteRowNode, NoteCellNode, NoteTableTabFallback];
  },

  addKeyboardShortcuts() {
    return tableKeys(this.editor);
  },

  addCommands() {
    return {
      ...structureCommands,
      ...swapCommands,
      insertNoteTable: ({ rows, cols }) => ({ state, tr, dispatch }) => {
        const { $from } = state.selection;
        if ($from.depth > 1 || !Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) return false;
        const { schema } = state;
        const widths = splitEven(TEXT_W_PX, cols);
        if (widths.some((w) => w < TABLE_MIN_CELL_W)) return false;
        const para = schema.nodes.paragraph;
        const row = () => schema.nodes[ROW_NAME].create(null, widths.map((w) => schema.nodes[CELL_NAME].create({ w }, para.create())));
        const table = schema.nodes[TABLE_NAME].create(null, Array.from({ length: rows }, row));
        const pos = $from.depth >= 1 ? $from.after(1) : $from.pos;
        if (dispatch) {
          tr.insert(pos, pos >= state.doc.content.size ? [table, para.create()] : [table]);
          tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 4)));
          dispatch(tr.scrollIntoView());
        }
        return true;
      },
      setTableWidths: (tablePos, rows) => ({ state, tr, dispatch }) => {
        const table = state.doc.nodeAt(tablePos);
        if (table?.type.name !== TABLE_NAME || !validTable(rows, TEXT_W_PX)) return false;
        const current = tableRows(table);
        if (current.length !== rows.length || current.some((r, i) => r.length !== rows[i].length || r.some((c, j) => c.rowspan !== rows[i][j].rowspan))) return false;
        if (dispatch) {
          let rowPos = tablePos + 1;
          table.forEach((rowNode, _o, r) => {
            let cellAt = rowPos + 1;
            rowNode.forEach((cellNode, _co, c) => {
              if (cellNode.attrs.w !== rows[r][c].w) tr.setNodeMarkup(cellAt, undefined, { ...cellNode.attrs, w: rows[r][c].w });
              cellAt += cellNode.nodeSize;
            });
            rowPos += rowNode.nodeSize;
          });
          dispatch(tr);
        }
        return true;
      },
      setCellSelection: (anchorPos, headPos) => ({ state, tr, dispatch }) => {
        const sel = CellRangeSelection.create(state.doc, anchorPos, headPos);
        if (!sel) return false;
        if (dispatch) dispatch(tr.setSelection(sel));
        return true;
      },
      setCellAlign: (align) => ({ state, tr, dispatch }) => { const ok = setCellAttrs(state, tr, () => ({ align })); if (ok && dispatch) dispatch(tr); return ok; },
      setCellValign: (valign) => ({ state, tr, dispatch }) => { const ok = setCellAttrs(state, tr, () => ({ valign })); if (ok && dispatch) dispatch(tr); return ok; },
      setCellFill: (fill) => ({ state, tr, dispatch }) => { const ok = setCellAttrs(state, tr, () => ({ fill })); if (ok && dispatch) dispatch(tr); return ok; },
      setCellBorders: (sides) => ({ state, tr, dispatch }) => {
        const ok = setCellAttrs(state, tr, (n) => ({ borders: { ...(n.attrs.borders as CellBorders), ...sides } }));
        if (ok && dispatch) dispatch(tr);
        return ok;
      },
      highlightCells: (colour) => ({ state, tr, dispatch }) => { const ok = highlightCells(state, tr, colour); if (ok && dispatch) dispatch(tr); return ok; },
      deleteNoteTable: () => ({ state, tr, dispatch }) => {
        const { $from } = state.selection;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name !== TABLE_NAME) continue;
          if (dispatch) dispatch(tr.delete($from.before(d), $from.after(d)).scrollIntoView());
          return true;
        }
        return false;
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      rangeSelectionPlugin(),
      clipboardPlugin(),
      // Tables live at the top level only: pasted or otherwise arriving inside a cell or list item, one becomes an empty paragraph.
      new Plugin({
        key: new PluginKey("noteTableTopLevel"),
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((t) => t.docChanged)) return null;
          const nested: { from: number; to: number }[] = [];
          state.doc.descendants((node, pos, parent) => {
            if (node.type.name !== TABLE_NAME) return undefined;
            const top = parent?.type.name === "doc";
            if (!top) nested.push({ from: pos, to: pos + node.nodeSize });
            return top;
          });
          if (nested.length === 0) return null;
          const tr = state.tr;
          for (const r of nested.reverse()) tr.replaceWith(r.from, r.to, state.schema.nodes.paragraph.create());
          return tr;
        },
      }),
      new Plugin({
        key: gaps,
        props: {
          decorations: (state) => {
            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.type.name !== TABLE_NAME) return;
              const rows = tableRows(node);
              if (!validTable(rows, TEXT_W_PX)) {
                // No layout to find neighbours in: each cell hides the sides its own attrs turn off.
                let rowAt = pos + 1;
                node.forEach((rowNode) => {
                  let cellAt = rowAt + 1;
                  rowNode.forEach((cell) => {
                    const b = cell.attrs.borders as CellBorders;
                    const own = (["t", "r", "b", "l"] as const).filter((k) => !b[k]).join("");
                    if (own) decos.push(Decoration.node(cellAt, cellAt + cell.nodeSize, { "data-hide": own }));
                    cellAt += cell.nodeSize;
                  });
                  rowAt += rowNode.nodeSize;
                });
                return false;
              }
              const placed = layoutRows(rows, TEXT_W_PX);
              const byCell = new Map(placed.map((x) => [`${x.row}:${x.index}`, x] as const));
              const at = (r: number, c: number) => byCell.get(`${r}:${c}`)!;
              const hidden = hiddenSides(placed, (p) => node.child(p.row).child(p.index).attrs.borders as CellBorders);
              let offset = pos + 1;
              node.forEach((rowNode, _o, r) => {
                let end = 0; // right edge of the last in-flow cell
                const rowPos = offset;
                let cellPos = rowPos + 1;
                rowNode.forEach((cell, _co, c) => {
                  const p = at(r, c);
                  const attrs: Record<string, string> = {};
                  if (p.rowspan === 1) {
                    if (p.x > end) attrs.style = `margin-left:${p.x - end}px`;
                    end = p.x + p.w;
                  } else {
                    attrs.style = `left:${p.x}px`;
                  }
                  const hide = hidden.get(p);
                  if (hide) attrs["data-hide"] = hide;
                  if (Object.keys(attrs).length > 0) decos.push(Decoration.node(cellPos, cellPos + cell.nodeSize, attrs));
                  cellPos += cell.nodeSize;
                });
                offset += rowNode.nodeSize;
              });
              return false;
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
