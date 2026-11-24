import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const make = (content?: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: content ?? { type: "doc", content: [para("some words here")] } }));
const roundTrips = (e: Editor): void => {
  const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
  expect(again.getJSON()).toEqual(e.getJSON());
  again.destroy();
};

describe("ribbon marks and paragraph settings", () => {
  it("strikethrough", () => { const e = make(); e.commands.selectAll(); e.commands.toggleStrike(); expect(toolbarState(e).strike).toBe(true); roundTrips(e); });
  it("font family", () => { const e = make(); e.commands.selectAll(); e.commands.setFontFamily("Georgia"); expect(toolbarState(e).fontFamily).toBe("Georgia"); roundTrips(e); });
  it("font size", () => { const e = make(); e.commands.selectAll(); e.commands.setFontSize("18px"); expect(toolbarState(e).fontSize).toBe(18); roundTrips(e); });
  it("text colour", () => { const e = make(); e.commands.selectAll(); e.commands.setColor("#b3261e"); expect(toolbarState(e).color).toBe("#b3261e"); roundTrips(e); });
  it("highlight colour", () => { const e = make(); e.commands.selectAll(); e.commands.toggleHighlight({ color: "#5eead4" }); expect(e.getHTML()).toContain("#5eead4"); roundTrips(e); });
  it("alignment", () => { const e = make(); e.commands.setTextAlign("center"); expect(toolbarState(e).align).toBe("center"); roundTrips(e); });
  it("a note saved before any of this loads with plain defaults", () => {
    const e = make({ type: "doc", content: [para("old"), { type: "bulletList", content: [{ type: "listItem", content: [para("item")] }] }, { type: "paragraph", content: [{ type: "chapterTag", attrs: { bookId: "b", entryId: "e", title: "T", page: 1 } }] }] });
    e.commands.setTextSelection(2);
    expect(toolbarState(e)).toMatchObject({ indent: 0, align: "left", fontFamily: null, fontSize: null, color: null, strike: false });
  });
});
