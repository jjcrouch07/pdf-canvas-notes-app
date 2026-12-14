import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { MAX_INDENT } from "../../src/editor/indent";
import { tabBlocks } from "../../src/editor/tabRuns";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string, extra: Record<string, unknown> = {}): JSONContent => ({ type: "paragraph", attrs: extra, content: [{ type: "text", text: t }] });
const make = (content: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content }));
const stops = (e: Editor): number[] => toolbarState(e).tabStops;

describe("tab stops", () => {
  it("adds a stop once, however many times it is added", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.addTabStop(96); e.commands.addTabStop(96);
    expect(stops(e)).toEqual([96]);
  });
  it("keeps stops sorted", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.addTabStop(192); e.commands.addTabStop(96);
    expect(stops(e)).toEqual([96, 192]);
  });
  it("removes a stop, and removing one that is not there changes nothing", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.addTabStop(96); e.commands.addTabStop(192);
    e.commands.removeTabStop(96); e.commands.removeTabStop(500);
    expect(stops(e)).toEqual([192]);
  });
  it("ignores a stop that is off the grid's left edge or not a number", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.addTabStop(-5); e.commands.addTabStop(0); e.commands.addTabStop(Number.NaN);
    expect(stops(e)).toEqual([]);
  });
  it("round-trips through JSON", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.addTabStop(96);
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(again.getJSON()).toEqual(e.getJSON());
    again.destroy();
  });
  it("an older paragraph reads no stops, and the state follows the caret between paragraphs", () => {
    const e = make({ type: "doc", content: [para("first", { tabStops: [96] }), para("second")] });
    e.commands.setTextSelection(2);
    expect(stops(e)).toEqual([96]);
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(stops(e)).toEqual([]);
  });
});

describe("setIndent", () => {
  it("sets a level and clamps it", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.setIndent(3);
    expect(toolbarState(e).indent).toBe(3);
    e.commands.setIndent(99);
    expect(toolbarState(e).indent).toBe(MAX_INDENT);
    e.commands.setIndent(-4);
    expect(toolbarState(e).indent).toBe(0);
  });
});

