import { Editor, type JSONContent } from "@tiptap/core";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { SplitMenu } from "../../src/ui/ribbon/SplitMenu";
import { noteExtensions } from "../../src/editor/extensions";
import { tableRows } from "../../src/editor/noteTable";
import { toolbarState } from "../../src/editor/toolbarState";
import { validTable } from "../../src/core/tableGeometry";
import ribbonTsx from "../../src/ui/ribbon/NotesRibbon.tsx?raw";

beforeAll(() => { (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
let editor: Editor | null = null;
(document as unknown as { elementFromPoint: () => null }).elementFromPoint = () => null;
afterEach(() => { editor?.destroy(); editor = null; });
const W = 624;
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "noteCell", attrs: { w, ...attrs }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const make = (rows: JSONContent[]): Editor => {
  editor?.destroy();
  const host = document.createElement("div");
  document.body.append(host);
  return (editor = new Editor({ element: host, extensions: noteExtensions(), content: { type: "doc", content: [{ type: "noteTable", content: rows }, para("tail")] } }));
};
const cellOf = (e: Editor, text: string): number => {
  let at = -1;
  e.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === "noteCell" && n.textContent === text) at = pos; });
  return at;
};
const nodeOf = (e: Editor, text: string) => e.state.doc.nodeAt(cellOf(e, text))!;
const caretIn = (e: Editor, text: string): void => { e.commands.setTextSelection(cellOf(e, text) + 2); };
const table = (e: Editor) => e.state.doc.child(0);
const shape = (e: Editor): string[][] => table(e).children.map((r) => r.children.map((c) => `${c.textContent}:${c.attrs.w}${c.attrs.rowspan > 1 ? `/${c.attrs.rowspan}` : ""}`));
const valid = (e: Editor): void => { expect(validTable(tableRows(table(e)), W)).toBe(true); };
/** The text of the cell the caret is in. */
const caretCell = (e: Editor): string => {
  const { $from } = e.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "noteCell") return $from.node(d).textContent;
  return "<none>";
};
/** The position of cell (row, index) in the current table. */
const posOf = (e: Editor, r: number, i: number): number => {
  let pos = 1;
  for (let k = 0; k < r; k++) pos += table(e).child(k).nodeSize;
  pos += 1;
  for (let k = 0; k < i; k++) pos += table(e).child(r).child(k).nodeSize;
  return pos;
};
const grid = (): JSONContent[] => [row(cell(312, "aa"), cell(312, "bb")), row(cell(312, "cc"), cell(312, "dd"))];
/** A label spanning two bit rows: [LL (rs 2) | b1], [b2]. */
const labelled = (): JSONContent[] => [row(cell(200, "LL", { rowspan: 2 }), cell(424, "b1")), row(cell(424, "b2"))];

