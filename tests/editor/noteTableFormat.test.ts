import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import ribbonTsx from "../../src/ui/ribbon/NotesRibbon.tsx?raw";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
(document as unknown as { elementFromPoint: () => null }).elementFromPoint = () => null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "noteCell", attrs: { w, ...attrs }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const make = (content: JSONContent): Editor => {
  const host = document.createElement("div");
  document.body.append(host);
  return (editor = new Editor({ element: host, extensions: noteExtensions(), content }));
};
const grid = (a: Record<string, unknown> = {}, b: Record<string, unknown> = {}): JSONContent => ({
  type: "doc",
  content: [{ type: "noteTable", content: [row(cell(312, "aa", a), cell(312, "bb", b)), row(cell(312, "cc"), cell(312, "dd"))] }, para("tail")],
});
const cellOf = (e: Editor, text: string): number => {
  let at = -1;
  e.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === "noteCell" && n.textContent === text) at = pos; });
  return at;
};
const attrsOf = (e: Editor, text: string) => e.state.doc.nodeAt(cellOf(e, text))!.attrs;
const selectAll4 = (e: Editor): void => { e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "dd")); };
const hlOf = (e: Editor, text: string): (string | null)[] => {
  const out: (string | null)[] = [];
  const pos = cellOf(e, text);
  e.state.doc.nodeAt(pos)!.descendants((n) => { if (n.isText) out.push((n.marks.find((m) => m.type.name === "highlight")?.attrs.color as string | undefined) ?? null); });
  return out;
};
const domCell = (e: Editor, text: string): HTMLElement => {
  const el = Array.from(e.view.dom.querySelectorAll<HTMLElement>(".nt-cell")).find((c) => c.textContent === text)!;
  return el;
};

describe("cell formatting", () => {
  it("setCellAlign applies to every cell in a range", () => {
    const e = make(grid());
    selectAll4(e);
    expect(e.commands.setCellAlign("center")).toBe(true);
    for (const t of ["aa", "bb", "cc", "dd"]) expect(attrsOf(e, t).align).toBe("center");
  });

  it("applies to the caret's cell only when the selection is plain text", () => {
    const e = make(grid());
    e.commands.setTextSelection(cellOf(e, "bb") + 2);
    e.commands.setCellValign("bottom");
    e.commands.setCellFill("#fecaca");
    expect(attrsOf(e, "bb")).toMatchObject({ valign: "bottom", fill: "#fecaca" });
    expect(attrsOf(e, "aa")).toMatchObject({ valign: "top", fill: null });
    e.commands.setCellFill(null);
    expect(attrsOf(e, "bb").fill).toBeNull();
  });

  it("refuses outside a table", () => {
    const e = make(grid());
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(e.commands.setCellAlign("right")).toBe(false);
  });

  it("setCellBorders with all false hides every side", () => {
    const e = make(grid());
    selectAll4(e);
    e.commands.setCellBorders({ t: false, r: false, b: false, l: false });
    for (const t of ["aa", "bb", "cc", "dd"]) expect(attrsOf(e, t).borders).toEqual({ t: false, r: false, b: false, l: false });
    for (const t of ["aa", "bb", "cc", "dd"]) expect(domCell(e, t).getAttribute("data-hide")).toBe("trbl");
  });

  it("setCellBorders changes only the sides given", () => {
    const e = make(grid());
    e.commands.setTextSelection(cellOf(e, "aa") + 2);
    e.commands.setCellBorders({ t: false });
    expect(attrsOf(e, "aa").borders).toEqual({ t: false, r: true, b: true, l: true });
  });

  it("a shared edge is drawn when either cell has that side on", () => {
    const e = make(grid({ borders: { t: true, r: false, b: false, l: true } }, { borders: { t: true, r: true, b: false, l: true } }));
    // aa.r is off but bb.l is on: aa's right edge is still drawn; aa.b is off and cc.t is on: drawn too.
    expect(domCell(e, "aa").getAttribute("data-hide")).toBeNull();
    // bb.b is off and dd.t is on: drawn.
    expect(domCell(e, "bb").getAttribute("data-hide")).toBeNull();
    e.commands.setCellSelection(cellOf(e, "bb"), cellOf(e, "bb"));
    e.commands.setCellBorders({ l: false });
    // now neither aa.r nor bb.l: the edge is hidden on both sides.
    expect(domCell(e, "aa").getAttribute("data-hide")).toBe("r");
    expect(domCell(e, "bb").getAttribute("data-hide")).toBe("l");
  });

  it("highlightCells marks text in each selected cell and nothing between", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "bb"));
    const before = JSON.stringify(e.state.doc.toJSON().content[0].content[0].content.map((c: JSONContent) => c.attrs));
    expect(e.commands.highlightCells("#f5c542")).toBe(true);
    expect(hlOf(e, "aa")).toEqual(["#f5c542"]);
    expect(hlOf(e, "bb")).toEqual(["#f5c542"]);
    expect(hlOf(e, "cc")).toEqual([null]);
    expect(JSON.stringify(e.state.doc.toJSON().content[0].content[0].content.map((c: JSONContent) => c.attrs))).toBe(before);
    expect(e.state.doc.child(1).textContent).toBe("tail");
    expect(e.state.doc.child(1).firstChild!.marks).toHaveLength(0);
  });

  it("highlightCells toggles off when every cell already has that colour, and replaces a different one", () => {
    const e = make(grid());
    selectAll4(e);
    e.commands.highlightCells("#5eead4");
    e.commands.highlightCells("#f5c542");
    expect(hlOf(e, "dd")).toEqual(["#f5c542"]);
    e.commands.highlightCells("#f5c542");
    for (const t of ["aa", "bb", "cc", "dd"]) expect(hlOf(e, t)).toEqual([null]);
  });

  it("highlightCells works on the caret's cell", () => {
    const e = make(grid());
    e.commands.setTextSelection(cellOf(e, "cc") + 2);
    e.commands.highlightCells("#bfdbfe");
    expect(hlOf(e, "cc")).toEqual(["#bfdbfe"]);
    expect(hlOf(e, "dd")).toEqual([null]);
  });

  it("each command is exactly one transaction, for a range and for a caret cell", () => {
    const e = make(grid());
    let count = 0;
    e.on("transaction", ({ transaction }) => { if (transaction.docChanged) count++; });
    const cmds = [() => e.commands.setCellAlign("right"), () => e.commands.setCellValign("middle"), () => e.commands.setCellFill("#fecaca"), () => e.commands.setCellBorders({ t: false }), () => e.commands.highlightCells("#f5c542")];
    const selections = [() => selectAll4(e), () => { e.commands.setTextSelection(cellOf(e, "bb") + 2); }];
    for (const sel of selections) {
      for (const run of cmds) {
        sel();
        const was = e.state.doc;
        count = 0;
        run();
        expect(count).toBe(1);
        expect(e.state.doc.eq(was)).toBe(false);
        e.commands.undo();
        expect(e.state.doc.eq(was)).toBe(true);
      }
    }
  });

  it("highlightCells over mixed cells applies the colour to all rather than toggling off", () => {
    const e = make(grid());
    e.commands.setCellSelection(cellOf(e, "aa"), cellOf(e, "aa"));
    e.commands.highlightCells("#f5c542");
    selectAll4(e);
    e.commands.highlightCells("#f5c542");
    for (const t of ["aa", "bb", "cc", "dd"]) expect(hlOf(e, t)).toEqual(["#f5c542"]);
  });

  it("an invalid table (widths not summing) still hides a cell's own off sides", () => {
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [row(cell(100, "aa", { borders: { t: false, r: true, b: true, l: true } }), cell(100, "bb"))] }, para("tail")] });
    expect(domCell(e, "aa").getAttribute("data-hide")).toBe("t");
    expect(domCell(e, "bb").getAttribute("data-hide")).toBeNull();
  });

  it("a rowspan cell's shared edge is drawn if either facing cell has the side on", () => {
    const off = { t: true, r: false, b: true, l: false };
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [
      row(cell(312, "ss", { rowspan: 2, borders: off }), cell(312, "tt", { borders: off })),
      row(cell(312, "uu", { borders: { ...off, l: true } })),
    ] }, para("tail")] });
    // ss.r is off, tt.l off, but uu.l on: the edge is drawn on the spanning cell.
    expect(domCell(e, "ss").getAttribute("data-hide")).toBe("l");
    e.commands.setCellSelection(cellOf(e, "uu"), cellOf(e, "uu"));
    e.commands.setCellBorders({ l: false });
    expect(domCell(e, "ss").getAttribute("data-hide")).toBe("rl");
  });
});

