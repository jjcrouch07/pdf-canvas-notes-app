import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { replaceDocument } from "../../src/editor/replaceDocument";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const doc = (t: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });

describe("replaceDocument", () => {
  it("swaps the document without leaving the old one on the undo stack", () => {
    editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: doc("chapter three") });
    editor.commands.insertContent("!");
    replaceDocument(editor, doc("chapter four"));
    expect(editor.getText()).toBe("chapter four");
    editor.commands.undo();
    expect(editor.getText()).toBe("chapter four");
  });
  it("does not fire an update event", () => {
    let updates = 0;
    editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: doc("a"), onUpdate: () => { updates++; } });
    replaceDocument(editor, doc("b"));
    expect(updates).toBe(0);
  });
});