describe("structure commands", () => {
  it("insertCellRight halves the cell, inherits its attrs, empties the new cell and puts the caret in it", () => {
    const e = make([row(cell(300, "aa", { align: "center", fill: "#fecaca", borders: { t: false, r: true, b: true, l: true } }), cell(324, "bb")), row(cell(624, "cc"))]);
    caretIn(e, "aa");
    expect(e.commands.insertCellRight()).toBe(true);
    expect(shape(e)).toEqual([["aa:150", ":150", "bb:324"], ["cc:624"]]);
    const fresh = table(e).child(0).child(1);
    expect(fresh.attrs).toMatchObject({ align: "center", fill: "#fecaca", borders: { t: false, r: true, b: true, l: true } });
    expect(fresh.textContent).toBe("");
    expect(e.state.selection.from).toBe(posOf(e, 0, 1) + 2);
    valid(e);
  });

  it("insertCellLeft puts the new cell first and the caret in it", () => {
    const e = make(grid());
    caretIn(e, "bb");
    expect(e.commands.insertCellLeft()).toBe(true);
    expect(shape(e)[0]).toEqual(["aa:312", ":156", "bb:156"]);
    expect(e.state.selection.from).toBe(posOf(e, 0, 1) + 2);
    valid(e);
  });

  it("insertCell refuses a cell too narrow to halve", () => {
    const e = make([row(cell(40, "aa"), cell(584, "bb"))]);
    caretIn(e, "aa");
    expect(e.commands.insertCellRight()).toBe(false);
  });

  it("deleteCell gives the width to the neighbour and refuses the last cell of a row", () => {
    const e = make(grid());
    caretIn(e, "aa");
    expect(e.commands.deleteCell()).toBe(true);
    expect(shape(e)).toEqual([["bb:624"], ["cc:312", "dd:312"]]);
    expect(caretCell(e)).toBe("bb");
    caretIn(e, "bb");
    expect(e.commands.deleteCell()).toBe(false);
    valid(e);
  });

  it("deleteCell on a spanning cell removes it from every covered row", () => {
    const e = make(labelled());
    caretIn(e, "LL");
    expect(e.commands.deleteCell()).toBe(true);
    expect(shape(e)).toEqual([["b1:624"], ["b2:624"]]);
    valid(e);
  });

  it("splitCellEven(3) makes three cells, the content stays in the first and attrs are inherited", () => {
    const e = make([row(cell(301, "aa", { valign: "middle" }), cell(323, "bb")), row(cell(624, "cc"))]);
    caretIn(e, "aa");
    expect(e.commands.splitCellEven(3)).toBe(true);
    expect(shape(e)[0]).toEqual(["aa:100", ":100", ":101", "bb:323"]);
    expect(table(e).child(0).child(2).attrs.valign).toBe("middle");
    expect(caretCell(e)).toBe("aa");
    expect(e.commands.splitCellEven(1)).toBe(false);
    valid(e);
  });

  it("splitCellEven(4) widths sum to the original width", () => {
    const e = make(grid());
    caretIn(e, "aa");
    e.commands.splitCellEven(4);
    expect(tableRows(table(e))[0].slice(0, 4).reduce((s, c) => s + c.w, 0)).toBe(312);
  });

  it("mergeDown appends the lower cell's content after the upper's", () => {
    const e = make(grid());
    caretIn(e, "aa");
    expect(e.commands.mergeDown()).toBe(true);
    expect(shape(e)).toEqual([["aacc:312/2", "bb:312"], ["dd:312"]]);
    expect(nodeOf(e, "aacc").childCount).toBe(2);
    expect(caretCell(e)).toBe("aacc");
    valid(e);
  });

  it("mergeDown adds no blank line when the lower cell is empty", () => {
    const e = make([row(cell(312, "aa"), cell(312, "bb")), row(cell(312, ""), cell(312, "dd"))]);
    caretIn(e, "aa");
    expect(e.commands.mergeDown()).toBe(true);
    expect(nodeOf(e, "aa").childCount).toBe(1);
  });
  it("mergeDown refuses when the x-ranges differ", () => {
    const e = make([row(cell(312, "aa"), cell(312, "bb")), row(cell(200, "cc"), cell(424, "dd"))]);
    caretIn(e, "aa");
    expect(e.commands.mergeDown()).toBe(false);
  });

  it("splitSpan leaves content in the top row and makes empty cells in the lower rows", () => {
    const e = make(labelled());
    caretIn(e, "LL");
    expect(e.commands.splitSpan()).toBe(true);
    expect(shape(e)).toEqual([["LL:200", "b1:424"], [":200", "b2:424"]]);
    expect(caretCell(e)).toBe("LL");
    expect(e.commands.splitSpan()).toBe(false);
    valid(e);
  });

  it("mergeDown after splitSpan round-trips the shape", () => {
    const e = make(labelled());
    caretIn(e, "LL");
    e.commands.splitSpan();
    caretIn(e, "LL");
    e.commands.mergeDown();
    expect(table(e).child(0).child(0).attrs.rowspan).toBe(2);
    valid(e);
  });

  it("insertRowBelow / insertRowAbove add an empty row of the same boundaries with the caret in its first cell", () => {
    const e = make([row(cell(200, "aa", { align: "right" }), cell(424, "bb")), row(cell(624, "cc"))]);
    caretIn(e, "aa");
    expect(e.commands.insertRowBelow()).toBe(true);
    expect(shape(e)).toEqual([["aa:200", "bb:424"], [":200", ":424"], ["cc:624"]]);
    expect(table(e).child(1).child(0).attrs.align).toBe("right");
    expect(e.state.selection.from).toBe(posOf(e, 1, 0) + 2);
    caretIn(e, "cc");
    expect(e.commands.insertRowAbove()).toBe(true);
    expect(shape(e)[2]).toEqual([":624"]);
    expect(e.state.selection.from).toBe(posOf(e, 2, 0) + 2);
    valid(e);
  });

  it("insertRow inside a span grows it", () => {
    const e = make(labelled());
    caretIn(e, "b1");
    expect(e.commands.insertRowBelow()).toBe(true);
    expect(shape(e)).toEqual([["LL:200/3", "b1:424"], [":424"], ["b2:424"]]);
    valid(e);
  });

  it("insertRowBelow on a spanning cell inserts after the last row it covers", () => {
    const e = make(labelled());
    caretIn(e, "LL");
    expect(e.commands.insertRowBelow()).toBe(true);
    expect(shape(e)).toEqual([["LL:200/2", "b1:424"], ["b2:424"], [":200", ":424"]]);
    valid(e);
  });

  it("deleteRow under a spanning cell shortens the span", () => {
    const e = make(labelled());
    caretIn(e, "b2");
    expect(e.commands.deleteRow()).toBe(true);
    expect(shape(e)).toEqual([["LL:200", "b1:424"]]);
    expect(caretCell(e)).not.toBe("<none>");
    valid(e);
  });

  it("deleting the owner row of a span hands the cell, with its content, to the next row", () => {
    const e = make(labelled());
    caretIn(e, "b1");
    expect(e.commands.deleteRow()).toBe(true);
    expect(shape(e)).toEqual([["LL:200", "b2:424"]]);
    valid(e);
  });

  it("deleteRow refuses the last row", () => {
    const e = make([row(cell(624, "aa"))]);
    caretIn(e, "aa");
    expect(e.commands.deleteRow()).toBe(false);
    expect(e.commands.deleteCell()).toBe(false);
  });

  it("deleteTable leaves a paragraph and a valid doc", () => {
    const e = make(grid());
    caretIn(e, "dd");
    expect(e.commands.deleteNoteTable()).toBe(true);
    expect(e.state.doc.childCount).toBe(1);
    expect(e.state.doc.child(0).type.name).toBe("paragraph");
    expect(e.state.doc.child(0).textContent).toBe("tail");
    expect(() => e.state.doc.check()).not.toThrow();
  });

  it("works from a cell range: the head cell is the target", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    expect(e.commands.insertCellRight()).toBe(true);
    expect(shape(e)[0]).toEqual(["aa:312", "bb:156", ":156"]);
    valid(e);
  });

  it("refuses outside a table", () => {
    const e = make(grid());
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(e.commands.insertRowAbove()).toBe(false);
    expect(e.commands.mergeDown()).toBe(false);
    expect(e.commands.splitCellEven(2)).toBe(false);
    expect(toolbarState(e).cellOps).toBeNull();
  });

  it("each command is exactly one transaction and one undo step, and leaves a valid table", () => {
    const cases: [string, JSONContent[], string, (e: Editor) => boolean][] = [
      ["insertRowAbove", grid(), "aa", (e) => e.commands.insertRowAbove()],
      ["insertRowBelow", grid(), "aa", (e) => e.commands.insertRowBelow()],
      ["deleteRow", grid(), "aa", (e) => e.commands.deleteRow()],
      ["insertCellLeft", grid(), "aa", (e) => e.commands.insertCellLeft()],
      ["insertCellRight", grid(), "aa", (e) => e.commands.insertCellRight()],
      ["deleteCell", grid(), "aa", (e) => e.commands.deleteCell()],
      ["splitCellEven", grid(), "aa", (e) => e.commands.splitCellEven(3)],
      ["mergeDown", grid(), "aa", (e) => e.commands.mergeDown()],
      ["splitSpan", labelled(), "LL", (e) => e.commands.splitSpan()],
    ];
    for (const [name, rows, at, run] of cases) {
      const e = make(rows);
      caretIn(e, at);
      const was = e.state.doc;
      let count = 0;
      e.on("transaction", ({ transaction }) => { if (transaction.docChanged) count++; });
      expect(run(e), name).toBe(true);
      expect(count, name).toBe(1);
      expect(e.state.doc.eq(was), name).toBe(false);
      valid(e);
      e.commands.undo();
      expect(e.state.doc.eq(was), name).toBe(true);
    }
  });
});

