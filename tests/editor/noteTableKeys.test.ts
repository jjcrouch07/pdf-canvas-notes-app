import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tableRows } from "../../src/editor/noteTable";
import { caretGeometry, tableKeys, type CaretGeometry } from "../../src/editor/noteTable/keys";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; caretGeometry.current = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text: string, extra: JSONContent[] = []): JSONContent => ({ type: "noteCell", attrs: { w }, content: [para(text), ...extra] });
const spanCell = (w: number, text: string, rowspan: number): JSONContent => ({ type: "noteCell", attrs: { w, rowspan }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const make = (content: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content }));
const press = (e: Editor, key: string, shiftKey = false): boolean => !!e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key, shiftKey })));
const selText = (e: Editor): string => e.state.doc.textBetween(e.state.selection.from, e.state.selection.to);
/** Puts the caret at the start of the first occurrence of `text`, plus `offset` characters. */
const caretIn = (e: Editor, text: string, offset = 0): void => {
  let at = -1;
  e.state.doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text === text) at = pos; });
  e.commands.setTextSelection(at + offset);
};
const grid = (): JSONContent => ({
  type: "doc",
  content: [{ type: "noteTable", content: [row(cell(300, "aa"), cell(300, "bb")), row(cell(300, "cc"), cell(300, "dd"))] }],
});
const tableNode = (e: Editor) => e.state.doc.child(0);

describe("Tab and Shift-Tab in a table", () => {
  it("Tab moves to the next cell and selects its content", () => {
    const e = make(grid());
    caretIn(e, "aa", 1);
    expect(press(e, "Tab")).toBe(true);
    expect(selText(e)).toBe("bb");
    expect(press(e, "Tab")).toBe(true);
    expect(selText(e)).toBe("cc");
    expect(press(e, "Tab", true)).toBe(true);
    expect(selText(e)).toBe("bb");
  });
  it("Shift-Tab at the first cell stays put", () => {
    const e = make(grid());
    caretIn(e, "aa", 1);
    const before = e.state.selection.from;
    expect(press(e, "Tab", true)).toBe(true);
    expect(e.state.selection.from).toBe(before);
  });
  it("Tab in the last cell adds a row copying the current row's widths", () => {
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [row(cell(200, "aa"), cell(400, "bb"))] }] });
    caretIn(e, "bb", 1);
    expect(press(e, "Tab")).toBe(true);
    const rows = tableRows(tableNode(e));
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual([{ w: 200, rowspan: 1 }, { w: 400, rowspan: 1 }]);
    expect(tableNode(e).child(1).textContent).toBe("");
    expect(e.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(e.state.selection.from).toBeGreaterThan(tableNode(e).child(0).nodeSize);
  });
  it("Tab in the last cell copies align, fill and borders onto the new row's cells", () => {
    const styled = { type: "noteCell", attrs: { w: 300, align: "center", valign: "middle", fill: "#ffcc00", borders: { t: false, r: true, b: true, l: false } }, content: [para("zz")] } as JSONContent;
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [row(cell(300, "aa"), styled)] }] });
    caretIn(e, "zz", 1);
    expect(press(e, "Tab")).toBe(true);
    const made = tableNode(e).child(1).child(1).attrs;
    expect(made).toMatchObject({ w: 300, align: "center", valign: "middle", fill: "#ffcc00", borders: { t: false, r: true, b: true, l: false } });
  });
  it("the new row has no spans continued: a cell spanning into the last row is split by its width", () => {
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [row(spanCell(200, "aa", 2), cell(400, "bb")), row(cell(400, "cc"))] }] });
    caretIn(e, "cc", 1);
    press(e, "Tab");
    const rows = tableRows(tableNode(e));
    expect(rows[2]).toEqual([{ w: 200, rowspan: 1 }, { w: 400, rowspan: 1 }]);
  });
  it("Tab is not swallowed outside tables", () => {
    const e = make({ type: "doc", content: [para("plain")] });
    e.commands.setTextSelection(2);
    expect(press(e, "Tab")).toBe(true); // tabNode inserts a tab, so the key is still handled, by it
    expect(JSON.stringify(e.getJSON())).toContain('"type":"tab"');
  });
  it("in a list item inside a cell, Tab nests the item and the list keeps the key when it cannot nest further", () => {
    const li = (t: string): JSONContent => ({ type: "listItem", content: [para(t)] });
    const list: JSONContent = { type: "bulletList", content: [li("one"), li("two")] };
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [row({ type: "noteCell", attrs: { w: 300 }, content: [list] }, cell(300, "zz"))] }] });
    caretIn(e, "two", 1);
    expect(press(e, "Tab")).toBe(true);
    const firstItem = tableNode(e).child(0).child(0).child(0).child(0);
    expect(firstItem.childCount).toBe(2);
    expect(firstItem.child(1).type.name).toBe("bulletList");
    expect(selText(e)).toBe(""); // still in the list, not moved
    expect(press(e, "Tab")).toBe(true); // cannot nest further: the list owns the key (as outside a table), no cell move
    expect(e.state.selection.$from.parent.textContent).toBe("two");
  });
});

