import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { DEFAULT_TAB_PX, nextTabStop } from "../../src/editor/tabNode";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const make = (content: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content }));
/** A real Tab key press through ProseMirror's key handling, so every extension's Tab handler gets its turn in priority order. */
const pressTab = (e: Editor): boolean => !!e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: "Tab" })));
const hasTab = (e: Editor): boolean => JSON.stringify(e.getJSON()).includes('"type":"tab"');

describe("nextTabStop", () => {
  it("falls back to the 0.5 inch grid with no stops", () => {
    expect(DEFAULT_TAB_PX).toBe(48);
    expect(nextTabStop(0, [])).toBe(48);
    expect(nextTabStop(47, [])).toBe(48);
    expect(nextTabStop(48, [])).toBe(96);
  });
  it("uses the first stop to the right of the text", () => {
    expect(nextTabStop(10, [96, 192])).toBe(96);
    expect(nextTabStop(96, [96, 192])).toBe(192);
  });
  it("falls back to the grid once past the last stop", () => expect(nextTabStop(200, [96, 192])).toBe(240));
});

describe("the Tab key", () => {
  it("inserts a tab in an ordinary paragraph, and it round-trips", () => {
    const e = make({ type: "doc", content: [para("a b")] });
    e.commands.setTextSelection(2);
    expect(pressTab(e)).toBe(true);
    expect(hasTab(e)).toBe(true);
    expect(e.getText()).toContain("\t");
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(again.getJSON()).toEqual(e.getJSON());
    again.destroy();
  });
  it("does not change the word count", () => {
    const e = make({ type: "doc", content: [para("a b")] });
    e.commands.setTextSelection(2);
    pressTab(e);
    expect(toolbarState(e).words).toBe(2);
  });
  it("still nests a list item and inserts no tab there", () => {
    const li = (t: string): JSONContent => ({ type: "listItem", content: [para(t)] });
    const e = make({ type: "doc", content: [{ type: "bulletList", content: [li("one"), li("two")] }] });
    e.commands.setTextSelection(e.state.doc.content.size - 3);
    pressTab(e);
    expect(hasTab(e)).toBe(false);
    expect(e.getJSON().content![0].content).toHaveLength(1);
  });
  it("inserts no tab inside a table cell", () => {
    const e = make({ type: "doc", content: [para("")] });
    e.commands.insertNoteTable({ rows: 2, cols: 2 });
    const from = e.state.selection.from;
    expect(pressTab(e)).toBe(true);
    expect(hasTab(e)).toBe(false);
    expect(e.state.selection.from).toBeGreaterThan(from); // it moved to the next cell instead
  });
  it("a note saved before tabs existed loads unchanged", () => {
    const e = make({ type: "doc", content: [para("plain")] });
    expect(hasTab(e)).toBe(false);
  });
});

describe("Tab after spaces", () => {
  const t = (text: string): JSONContent => ({ type: "text", text });
  const TAB: JSONContent = { type: "tab" };
  const line = (...c: JSONContent[]): JSONContent => ({ type: "doc", content: [{ type: "paragraph", content: c }] });
  const tokens = (e: Editor): string[] => (e.getJSON().content![0].content ?? []).map((n) => (n.type === "text" ? (n as { text: string }).text : String(n.type)));

  it("removes the spaces before the caret and leaves one tab", () => {
    const e = make(line(t("C11    ")));
    e.commands.setTextSelection(8);
    e.commands.insertTab();
    expect(tokens(e)).toEqual(["C11", "tab"]);
  });
  it("keeps the text after the caret", () => {
    const e = make(line(t("a b")));
    e.commands.setTextSelection(3);
    e.commands.insertTab();
    expect(tokens(e)).toEqual(["a", "tab", "b"]);
  });
  it("stops at an earlier tab: only the spaces after it go", () => {
    const e = make(line(t("a "), TAB, t("  ")));
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    e.commands.insertTab();
    expect(tokens(e)).toEqual(["a ", "tab", "tab"]);
  });
  it("inserts a plain tab when no spaces precede the caret", () => {
    const e = make(line(t("ab")));
    e.commands.setTextSelection(3);
    e.commands.insertTab();
    expect(tokens(e)).toEqual(["ab", "tab"]);
    e.commands.setTextSelection(1);
    e.commands.insertTab();
    expect(tokens(e)).toEqual(["tab", "ab", "tab"]);
  });
  it("replaces a selection and keeps spaces outside it", () => {
    const e = make(line(t("x  yy")));
    e.commands.setTextSelection({ from: 4, to: 6 });
    e.commands.insertTab();
    expect(tokens(e)).toEqual(["x  ", "tab"]);
  });
  it("undo restores the spaces in one step", () => {
    const e = make(line(t("C11    ")));
    e.commands.setTextSelection(8);
    e.commands.insertTab();
    e.commands.undo();
    expect(tokens(e)).toEqual(["C11    "]);
  });
});
