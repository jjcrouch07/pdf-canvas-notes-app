import { Editor, type JSONContent } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { caretGeometry } from "../../src/editor/noteTable/keys";
import { CellRangeSelection } from "../../src/editor/noteTable/selection";

let editor: Editor | null = null;
// jsdom has no elementFromPoint; ProseMirror's own mousedown handler asks for it.
(document as unknown as { elementFromPoint: () => null }).elementFromPoint = () => null;
afterEach(() => { editor?.destroy(); editor = null; caretGeometry.current = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text: string): JSONContent => ({ type: "noteCell", attrs: { w }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const make = (content: JSONContent): Editor => {
  const host = document.createElement("div");
  document.body.append(host);
  return (editor = new Editor({ element: host, extensions: noteExtensions(), content }));
};
const grid = (): JSONContent => ({
  type: "doc",
  content: [{ type: "noteTable", content: [row(cell(300, "aa"), cell(300, "bb")), row(cell(300, "cc"), cell(300, "dd"))] }, para("tail")],
});
const press = (e: Editor, key: string, shiftKey = false): boolean => !!e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key, shiftKey })));
/** Document position just before the cell whose text is `text`. */
const cellOf = (e: Editor, text: string): number => {
  let at = -1;
  e.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === "noteCell" && n.textContent === text) at = pos; });
  return at;
};
const caretEnd = (e: Editor, text: string): void => { e.commands.setTextSelection(cellOf(e, text) + 2 + text.length); };
const range = (e: Editor): CellRangeSelection => e.state.selection as CellRangeSelection;
const cellText = (e: Editor): string[] => { const out: string[] = []; e.state.doc.descendants((n) => { if (n.type.name === "noteCell") out.push(n.textContent); }); return out; };

describe("CellRangeSelection", () => {
  it("setCellSelection selects the cells between two cells", () => {
    const e = make(grid());
    expect(e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"))).toBe(true);
    expect(e.state.selection).toBeInstanceOf(CellRangeSelection);
    expect(range(e).ranges).toHaveLength(4);
    expect(e.state.doc.textBetween(range(e).ranges[0].$from.pos, range(e).ranges[0].$to.pos)).toBe("aa");
    expect(e.commands.setCellSelection(cellOf(e, "aa"), 1)).toBe(false);
  });

  it("anchor and head are the anchor and head cells' content starts, also for a reversed range", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    expect(e.state.selection.anchor).toBe(cellOf(e, "aa") + 1);
    expect(e.state.selection.head).toBe(cellOf(e, "dd") + 1);
    expect(e.state.selection.from).toBe(cellOf(e, "aa") + 1);
    e.commands.setCellSelection(cellOf(e, "dd"), cellOf(e, "aa"));
    expect(e.state.selection.anchor).toBe(cellOf(e, "dd") + 1);
    expect(e.state.selection.head).toBe(cellOf(e, "aa") + 1);
    expect(e.state.selection.from).toBe(cellOf(e, "aa") + 1);
    expect(e.state.selection.to).toBe(cellOf(e, "aa") + e.state.doc.nodeAt(cellOf(e, "aa"))!.nodeSize - 1); // from/to span the first range only, as in ProseMirror
  });

  it("paints a class on each selected cell", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    const painted = Array.from(e.view.dom.querySelectorAll(".nt-selected")).map((n) => n.textContent);
    expect(painted).toEqual(["aa", "bb"]);
  });

  it("dragging from one cell to another makes a CellRangeSelection", () => {
    const e = make(grid());
    const dom = (t: string): HTMLElement => e.view.nodeDOM(cellOf(e, t)) as HTMLElement;
    dom("aa").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    dom("aa").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(e.state.selection).not.toBeInstanceOf(CellRangeSelection);
    dom("dd").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(e.state.selection).toBeInstanceOf(CellRangeSelection);
    expect(range(e).$anchorCell.pos).toBe(cellOf(e, "aa"));
    expect(range(e).$headCell.pos).toBe(cellOf(e, "dd"));
    dom("dd").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    dom("bb").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(range(e).$headCell.pos).toBe(cellOf(e, "dd")); // the drag ended with the mouse button
  });

  it("round-trips through JSON", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    const json = JSON.parse(JSON.stringify(e.state.selection.toJSON()));
    const back = Selection.fromJSON(e.state.doc, json);
    expect(back).toBeInstanceOf(CellRangeSelection);
    expect(back.eq(e.state.selection)).toBe(true);
  });

  it("maps through edits above the table", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    e.view.dispatch(e.state.tr.insert(0, e.state.schema.nodes.paragraph.create(null, e.state.schema.text("top"))));
    expect(e.state.selection).toBeInstanceOf(CellRangeSelection);
    expect(range(e).$anchorCell.pos).toBe(cellOf(e, "aa"));
    expect(range(e).$headCell.pos).toBe(cellOf(e, "dd"));
  });

  it("falls back to a text selection when its cells are deleted", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    e.view.dispatch(e.state.tr.delete(0, e.state.doc.child(0).nodeSize));
    expect(e.state.selection).not.toBeInstanceOf(CellRangeSelection);
  });
});

