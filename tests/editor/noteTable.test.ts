import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tableRows } from "../../src/editor/noteTable";
import { dropStockTables } from "../../src/editor/noteTable/legacy";
import { isTableCell, isTableNode } from "../../src/editor/noteTable/names";
import { tabBlocks } from "../../src/editor/tabRuns";
import { toolbarState } from "../../src/editor/toolbarState";
import { layoutRows } from "../../src/core/tableGeometry";
import { TEXT_W_PX } from "../../src/ui/ribbon/rulerGeometry";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const make = (content?: JSONContent): Editor => {
  const host = document.createElement("div");
  document.body.append(host);
  return (editor = new Editor({ element: host, extensions: noteExtensions(), content: content ?? { type: "doc", content: [para("")] } }));
};
const tableNode = (e: Editor) => { let t = null as ReturnType<Editor["state"]["doc"]["child"]> | null; e.state.doc.forEach((n) => { if (n.type.name === "noteTable" && !t) t = n; }); return t!; };
const cell = (w: number, extra: Record<string, unknown> = {}, text = "x"): JSONContent => ({ type: "noteCell", attrs: { w, ...extra }, content: [para(text)] });
const row = (...cells: JSONContent[]): JSONContent => ({ type: "noteRow", content: cells });

describe("note table", () => {
  it("inserts rows x cols with widths summing to TEXT_W_PX", () => {
    const e = make();
    expect(e.commands.insertNoteTable({ rows: 3, cols: 4 })).toBe(true);
    const rows = tableRows(tableNode(e));
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r).toHaveLength(4);
      expect(r.reduce((s, c) => s + c.w, 0)).toBe(TEXT_W_PX);
      expect(r.every((c) => c.rowspan === 1)).toBe(true);
    }
    expect(tableNode(e).child(0).child(0).attrs).toMatchObject({ rowspan: 1, align: "left", valign: "top", fill: null, borders: { t: true, r: true, b: true, l: true } });
  });
  it("refuses to insert inside a list item", () => {
    const e = make({ type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [para("one")] }] }] });
    e.commands.setTextSelection(3);
    expect(e.commands.insertNoteTable({ rows: 2, cols: 2 })).toBe(false);
    expect(e.getJSON().content!.some((n) => n.type === "noteTable")).toBe(false);
  });
  it("refuses to insert inside a cell", () => {
    const e = make();
    e.commands.insertNoteTable({ rows: 1, cols: 2 });
    expect(e.commands.insertNoteTable({ rows: 2, cols: 2 })).toBe(false);
  });
  it("round-trips through JSON", () => {
    const e = make();
    e.commands.insertNoteTable({ rows: 2, cols: 3 });
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(again.getJSON()).toEqual(e.getJSON());
    again.destroy();
  });
  it("deleteNoteTable removes the table the caret is in", () => {
    const e = make();
    e.commands.insertNoteTable({ rows: 2, cols: 2 });
    expect(e.commands.deleteNoteTable()).toBe(true);
    expect(e.getJSON().content!.some((n) => n.type === "noteTable")).toBe(false);
    expect(e.commands.deleteNoteTable()).toBe(false);
  });
  it("a saved stock table node is dropped and the note loads", () => {
    const stock: JSONContent = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [para("secret")] }, { type: "tableCell", content: [para("cell")] }] }] };
    const e = make(dropStockTables({ type: "doc", content: [para("before"), stock, para("after")] }));
    expect(e.state.doc.children.map((n) => n.type.name)).toEqual(["paragraph", "paragraph"]);
    expect(e.state.doc.textContent).toBe("beforeafter");
    const only = make(dropStockTables({ type: "doc", content: [stock] }));
    expect(only.state.doc.childCount).toBe(1);
  });
  it("knows when the caret is in a table", () => {
    const e = make({ type: "doc", content: [para("before"), para("")] });
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    e.commands.insertNoteTable({ rows: 2, cols: 2 });
    expect(toolbarState(e).inTable).toBe(true);
    e.commands.setTextSelection(2);
    expect(toolbarState(e).inTable).toBe(false);
  });
  it("lines inside cells are inTable and skipped by tab stops", () => {
    const e = make({ type: "doc", content: [para("above"), { type: "noteTable", content: [row(cell(TEXT_W_PX, {}, "cell"))] }] });
    e.commands.setTextSelection({ from: 2, to: e.state.doc.content.size - 3 });
    e.commands.addTabStopExact(131, 624);
    expect(tabBlocks(e.state.doc).slice(0, 2).map((b) => [b.inTable, b.stops])).toEqual([[false, [131]], [true, []]]);
  });
  it("names", () => {
    expect(isTableCell("noteCell")).toBe(true);
    expect(isTableCell("noteRow")).toBe(false);
    expect(isTableNode("noteRow")).toBe(true);
    expect(isTableNode("paragraph")).toBe(false);
  });
});

describe("note table view", () => {
  const spanDoc: JSONContent = {
    type: "doc",
    content: [{ type: "noteTable", content: [
      row(cell(100, { rowspan: 2 }, "tall"), cell(TEXT_W_PX - 100, {}, "r1")),
      row(cell(TEXT_W_PX - 100, {}, "r2")),
    ] }],
  };
  it("loads a hand-built rowspan table and lays it out", () => {
    const e = make(spanDoc);
    const rows = tableRows(tableNode(e));
    expect(layoutRows(rows, TEXT_W_PX).map((c) => [c.row, c.x, c.w])).toEqual([[0, 0, 100], [0, 100, TEXT_W_PX - 100], [1, 100, TEXT_W_PX - 100]]);
  });
  it("renders rows as lines, the spanning cell out of flow, and room left for it in the covered row", () => {
    const e = make(spanDoc);
    const dom = e.view.dom.querySelector(".note-table") as HTMLElement;
    const rowEls = dom.querySelectorAll(".nt-row");
    expect(rowEls).toHaveLength(2);
    const spanEl = rowEls[0].querySelector('[data-rowspan="2"]') as HTMLElement;
    expect(spanEl).toBeTruthy();
    expect(spanEl.style.width).toBe("100px");
    expect(spanEl.classList.contains("nt-span")).toBe(true);
    expect(spanEl.style.left).toBe("0px");
    const covered = rowEls[1].querySelectorAll<HTMLElement>(".nt-cell");
    expect(covered).toHaveLength(1);
    expect(covered[0].style.marginLeft).toBe("100px");
    expect(dom.textContent).toContain("tall");
  });
});