describe("toolbarState.cellOps", () => {
  it("says which structure commands apply", () => {
    const e = make(grid());
    caretIn(e, "aa");
    expect(toolbarState(e).cellOps).toEqual({ canMergeDown: true, canSplitSpan: false, canDeleteRow: true, canDeleteCell: true });
    caretIn(e, "cc");
    expect(toolbarState(e).cellOps).toMatchObject({ canMergeDown: false });
    const l = make(labelled());
    caretIn(l, "LL");
    expect(toolbarState(l).cellOps).toMatchObject({ canSplitSpan: true, canMergeDown: false });
  });
});

describe("structure ribbon controls", () => {
  it("has labelled buttons for the row and cell commands", () => {
    for (const label of ["Insert row above", "Insert row below", "Delete row", "Insert cell left", "Insert cell right", "Delete cell", "Merge down", "Split merged"]) expect(ribbonTsx).toContain(label);
    for (const cmd of ["insertRowAbove", "insertRowBelow", "deleteRow", "insertCellLeft", "insertCellRight", "deleteCell", "splitCellEven", "mergeDown", "splitSpan"]) expect(ribbonTsx).toContain(cmd);
  });
});

describe("Split into N menu", () => {
  const mountMenu = (e: Editor, disabled = false) => {
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    act(() => root.render(h(SplitMenu, { disabled, onPick: (n: number) => { e.chain().focus().splitCellEven(n).run(); } })));
    const trigger = el.querySelector("button")!;
    return { el, trigger, items: () => Array.from(el.querySelectorAll<HTMLElement>("[role=menuitem]")), done: () => { act(() => root.unmount()); el.remove(); } };
  };

  it("opening the menu changes nothing; choosing N is one transaction; Escape closes without a change", () => {
    const e = make(grid());
    caretIn(e, "aa");
    const m = mountMenu(e);
    const was = e.state.doc;
    let count = 0;
    e.on("transaction", ({ transaction }) => { if (transaction.docChanged) count++; });
    expect(m.trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(m.trigger.getAttribute("aria-expanded")).toBe("false");
    act(() => m.trigger.click());
    expect(m.trigger.getAttribute("aria-expanded")).toBe("true");
    expect(m.items().map((i) => i.textContent)).toEqual([2, 3, 4, 5, 6, 7, 8].map((n) => `Split into ${n}`));
    expect(e.state.doc.eq(was)).toBe(true);
    expect(count).toBe(0);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(m.items()).toHaveLength(0);
    expect(document.activeElement).toBe(m.trigger);
    expect(e.state.doc.eq(was)).toBe(true);
    act(() => m.trigger.click());
    act(() => m.items()[2].click());
    expect(count).toBe(1);
    expect(shape(e)[0]).toEqual(["aa:78", ":78", ":78", ":78", "bb:312"]);
    expect(m.items()).toHaveLength(0);
    valid(e);
    m.done();
  });

  it("menu items keep the editor's focus (mousedown is prevented)", () => {
    const e = make(grid());
    const m = mountMenu(e);
    act(() => m.trigger.click());
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    m.items()[0].dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    m.done();
  });

  it("Escape with the menu open closes it and reaches neither the window handler nor the editor's cell range; with it closed Escape passes through", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    const m = mountMenu(e);
    let reached = 0;
    const onWindow = (ev: KeyboardEvent) => { if (ev.key === "Escape") reached++; };
    window.addEventListener("keydown", onWindow);
    const esc = () => e.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    // closed: nothing is swallowed
    act(() => { esc(); });
    expect(reached).toBe(1);
    expect(e.state.selection.constructor.name).not.toBe("CellRangeSelection");
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    reached = 0;
    act(() => m.trigger.click());
    expect(m.items().length).toBeGreaterThan(0);
    act(() => { esc(); });
    expect(m.items()).toHaveLength(0);
    expect(reached).toBe(0);
    expect(e.state.selection.constructor.name).toBe("CellRangeSelection");
    window.removeEventListener("keydown", onWindow);
    m.done();
  });

  it("the trigger is disabled when told so", () => {
    const e = make(grid());
    const m = mountMenu(e, true);
    expect(m.trigger.disabled).toBe(true);
    m.done();
  });
});