describe("tab stop kinds", () => {
  const kinds = (e: Editor) => toolbarState(e).tabKinds;
  const onLine = (e: Editor) => { e.commands.setTextSelection(2); };

  it("sets a kind on a stop the line has, and left clears it", () => {
    const e = make({ type: "doc", content: [para("hello", { tabStops: [96] })] });
    onLine(e);
    e.commands.setTabStopKind({ stop: 96, kind: "decimal" });
    expect(kinds(e)).toEqual({ "96": "decimal" });
    e.commands.setTabStopKind({ stop: 96, kind: "left" });
    expect(kinds(e)).toEqual({});
  });
  it("ignores a kind for a stop the line does not have", () => {
    const e = make({ type: "doc", content: [para("hello", { tabStops: [96] })] });
    onLine(e);
    e.commands.setTabStopKind({ stop: 144, kind: "right" });
    expect(kinds(e)).toEqual({});
  });
  it("round-trips kinds through JSON and HTML, and writes the attribute only when a kind exists", () => {
    const e = make({ type: "doc", content: [para("hello", { tabStops: [96], tabKinds: { "96": "decimal" } })] });
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(again.getJSON()).toEqual(e.getJSON());
    again.destroy();
    expect(e.getHTML()).toContain("data-tab-kinds");
    const plain = make({ type: "doc", content: [para("hello", { tabStops: [96] })] });
    expect(plain.getHTML()).not.toContain("data-tab-kinds");
  });
  it("loads damaged kinds in HTML as left", () => {
    const e = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: `<p data-tab-stops="[96]" data-tab-kinds="garbage">hi</p>` });
    editor = e;
    onLine(e);
    expect(stops(e)).toEqual([96]);
    expect(kinds(e)).toEqual({});
  });
  it("an older paragraph with stops and no kinds loads with every stop left", () => {
    const e = make({ type: "doc", content: [para("hello", { tabStops: [96, 144] })] });
    onLine(e);
    expect(kinds(e)).toEqual({});
  });
  it("moving a stop carries its kind, and removing a stop drops it", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96], tabKinds: { "96": "decimal" } }), para("2", { tabStops: [96], tabKinds: { "96": "decimal" } })] });
    e.commands.moveTabStopInBlocks({ from: 96, to: 144, a: 0, b: 1 });
    onLine(e);
    expect(stops(e)).toEqual([144]);
    expect(kinds(e)).toEqual({ "144": "decimal" });
    e.commands.removeTabStop(144);
    expect(stops(e)).toEqual([]);
    expect(kinds(e)).toEqual({});
  });
  it("removing a stop from a range of lines drops its kind there", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96], tabKinds: { "96": "right" } })] });
    e.commands.removeTabStopFromBlocks({ stop: 96, a: 0, b: 0 });
    onLine(e);
    expect(kinds(e)).toEqual({});
  });
  it("adds a stop with a kind", () => {
    const e = make({ type: "doc", content: [para("hello"), para("again")] });
    onLine(e);
    e.commands.addTabStop(96, "right");
    expect(stops(e)).toEqual([96]);
    expect(kinds(e)).toEqual({ "96": "right" });
    e.commands.addTabStopToBlocks({ stop: 144, a: 1, b: 1, kind: "decimal" });
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(kinds(e)).toEqual({ "144": "decimal" });
  });
  it("a resize gives the new kind to lines that gain the stop", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96], tabKinds: { "96": "decimal" } }), para("2")] });
    e.commands.resizeTabStop({ stop: 96, oldA: 0, oldB: 0, a: 0, b: 1, kind: "decimal" });
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(stops(e)).toEqual([96]);
    expect(kinds(e)).toEqual({ "96": "decimal" });
  });
  it("cycling over lines with different kinds sets them all to the same kind", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96] }), para("2", { tabStops: [96], tabKinds: { "96": "decimal" } })] });
    e.commands.selectAll();
    e.commands.setTabStopKind({ stop: 96, kind: "right" });
    expect(tabBlocks(e.state.doc).map((b) => b.kinds)).toEqual([{ "96": "right" }, { "96": "right" }]);
  });
  it("pulling a rail back over a neighbour on the same stop leaves the neighbour's stops alone", () => {
    const left = { tabStops: [96] };
    const dec = { tabStops: [96], tabKinds: { "96": "decimal" } };
    const e = make({ type: "doc", content: [para("0", left), para("1", left), para("2", dec), para("3", dec)] });
    e.commands.resizeTabStop({ stop: 96, oldA: 2, oldB: 3, a: 1, b: 3, kind: "decimal" });
    e.commands.resizeTabStop({ stop: 96, oldA: 1, oldB: 3, a: 2, b: 3, kind: "decimal" });
    expect(tabBlocks(e.state.doc).map((b) => [b.stops, b.kinds])).toEqual([[[96], {}], [[96], {}], [[96], { "96": "decimal" }], [[96], { "96": "decimal" }]]);
  });
  it("shrinking a rail still removes its own stops", () => {
    const dec = { tabStops: [96], tabKinds: { "96": "decimal" } };
    const e = make({ type: "doc", content: [para("1", dec), para("2", dec), para("3", dec)] });
    e.commands.resizeTabStop({ stop: 96, oldA: 0, oldB: 2, a: 0, b: 1, kind: "decimal" });
    expect(tabBlocks(e.state.doc).map((b) => b.stops)).toEqual([[96], [96], []]);
  });

  describe("addTabStopExact", () => {
    it("adds the stop at the exact px, with no grid snap", () => {
      const e = make({ type: "doc", content: [para("hello")] });
      e.commands.setTextSelection(2);
      e.commands.addTabStopExact(131, 624);
      expect(stops(e)).toEqual([131]);
    });
    it("applies to every selected line", () => {
      const e = make({ type: "doc", content: [para("one"), para("two")] });
      e.commands.setTextSelection({ from: 2, to: 8 });
      e.commands.addTabStopExact(131, 624);
      expect(tabBlocks(e.state.doc).map((b) => b.stops)).toEqual([[131], [131]]);
    });
    it("twice at one px keeps one stop and its kind", () => {
      const e = make({ type: "doc", content: [para("hello")] });
      e.commands.setTextSelection(2);
      e.commands.addTabStopExact(131, 624, "center");
      e.commands.addTabStopExact(131, 624);
      expect(stops(e)).toEqual([131]);
      expect(tabBlocks(e.state.doc)[0].kinds).toEqual({ "131": "center" });
    });
    it("does nothing out of range", () => {
      const e = make({ type: "doc", content: [para("hello")] });
      e.commands.setTextSelection(2);
      expect(e.commands.addTabStopExact(700, 624)).toBe(false);
      expect(stops(e)).toEqual([]);
    });
    it("skips paragraphs inside table cells when the selection runs into a table", () => {
      const cell: JSONContent = { type: "noteCell", attrs: { w: 624 }, content: [para("cell")] };
      const e = make({ type: "doc", content: [para("above"), { type: "noteTable", content: [{ type: "noteRow", content: [cell] }] }] });
      e.commands.setTextSelection({ from: 2, to: e.state.doc.content.size - 3 });
      e.commands.addTabStopExact(131, 624);
      expect(tabBlocks(e.state.doc).slice(0, 2).map((b) => [b.inTable, b.stops])).toEqual([[false, [131]], [true, []]]);
    });
    it("keeps stops sorted", () => {
      const e = make({ type: "doc", content: [para("hello", { tabStops: [36] })] });
      e.commands.setTextSelection(2);
      e.commands.addTabStopExact(131, 624);
      expect(stops(e)).toEqual([36, 131]);
    });
  });
});

