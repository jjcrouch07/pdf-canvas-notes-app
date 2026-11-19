import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { appendBlankLines, applyPlacement, blankLinesBelow, dropTrailingBlankLines, tabsToReach } from "../../src/editor/placeCaret";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string, tabStops: number[] = []): JSONContent => ({ type: "paragraph", attrs: { tabStops }, content: t ? [{ type: "text", text: t }] : [] });
const make = (content: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content } }));
const kinds = (e: Editor): string[] => e.state.doc.children.map((n) => n.type.name + ":" + n.children.map((c) => c.type.name).join(","));

describe("blankLinesBelow", () => {
  it("is zero inside the last block's bottom margin", () => {
    expect(blankLinesBelow(0, 6, 30)).toBe(0);
    expect(blankLinesBelow(6, 6, 30)).toBe(0);
  });
  it("counts the lines down to the one that was clicked", () => {
    expect(blankLinesBelow(6 + 15, 6, 30)).toBe(1);   // middle of the first line below
    expect(blankLinesBelow(6 + 45, 6, 30)).toBe(2);   // middle of the second
    expect(blankLinesBelow(6 + 100, 6, 30)).toBe(4);
  });
  it("never asks for an absurd number of lines", () => {
    expect(blankLinesBelow(1e6, 6, 30)).toBeLessThanOrEqual(60);
  });
});

describe("tabsToReach", () => {
  it("uses the half-inch default when there are no stops, and stops at or just before the target", () => {
    expect(tabsToReach(0, 100, [])).toBe(2);   // 48, 96
    expect(tabsToReach(0, 20, [])).toBe(0);
    expect(tabsToReach(10, 100, [])).toBe(2);  // 48, 96
  });
  it("a click on the rail's grab strip, up to 8 px before its stop, reaches that stop", () => {
    expect(tabsToReach(0, 168 - 7, [168])).toBe(1);
    expect(tabsToReach(0, 168 - 12, [168])).toBe(0);
  });
  it("follows the paragraph's own stops", () => {
    expect(tabsToReach(0, 170, [168, 384])).toBe(1);
    expect(tabsToReach(0, 400, [168, 384])).toBe(2);
    expect(tabsToReach(180, 400, [168, 384])).toBe(1);
  });
  it("is capped", () => {
    expect(tabsToReach(0, 1e6, [])).toBeLessThanOrEqual(40);
  });
});

describe("applyPlacement", () => {
  it("below: adds blank paragraphs, puts the tabs in the last one and the caret at its end", () => {
    const e = make([para("hi")]);
    applyPlacement(e, { kind: "below", paragraphs: 2, tabs: 1 });
    expect(kinds(e)).toEqual(["paragraph:text", "paragraph:", "paragraph:tab"]);
    expect(e.state.selection.from).toBe(e.state.doc.content.size - 1);
  });
  it("below without tabs adds plain blank lines", () => {
    const e = make([para("hi")]);
    applyPlacement(e, { kind: "below", paragraphs: 3, tabs: 0 });
    expect(kinds(e)).toEqual(["paragraph:text", "paragraph:", "paragraph:", "paragraph:"]);
  });
  it("end of line: appends tabs after the text and puts the caret after them", () => {
    const e = make([para("hi"), para("next")]);
    const end = 1 + 2; // inside the first paragraph, after "hi"
    applyPlacement(e, { kind: "eol", pos: end, tabs: 2 });
    expect(kinds(e)[0]).toBe("paragraph:text,tab,tab");
    expect(e.state.selection.from).toBe(end + 2);
  });
  it("line: just moves the caret", () => {
    const e = make([para("hi"), para("next")]);
    applyPlacement(e, { kind: "line", pos: 1 });
    expect(e.state.selection.from).toBe(1);
    expect(e.state.doc.childCount).toBe(2);
  });
  it("one undo takes back the whole placement", () => {
    const e = make([para("hi")]);
    applyPlacement(e, { kind: "below", paragraphs: 2, tabs: 1 });
    e.commands.undo();
    expect(kinds(e)).toEqual(["paragraph:text"]);
  });
});

describe("growing a rail below the text", () => {
  it("appendBlankLines adds empty paragraphs at the end without moving the caret", () => {
    const e = make([para("hi")]);
    e.commands.setTextSelection(2);
    appendBlankLines(e, 2);
    expect(kinds(e)).toEqual(["paragraph:text", "paragraph:", "paragraph:"]);
    expect(e.state.selection.from).toBe(2);
  });
  it("dropTrailingBlankLines removes only empty lines after the given index, up to the count", () => {
    const e = make([para("a"), para("b"), para(""), para("")]);
    expect(dropTrailingBlankLines(e, 1, 5)).toBe(2);
    expect(kinds(e)).toEqual(["paragraph:text", "paragraph:text"]);
  });
  it("never removes a line with content, nor more than asked, nor the line at the index", () => {
    const e = make([para("a"), para(""), para("c"), para("")]);
    expect(dropTrailingBlankLines(e, 2, 5)).toBe(1);
    expect(kinds(e)).toEqual(["paragraph:text", "paragraph:", "paragraph:text"]);
    const f = make([para("a"), para(""), para("")]);
    expect(dropTrailingBlankLines(f, 0, 1)).toBe(1);
    expect(kinds(f)).toEqual(["paragraph:text", "paragraph:"]);
  });
});
