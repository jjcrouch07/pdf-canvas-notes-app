import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { layoutRows, splitEven, TABLE_MIN_CELL_W, validTable, type CellSpec } from "../../core/tableGeometry";
import { TEXT_W_PX } from "../../ui/ribbon/rulerGeometry";
import { NoteCellNode, NoteRowNode, NoteTableNode, tableRows } from "./nodes";
import { CELL_NAME, ROW_NAME, TABLE_NAME } from "./names";
import { tableKeys, tableTabFallback } from "./keys";
import { CellRangeSelection, rangeSelectionPlugin } from "./selection";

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
              if (!validTable(rows, TEXT_W_PX)) return false;
              const placed = layoutRows(rows, TEXT_W_PX);
              let offset = pos + 1;
              node.forEach((rowNode, _o, r) => {
                let end = 0; // right edge of the last in-flow cell
                const rowPos = offset;
                let cellPos = rowPos + 1;
                rowNode.forEach((cell, _co, c) => {
                  const p = placed.find((x) => x.row === r && x.index === c)!;
                  if (p.rowspan === 1) {
                    if (p.x > end) decos.push(Decoration.node(cellPos, cellPos + cell.nodeSize, { style: `margin-left:${p.x - end}px` }));
                    end = p.x + p.w;
                  } else {
                    decos.push(Decoration.node(cellPos, cellPos + cell.nodeSize, { style: `left:${p.x}px` }));
                  }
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
