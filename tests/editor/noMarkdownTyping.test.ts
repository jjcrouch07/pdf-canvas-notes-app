import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const make = (content?: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content: content ?? [{ type: "paragraph" }] } }));

/** Types text one character at a time through ProseMirror's text-input path so input rules would fire. */
function type(e: Editor, text: string): void {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    const handled = e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)));
    if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}
/** Top-level block names, without the empty paragraph the editor keeps after a final non-text block. */
const blockTypes = (e: Editor): string[] => {
  const kids = e.state.doc.children;
  const last = kids[kids.length - 1];
  const trimmed = kids.length > 1 && last.type.name === "paragraph" && last.content.size === 0 ? kids.slice(0, -1) : kids;
  return trimmed.map((n) => n.type.name);
};
const hasMark = (e: Editor, name: string): boolean => { let found = false; e.state.doc.descendants((n) => { if (n.marks.some((m) => m.type.name === name)) found = true; }); return found; };

describe("typing markdown does not format", () => {
  it.each([
    ["- ", "- "], ["* ", "* "], ["+ ", "+ "], ["# ", "# "], ["## ", "## "], ["> ", "> "], ["``` ", "``` "], ["---", "---"],
  ])("%s stays plain text in a paragraph", (typed, text) => {
    const e = make();
    type(e, typed);
    expect(blockTypes(e)).toEqual(["paragraph"]);
    expect(e.state.doc.textContent).toBe(text);
  });

  it.each([["**bold** ", "bold"], ["__bold__ ", "bold"], ["*it* ", "italic"], ["_it_ ", "italic"], ["~~gone~~ ", "strike"], ["`code` ", "code"]])("%s adds no %s mark", (typed, mark) => {
    const e = make();
    type(e, typed);
    expect(hasMark(e, mark)).toBe(false);
    expect(e.state.doc.textContent).toBe(typed);
  });
});

describe("the ribbon commands for the same formats still work", () => {
  it("bullet list, heading, quote, code block, divider", () => {
    const e = make([{ type: "paragraph", content: [{ type: "text", text: "x" }] }]);
    e.commands.setTextSelection(1);
    e.commands.toggleBulletList();
    expect(blockTypes(e)).toEqual(["bulletList"]);
    e.commands.toggleBulletList();
    e.commands.toggleHeading({ level: 2 });
    expect(blockTypes(e)).toEqual(["heading"]);
    e.commands.setParagraph();
    e.commands.toggleBlockquote();
    expect(blockTypes(e)).toEqual(["blockquote"]);
    e.commands.lift("blockquote");
    e.commands.toggleCodeBlock();
    expect(blockTypes(e)).toEqual(["codeBlock"]);
    e.commands.setNode("paragraph");
    e.commands.setHorizontalRule();
    expect(blockTypes(e)).toContain("horizontalRule");
  });

  it("bold, italic, strike, code marks", () => {
    const e = make([{ type: "paragraph", content: [{ type: "text", text: "word" }] }]);
    e.commands.selectAll();
    for (const [cmd, mark] of [["toggleBold", "bold"], ["toggleItalic", "italic"], ["toggleStrike", "strike"], ["toggleCode", "code"]] as const) {
      e.commands[cmd]();
      expect(hasMark(e, mark)).toBe(true);
    }
  });

  it("the numbered-list markers and typo autocorrect are kept", () => {
    const a = make(); type(a, "1. ");
    expect(blockTypes(a)).toEqual(["orderedList"]);
    a.destroy();
    const b = make(); type(b, "teh ");
    expect(b.state.doc.textContent).toBe("the ");
  });
});
