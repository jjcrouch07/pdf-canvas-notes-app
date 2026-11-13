import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { MAX_INDENT } from "../../src/editor/indent";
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