describe("list keys inside a cell", () => {
  const li = (t: string): JSONContent => ({ type: "listItem", content: [para(t)] });
  const listCell = (): JSONContent => ({ type: "doc", content: [{ type: "noteTable", content: [row(cell(300, "pp"), { type: "noteCell", attrs: { w: 300 }, content: [{ type: "bulletList", content: [li("one"), li("two")] }] }, cell(300, "zz"))] }] });
  const inCell = (e: Editor): PMNodeLike => e.state.selection.$from.node(e.state.selection.$from.depth - 1);
  type PMNodeLike = { type: { name: string } };
  it("Shift-Tab on a top-level item lifts it out of the list and stays in the cell", () => {
    const e = make(listCell());
    caretIn(e, "two", 1);
    expect(press(e, "Tab", true)).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("two");
    expect(inCell(e).type.name).toBe("noteCell");
  });
  it("Tab right after that lift puts the line back in the list instead of moving cell", () => {
    const e = make(listCell());
    caretIn(e, "two", 1);
    press(e, "Tab", true);
    expect(press(e, "Tab")).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("two");
    expect(inCell(e).type.name).toBe("listItem");
  });
  it("Tab and Shift-Tab on a plain paragraph in a cell still move cell", () => {
    const e = make(listCell());
    caretIn(e, "pp", 1);
    press(e, "Tab");
    expect(selText(e)).toBe("onetwo");
    caretIn(e, "zz", 1);
    press(e, "Tab", true);
    expect(selText(e)).toBe("onetwo");
  });
});

describe("arrow keys across cells", () => {
  it("ArrowRight at the end of a cell moves to the start of the next; ArrowLeft at the start to the end of the previous", () => {
    const e = make(grid());
    caretIn(e, "aa", 1);
    expect(press(e, "ArrowRight")).toBe(false); // mid-cell: default behaviour
    caretIn(e, "aa", 2);
    expect(press(e, "ArrowRight")).toBe(true);
    expect(e.state.selection.empty).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("bb");
    expect(e.state.selection.$from.parentOffset).toBe(0);
    caretIn(e, "bb", 0);
    expect(press(e, "ArrowLeft")).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("aa");
    expect(e.state.selection.$from.parentOffset).toBe(2);
  });
  it("ArrowLeft in the first cell and ArrowRight in the last do not jump to another cell", () => {
    const e = make(grid());
    caretIn(e, "aa", 0);
    const before = e.state.selection.from;
    expect(tableKeys(e).ArrowLeft()).toBe(false); // the table's own handler declines
    expect(e.state.selection.from).toBe(before);
    caretIn(e, "dd", 2);
    expect(tableKeys(e).ArrowRight()).toBe(false);
    expect(e.state.selection.$from.parent.textContent).toBe("dd");
  });
  // Rows with different breaks: row 0 is 200|400, row 1 is 400|200.
  const uneven = (): JSONContent => ({ type: "doc", content: [{ type: "noteTable", content: [row(cell(200, "aa"), cell(400, "bb")), row(cell(400, "cc"), cell(200, "dd"))] }] });
  const geometry = (x: number, firstLine = true, lastLine = true): CaretGeometry => () => ({ x, firstLine, lastLine });
  it("ArrowDown lands on the cell containing the caret's x", () => {
    const e = make(uneven());
    caretGeometry.current = geometry(100); // inside aa (0-200); below that x is cc (0-400)
    caretIn(e, "aa", 1);
    expect(press(e, "ArrowDown")).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("cc");
    caretGeometry.current = geometry(450); // inside bb (200-600); below that x is dd (400-600)
    caretIn(e, "bb", 1);
    expect(press(e, "ArrowDown")).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("dd");
  });
  it("ArrowDown from a cell that is not on its last line, and from the bottom row, is left to the default", () => {
    const e = make(uneven());
    caretGeometry.current = geometry(100, true, false);
    caretIn(e, "aa", 1);
    expect(press(e, "ArrowDown")).toBe(false);
    caretGeometry.current = geometry(100);
    caretIn(e, "cc", 1);
    expect(press(e, "ArrowDown")).toBe(false);
  });
  it("ArrowUp lands on the cell containing the caret's x, only from the first line", () => {
    const e = make(uneven());
    caretGeometry.current = geometry(450);
    caretIn(e, "dd", 1);
    expect(press(e, "ArrowUp")).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("bb");
    caretGeometry.current = geometry(100, false, true);
    caretIn(e, "cc", 1);
    expect(press(e, "ArrowUp")).toBe(false);
  });
});