describe("toolbarState.cell", () => {
  it("is null outside a table", () => {
    const e = make(grid());
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(toolbarState(e).cell).toBeNull();
  });

  it("reports the caret cell's format", () => {
    const e = make(grid({ align: "center", fill: "#fecaca", borders: { t: false, r: true, b: true, l: true } }));
    e.commands.setTextSelection(cellOf(e, "aa") + 2);
    expect(toolbarState(e).cell).toEqual({ align: "center", valign: "top", fill: "#fecaca", fillMixed: false, borders: { t: false, r: true, b: true, l: true } });
  });

  it("reports null per property where a range disagrees", () => {
    const e = make(grid({ align: "center", fill: "#fecaca" }));
    selectAll4(e);
    expect(toolbarState(e).cell).toEqual({ align: null, valign: "top", fill: null, fillMixed: true, borders: { t: true, r: true, b: true, l: true } });
  });
});

describe("highlightCells with no colour", () => {
  it("clears the highlight in the selected cells", () => {
    const e = make(grid());
    selectAll4(e);
    e.commands.highlightCells("#f5c542");
    e.commands.highlightCells(null);
    for (const t of ["aa", "bb", "cc", "dd"]) expect(hlOf(e, t)).toEqual([null]);
  });
});

describe("table ribbon group", () => {
  it("lives in the Insert tab beside the Table button, not on Home", () => {
    const home = ribbonTsx.slice(ribbonTsx.indexOf('{tab === "home"'), ribbonTsx.indexOf('{tab === "insert"'));
    const insert = ribbonTsx.slice(ribbonTsx.indexOf('{tab === "insert"'), ribbonTsx.indexOf('{tab === "view"'));
    expect(home).not.toContain("inTable");
    expect(insert).toContain("state?.inTable");
    expect(insert.match(/Delete table/g)).toHaveLength(1);
    expect(ribbonTsx.match(/Delete table/g)).toHaveLength(1);
  });

  it("has labelled buttons for each cell format and keeps Delete table", () => {
    for (const label of ["Cell align left", "Cell centre", "Cell align right", "Cell align top", "Cell align middle", "Cell align bottom", "Cell fill", "Highlight cells", "All borders", "No borders", "Top border", "Right border", "Bottom border", "Left border"]) expect(ribbonTsx).toContain(`"${label}"`);
    expect(ribbonTsx).toContain("Delete table");
    expect(ribbonTsx).toContain("setCellBorders");
  });
});
