import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { AUTOCORRECT, correctWord } from "../../src/editor/autocorrect";
import { NOTE_EDITOR_ATTRIBUTES } from "../../src/editor/editorAttributes";
import { noteExtensions } from "../../src/editor/extensions";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });

function make(content?: JSONContent): Editor {
  editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content });
  return editor;
}
function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    const handled = e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)));
    if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}
const plain = (e: Editor) => e.state.doc.textContent;

describe("correctWord", () => {
  it("fixes a listed typo and keeps a leading capital", () => {
    expect(correctWord("teh")).toBe("the");
    expect(correctWord("Teh")).toBe("The");
    expect(correctWord("RECIEVE")).toBe("RECEIVE");
  });
  it("leaves other words alone, including ones that merely start like a typo", () => {
    expect(correctWord("tehran")).toBeNull();
    expect(correctWord("the")).toBeNull();
  });
  it("the list has only lowercase keys that differ from their fix", () => {
    for (const [typo, fix] of Object.entries(AUTOCORRECT)) {
      expect(typo).toBe(typo.toLowerCase());
      expect(fix).not.toBe(typo);
    }
  });
});

describe("autocorrect while typing", () => {
  it("corrects a typo when the word is finished", () => {
    const e = make();
    type(e, "I recieve teh ");
    expect(plain(e)).toBe("I receive the ");
  });
  it("corrects before punctuation and keeps the punctuation", () => {
    const e = make();
    type(e, "see teh.");
    expect(plain(e)).toBe("see the.");
  });
  it("does not touch a longer word that starts with a typo", () => {
    const e = make();
    type(e, "tehran ");
    expect(plain(e)).toBe("tehran ");
  });
  it("does not touch the end of a longer word or a word glued to digits", () => {
    const e = make();
    type(e, "xteh 3teh ");
    expect(plain(e)).toBe("xteh 3teh ");
  });
  it("does nothing in a code block", () => {
    const e = make({ type: "doc", content: [{ type: "codeBlock", content: [] }] });
    e.commands.focus("start");
    type(e, "teh ");
    expect(plain(e)).toBe("teh ");
  });
  it("Backspace right after a correction puts the typed word back", () => {
    const e = make();
    type(e, "teh ");
    expect(plain(e)).toBe("the ");
    e.commands.undoInputRule();
    expect(plain(e)).toMatch(/^teh/);
  });
});

describe("spellcheck", () => {
  it("the note editor turns on the on-device spellchecker and leaves autocorrect to the built-in list", () => {
    expect(NOTE_EDITOR_ATTRIBUTES.spellcheck).toBe("true");
    expect(NOTE_EDITOR_ATTRIBUTES.autocorrect).toBe("off");
  });
  it("is applied to the editor's DOM", () => {
    editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), editorProps: { attributes: NOTE_EDITOR_ATTRIBUTES } });
    expect(editor.view.dom.getAttribute("spellcheck")).toBe("true");
  });
});
