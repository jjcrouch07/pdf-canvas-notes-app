import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { showSpacesKey } from "../../src/editor/showSpaces";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; localStorage.clear(); });
const doc: JSONContent = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a b  c" }, { type: "tab" }, { type: "text", text: "d" }] }] };
const make = (): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: doc }));
const marks = (e: Editor) => e.view.dom.querySelectorAll(".show-space").length;
const arrows = (e: Editor) => e.view.dom.querySelectorAll(".tab-char.show-tab").length;

describe("ShowSpaces", () => {
  it("is off by default and draws nothing", () => {
    localStorage.clear();
    const e = make();
    expect(showSpacesKey.getState(e.state)).toBe(false);
    expect(toolbarState(e).showSpaces).toBe(false);
    expect(marks(e) + arrows(e)).toBe(0);
  });
  it("marks every space and every tab when on, and clears them when off", () => {
    const e = make();
    e.commands.toggleShowSpaces();
    expect(toolbarState(e).showSpaces).toBe(true);
    expect(marks(e)).toBe(3);
    expect(arrows(e)).toBe(1);
    e.commands.toggleShowSpaces();
    expect(marks(e) + arrows(e)).toBe(0);
  });
  it("changes neither the text nor the saved HTML, and adds no undo step", () => {
    const e = make();
    const text = e.getText(), html = e.getHTML();
    e.commands.toggleShowSpaces();
    expect(e.getText()).toBe(text);
    expect(e.getHTML()).toBe(html);
    expect(e.can().undo()).toBe(false);
  });
  it("follows edits while on", () => {
    const e = make();
    e.commands.toggleShowSpaces();
    e.commands.setTextSelection(2);
    e.commands.insertContent(" ");
    expect(marks(e)).toBe(4);
  });
});

describe("ShowSpaces across page switches", () => {
  it("stays on when the document is replaced, and the button state matches", async () => {
    localStorage.clear();
    const e = make();
    e.commands.toggleShowSpaces();
    const { replaceDocument } = await import("../../src/editor/replaceDocument");
    replaceDocument(e, doc);
    expect(showSpacesKey.getState(e.state)).toBe(true);
    expect(marks(e)).toBe(3);
    localStorage.clear();
  });
});
