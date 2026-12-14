import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { blockRange, pullRange, scopeLabel, stopScope, tabBlocks, tabRuns } from "../../src/editor/tabRuns";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string, tabStops: number[] = []): JSONContent => ({ type: "paragraph", attrs: { tabStops }, content: [{ type: "text", text: t }] });
const make = (content: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content } }));
const stopsOf = (e: Editor): number[][] => tabBlocks(e.state.doc).map((b) => b.stops);
const table: JSONContent = { type: "noteTable", content: [{ type: "noteRow", content: [{ type: "noteCell", attrs: { w: 624 }, content: [para("cell", [96])] }] }] };

describe("tabBlocks and tabRuns", () => {
  it("lists paragraphs and headings in document order, including inside lists, and flags table cells", () => {
    const e = make([para("a"), { type: "bulletList", content: [{ type: "listItem", content: [para("b")] }] }, table]);
    const blocks = tabBlocks(e.state.doc);
    expect(blocks.map((b) => b.inTable)).toEqual([false, false, true]);
  });
  it("a run is consecutive lines sharing a stop; a line without it ends the run", () => {
    const e = make([para("1", [96]), para("2", [96, 240]), para("3"), para("4", [96])]);
    expect(tabRuns(tabBlocks(e.state.doc))).toEqual([{ stop: 96, kind: "left", a: 0, b: 1 }, { stop: 96, kind: "left", a: 3, b: 3 }, { stop: 240, kind: "left", a: 1, b: 1 }]);
  });
  it("a run ends where the kind changes", () => {
    const withKind = (t: string, kind?: "decimal"): JSONContent => ({ type: "paragraph", attrs: { tabStops: [96], ...(kind ? { tabKinds: { "96": kind } } : {}) }, content: [{ type: "text", text: t }] });
    const e = make([withKind("1"), withKind("2"), withKind("3", "decimal")]);
    expect(tabRuns(tabBlocks(e.state.doc))).toEqual([{ stop: 96, kind: "left", a: 0, b: 1 }, { stop: 96, kind: "decimal", a: 2, b: 2 }]);
  });
  it("lines in a table never form a run", () => {
    const e = make([para("a", [96]), table]);
    expect(tabRuns(tabBlocks(e.state.doc))).toEqual([{ stop: 96, kind: "left", a: 0, b: 0 }]);
  });
});

describe("blockRange and pullRange", () => {
  it("maps a selection to the lines it touches", () => {
    const e = make([para("one"), para("two"), para("three")]);
    const blocks = tabBlocks(e.state.doc);
    expect(blockRange(blocks, blocks[0].pos + 1, blocks[0].pos + 1)).toEqual([0, 0]);
    expect(blockRange(blocks, blocks[0].pos + 2, blocks[2].pos + 2)).toEqual([0, 2]);
    expect(blockRange(blocks, blocks[1].pos + 1, blocks[2].pos + 1)).toEqual([1, 2]);
  });
  it("a selection inside a table touches no line", () => {
    const e = make([para("a"), table]);
    const blocks = tabBlocks(e.state.doc);
    expect(blockRange(blocks, blocks[1].pos + 1, blocks[1].pos + 1)).toBeNull();
  });
  it("a drop inside the selection takes the whole selection, a drop elsewhere takes that line", () => {
    expect(pullRange(2, [1, 3])).toEqual([1, 3]);
    expect(pullRange(5, [1, 3])).toEqual([5, 5]);
    expect(pullRange(0, null)).toEqual([0, 0]);
  });
});

