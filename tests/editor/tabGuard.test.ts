import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tabGuardReader } from "../../src/editor/tabGuard";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; tabGuardReader.current = null; });
const doc = (text: string, kinds: Record<string, string> = { "100": "right" }): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", attrs: { tabStops: [100, 200], tabKinds: kinds }, content: [{ type: "text", text }, { type: "tab" }, { type: "text", text: "z" }] }],
});
const make = (text: string, kinds?: Record<string, string>): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: doc(text, kinds) }));
/** A fake layout: the first tab lands on stop 100 while its label has at most 4 characters, else it skips to 200. */
const fake = (e: Editor) => {
  tabGuardReader.current = () => {
    const first = e.state.doc.firstChild!.firstChild!.text!;
    return [{ stop: first.length <= 4 ? 100 : 200, kind: "right" as const }, { stop: 200, kind: "left" as const }];
  };
};
const type = (e: Editor, text: string) => {
  const { from, to } = e.state.selection;
  e.view.someProp("handleTextInput", (f) => f(e.view, from, to, text, () => e.state.tr)) || e.view.dispatch(e.state.tr.insertText(text, from, to));
};
const label = (e: Editor) => e.state.doc.firstChild!.firstChild!.text!;

describe("tab overflow guard", () => {
  it("refuses a character that would push a right-stop segment past its stop", () => {
    const e = make("abcd");
    fake(e);
    e.commands.setTextSelection(5);
    type(e, "x");
    expect(label(e)).toBe("abcd");
    expect(e.state.selection.from).toBe(5);
  });
  it("allows a character that still fits", () => {
    const e = make("abc");
    fake(e);
    e.commands.setTextSelection(4);
    type(e, "x");
    expect(label(e)).toBe("abcx");
  });
  it("leaves a line with no right stop alone", () => {
    const e = make("abcd", {});
    fake(e);
    e.commands.setTextSelection(5);
    type(e, "x");
    expect(label(e)).toBe("abcdx");
  });
  it("does not block a line that already overflows from getting shorter or other edits", () => {
    const e = make("abcdef");
    fake(e);
    e.commands.setTextSelection(7);
    e.commands.deleteRange({ from: 6, to: 7 });
    expect(label(e)).toBe("abcde");
  });
});