describe("range commands", () => {
  const four = (): Editor => make({ type: "doc", content: [para("1", { tabStops: [96] }), para("2", { tabStops: [96] }), para("3", { tabStops: [96] }), para("4", { tabStops: [96] })] });
  const kinds = (e: Editor) => tabBlocks(e.state.doc).map((b) => b.kinds["96"] ?? "left");
  it("setTabStopKindInBlocks changes only lines a..b, in one undo step", () => {
    const e = four();
    e.commands.setTabStopKindInBlocks({ stop: 96, kind: "right", a: 1, b: 2 });
    expect(kinds(e)).toEqual(["left", "right", "right", "left"]);
    e.commands.undo();
    expect(kinds(e)).toEqual(["left", "left", "left", "left"]);
  });
  it("moveTabStopExact moves to an exact px on lines a..b and keeps the kind", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96], tabKinds: { "96": "center" } }), para("2", { tabStops: [96], tabKinds: { "96": "center" } }), para("3", { tabStops: [96] })] });
    expect(e.commands.moveTabStopExact({ from: 96, to: 101, a: 0, b: 1, max: 624 })).toBe(true);
    const b = tabBlocks(e.state.doc);
    expect(b.map((x) => x.stops)).toEqual([[101], [101], [96]]);
    expect(b[0].kinds["101"]).toBe("center");
  });
  it("moveTabStopExact refuses a position outside 1..max", () => {
    const e = four();
    expect(e.commands.moveTabStopExact({ from: 96, to: 0, a: 0, b: 3, max: 624 })).toBe(false);
    expect(e.commands.moveTabStopExact({ from: 96, to: 700, a: 0, b: 3, max: 624 })).toBe(false);
    expect(tabBlocks(e.state.doc).map((x) => x.stops)).toEqual([[96], [96], [96], [96]]);
  });
  it("matchStopsAbove copies the line above's stops and kinds onto the selected lines", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [48, 96], tabKinds: { "96": "right" } }), para("2")] });
    const b = tabBlocks(e.state.doc);
    e.commands.setTextSelection(b[1].pos + 1);
    expect(e.commands.matchStopsAbove()).toBe(true);
    const after = tabBlocks(e.state.doc);
    expect(after[1].stops).toEqual([48, 96]);
    expect(after[1].kinds["96"]).toBe("right");
  });
  it("matchStopsAbove does nothing on the first line or when the line above has no stops", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96] }), para("2"), para("3")] });
    const b = tabBlocks(e.state.doc);
    e.commands.setTextSelection(b[0].pos + 1);
    expect(e.commands.matchStopsAbove()).toBe(false);
    e.commands.setTextSelection(b[2].pos + 1);
    expect(e.commands.matchStopsAbove()).toBe(false);
  });
  it("moveTabStopExact refuses a destination that another stop on those lines already uses", () => {
    const e = make({ type: "doc", content: [para("1", { tabStops: [96, 100] }), para("2", { tabStops: [96] })] });
    expect(e.commands.moveTabStopExact({ from: 96, to: 100, a: 0, b: 1, max: 624 })).toBe(false);
    expect(tabBlocks(e.state.doc).map((x) => x.stops)).toEqual([[96, 100], [96]]);
  });
});