describe("block tab stop commands", () => {
  it("adds a stop to a range of lines, once each", () => {
    const e = make([para("1"), para("2"), para("3")]);
    e.commands.addTabStopToBlocks({ stop: 96, a: 0, b: 1 });
    e.commands.addTabStopToBlocks({ stop: 96, a: 1, b: 2 });
    expect(stopsOf(e)).toEqual([[96], [96], [96]]);
  });
  it("snaps to the grid and ignores a stop at the left edge", () => {
    const e = make([para("1")]);
    e.commands.addTabStopToBlocks({ stop: 100, a: 0, b: 0 });
    e.commands.addTabStopToBlocks({ stop: 0, a: 0, b: 0 });
    expect(stopsOf(e)).toEqual([[96]]);
  });
  it("removes a stop from a range only", () => {
    const e = make([para("1", [96]), para("2", [96]), para("3", [96])]);
    e.commands.removeTabStopFromBlocks({ stop: 96, a: 0, b: 1 });
    expect(stopsOf(e)).toEqual([[], [], [96]]);
  });
  it("moves a stop on a range and keeps other stops sorted", () => {
    const e = make([para("1", [96, 288]), para("2", [96])]);
    e.commands.moveTabStopInBlocks({ from: 96, to: 192, a: 0, b: 1 });
    expect(stopsOf(e)).toEqual([[192, 288], [192]]);
  });
  it("resizing a rail adds to the new lines and removes from the dropped ones", () => {
    const e = make([para("1", [96]), para("2", [96]), para("3"), para("4")]);
    e.commands.resizeTabStop({ stop: 96, oldA: 0, oldB: 1, a: 1, b: 3 });
    expect(stopsOf(e)).toEqual([[], [96], [96], [96]]);
  });
  it("leaves table cells alone", () => {
    const e = make([para("a"), table]);
    e.commands.addTabStopToBlocks({ stop: 192, a: 0, b: 1 });
    expect(stopsOf(e).slice(0, 2)).toEqual([[192], [96]]); // the editor adds a trailing empty paragraph after a table
  });
});

describe("toolbar stops for a selection", () => {
  it("shows only the stops every selected line has", () => {
    const e = make([para("1", [96, 192]), para("2", [96]), para("3", [192])]);
    const blocks = tabBlocks(e.state.doc);
    e.commands.setTextSelection({ from: blocks[0].pos + 1, to: blocks[1].pos + 2 });
    expect(toolbarState(e).tabStops).toEqual([96]);
    e.commands.setTextSelection({ from: blocks[0].pos + 1, to: blocks[2].pos + 2 });
    expect(toolbarState(e).tabStops).toEqual([]);
  });
});

describe("stopScope", () => {
  const withKind = (t: string, kind?: "right"): JSONContent => ({ type: "paragraph", attrs: { tabStops: [96], ...(kind ? { tabKinds: { "96": kind } } : {}) }, content: [{ type: "text", text: t }] });
  it("a caret scopes the whole column of the stop", () => {
    const b = tabBlocks(make([para("1", [96]), para("2", [96]), para("3", [96]), para("4")]).state.doc);
    expect(stopScope(b, b[1].pos + 1, b[1].pos + 1, 96)).toEqual({ stop: 96, mode: "column", a: 0, b: 2 });
  });
  it("a selection scopes only the selected lines", () => {
    const b = tabBlocks(make([para("1", [96]), para("2", [96]), para("3", [96]), para("4")]).state.doc);
    expect(stopScope(b, b[1].pos + 1, b[2].pos + 2, 96)).toEqual({ stop: 96, mode: "selection", a: 1, b: 2 });
  });
  it("is null when the caret line lacks the stop or sits in a table", () => {
    const b = tabBlocks(make([para("1", [96]), para("2"), table]).state.doc);
    expect(stopScope(b, b[1].pos + 1, b[1].pos + 1, 96)).toBeNull();
    expect(stopScope(b, b[2].pos + 1, b[2].pos + 1, 96)).toBeNull();
  });
  it("a column ends where the kind changes", () => {
    const b = tabBlocks(make([withKind("1"), withKind("2"), withKind("3", "right"), withKind("4", "right")]).state.doc);
    expect(stopScope(b, b[2].pos + 1, b[2].pos + 1, 96)).toEqual({ stop: 96, mode: "column", a: 2, b: 3 });
  });
  it("labels use 1-based lines and singular for one", () => {
    expect(scopeLabel({ stop: 96, mode: "column", a: 0, b: 2 })).toBe("Column · 3 lines");
    expect(scopeLabel({ stop: 96, mode: "column", a: 4, b: 4 })).toBe("Column · 1 line");
    expect(scopeLabel({ stop: 96, mode: "selection", a: 1, b: 2 })).toBe("Selection · lines 2–3");
    expect(scopeLabel({ stop: 96, mode: "selection", a: 1, b: 1 })).toBe("Selection · line 2");
  });
});