describe("Shift+arrows", () => {
  it("Shift+ArrowRight extends by one cell", () => {
    const e = make(grid());
    caretEnd(e, "aa");
    expect(press(e, "ArrowRight", true)).toBe(true);
    expect(range(e).$anchorCell.pos).toBe(cellOf(e, "aa"));
    expect(range(e).$headCell.pos).toBe(cellOf(e, "bb"));
    expect(press(e, "ArrowRight", true)).toBe(true);
    expect(range(e).$headCell.pos).toBe(cellOf(e, "cc")); // reading order wraps to the next row
    expect(range(e).ranges).toHaveLength(2); // aa and cc: the same column, both rows
  });

  it("Shift+ArrowLeft shrinks back toward the anchor", () => {
    const e = make(grid());
    caretEnd(e, "bb");
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    expect(press(e, "ArrowLeft", true)).toBe(true);
    expect(range(e).$headCell.pos).toBe(cellOf(e, "aa"));
    expect(range(e).ranges).toHaveLength(1);
  });

  it("leaves Shift+Arrow to the browser while the caret is not at the cell edge", () => {
    const e = make(grid());
    e.commands.setTextSelection(cellOf(e, "aa") + 2);
    expect(press(e, "ArrowRight", true)).toBe(false);
    expect(e.state.selection).not.toBeInstanceOf(CellRangeSelection);
  });

  it("Shift+ArrowDown and Shift+ArrowUp use the caret x and the cell above or below", () => {
    const e = make(grid());
    caretGeometry.current = () => ({ x: 450, firstLine: true, lastLine: true });
    caretEnd(e, "bb");
    expect(press(e, "ArrowDown", true)).toBe(true);
    expect(range(e).$headCell.pos).toBe(cellOf(e, "dd"));
    expect(press(e, "ArrowUp", true)).toBe(true);
    expect(range(e).$headCell.pos).toBe(cellOf(e, "bb"));
    expect(press(e, "ArrowUp", true)).toBe(true); // top edge: stays
    expect(range(e).$headCell.pos).toBe(cellOf(e, "bb"));
  });

  it("does nothing outside a table", () => {
    const e = make(grid());
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(press(e, "ArrowRight", true)).toBe(false);
  });
});

describe("keys with a range", () => {
  it("Escape collapses to a text selection in the head cell", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    expect(press(e, "Escape")).toBe(true);
    expect(e.state.selection).toBeInstanceOf(TextSelection);
    expect(e.state.selection.empty).toBe(true);
    expect(e.state.selection.$from.parent.textContent).toBe("dd");
  });

  it("Escape outside a range is left alone", () => {
    const e = make(grid());
    caretEnd(e, "aa");
    expect(press(e, "Escape")).toBe(false);
  });

  it("Delete and Backspace clear every selected cell and keep one empty paragraph", () => {
    for (const key of ["Delete", "Backspace"]) {
      editor?.destroy();
      const e = make(grid());
      e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "cc"));
      expect(press(e, key)).toBe(true);
      expect(cellText(e)).toEqual(["", "bb", "", "dd"]);
      e.state.doc.descendants((n) => { if (n.type.name === "noteCell" && n.textContent === "") { expect(n.childCount).toBe(1); expect(n.child(0).type.name).toBe("paragraph"); } });
      expect(e.state.selection).toBeInstanceOf(CellRangeSelection);
      expect(range(e).ranges).toHaveLength(2);
    }
  });

  it("undo after a range delete restores the content and a valid selection", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd"));
    press(e, "Delete");
    expect(cellText(e)).toEqual(["", "", "", ""]);
    expect(e.commands.undo()).toBe(true);
    expect(cellText(e)).toEqual(["aa", "bb", "cc", "dd"]);
    expect(e.state.selection).toBeInstanceOf(CellRangeSelection);
    expect(range(e).$anchorCell.pos).toBe(cellOf(e, "aa"));
    expect(range(e).$headCell.pos).toBe(cellOf(e, "dd"));
    expect(range(e).ranges).toHaveLength(4);
    expect(e.commands.redo()).toBe(true);
    expect(cellText(e)).toEqual(["", "", "", ""]);
  });

  it("typing collapses to the head cell and types there", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    const handled = e.view.someProp("handleTextInput", (f) => f(e.view, e.state.selection.from, e.state.selection.to, "x", () => e.state.tr));
    expect(handled).toBe(true);
    expect(cellText(e)).toEqual(["aa", "bbx", "cc", "dd"]);
    expect(e.state.selection).toBeInstanceOf(TextSelection);
    expect(e.state.selection.empty).toBe(true);
  });

  it("Tab moves on from the head cell and collapses", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    expect(press(e, "Tab")).toBe(true);
    expect(e.state.selection).toBeInstanceOf(TextSelection);
    expect(e.state.doc.textBetween(e.state.selection.from, e.state.selection.to)).toBe("cc");
  });

  it("a plain arrow collapses to the head cell", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    expect(press(e, "ArrowLeft")).toBe(true);
    expect(e.state.selection).toBeInstanceOf(TextSelection);
    expect(e.state.selection.$from.parent.textContent).toBe("bb");
  });
});
