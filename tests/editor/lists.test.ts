import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });

function make(content?: JSONContent): Editor {
  editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content });
  return editor;
}

/** Types text one character at a time through ProseMirror's text-input path so input rules fire. */
function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    const handled = e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)));
    if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}
const key = (e: Editor, k: string) => e.commands.keyboardShortcut(k);
const doc = (e: Editor) => e.getJSON();
const lists = (j: JSONContent): JSONContent[] => (j.content ?? []).filter((n) => n.type === "orderedList" || n.type === "bulletList");

describe("starting lists by typing the marker", () => {
  it("1. makes a numbered list", () => {
    const e = make();
    type(e, "1. ");
    expect(lists(doc(e))).toHaveLength(1);
    expect(lists(doc(e))[0].type).toBe("orderedList");
    expect(lists(doc(e))[0].attrs).toMatchObject({ listStyle: "decimal", start: 1 });
  });
  it("- makes a bullet list", () => {
    const e = make();
    type(e, "- ");
    expect(lists(doc(e))[0].type).toBe("bulletList");
  });
  it("A. and i. set the list style", () => {
    const a = make(); type(a, "A. ");
    expect(lists(doc(a))[0].attrs).toMatchObject({ listStyle: "upper-alpha" });
    a.destroy();
    const i = make(); type(i, "i. ");
    expect(lists(doc(i))[0].attrs).toMatchObject({ listStyle: "lower-roman" });
  });
  it("does not start a list from text in the middle of a line", () => {
    const e = make(); type(e, "see 1. ");
    expect(lists(doc(e))).toHaveLength(0);
  });
});

describe("replacing the marker on an empty item", () => {
  it("a. inside an empty item of a decimal list restyles that list", () => {
    const e = make();
    type(e, "1. x"); key(e, "Enter"); type(e, "a. ");
    const l = lists(doc(e));
    expect(l).toHaveLength(1);
    expect(l[0].attrs).toMatchObject({ listStyle: "lower-alpha" });
    expect(l[0].content).toHaveLength(2);
  });
  it("1. inside an empty bullet item converts that list to ordered", () => {
    const e = make();
    type(e, "- x"); key(e, "Enter"); type(e, "1. ");
    const l = lists(doc(e));
    expect(l).toHaveLength(1);
    expect(l[0].type).toBe("orderedList");
    expect(l[0].content).toHaveLength(2);
  });
  it("leaves a non-empty item alone", () => {
    const e = make();
    type(e, "1. x"); e.commands.setTextSelection(3); type(e, "a. ");
    expect(lists(doc(e))[0].attrs).toMatchObject({ listStyle: "decimal" });
  });
});

describe("indenting", () => {
  it("Tab nests an item and the inner list takes the next style on the ladder", () => {
    const e = make();
    type(e, "1. a"); key(e, "Enter"); type(e, "b"); key(e, "Tab");
    const outer = lists(doc(e))[0];
    const inner = (outer.content?.[0].content ?? []).find((n) => n.type === "orderedList");
    expect(inner?.attrs).toMatchObject({ listStyle: "lower-alpha" });
  });
  it("Shift+Tab outdents it again", () => {
    const e = make();
    type(e, "1. a"); key(e, "Enter"); type(e, "b"); key(e, "Tab"); key(e, "Shift-Tab");
    const outer = lists(doc(e))[0];
    expect(outer.content).toHaveLength(2);
    expect(JSON.stringify(outer.content?.[0])).not.toContain("lower-alpha");
  });
});

describe("leaving and removing", () => {
  it("Enter on an empty nested item outdents one level and keeps the cursor in the list; again leaves the list", () => {
    const e = make();
    type(e, "1. a"); key(e, "Enter"); type(e, "b"); key(e, "Tab"); key(e, "Enter"); key(e, "Enter");
    expect(lists(doc(e))[0].content).toHaveLength(2); // the empty nested item became a top-level item
    expect(e.state.selection.$from.node(-1).type.name).toBe("listItem"); // cursor still in it
    key(e, "Enter");
    expect(lists(doc(e))).toHaveLength(1);
    expect(lists(doc(e))[0].content).toHaveLength(1);
    expect(e.state.selection.$from.node(-1).type.name).toBe("doc"); // cursor now in a plain paragraph
    type(e, "after");
    expect(JSON.stringify(lists(doc(e)))).not.toContain("after");
  });
  it("Backspace at the start of an item removes the marker", () => {
    const e = make();
    type(e, "1. hello"); e.commands.setTextSelection(3); key(e, "Backspace");
    expect(lists(doc(e))).toHaveLength(0);
    expect(JSON.stringify(doc(e))).toContain("hello");
  });
  it("numbering stays sequential when a middle item is deleted", () => {
    const e = make();
    type(e, "1. a"); key(e, "Enter"); type(e, "b"); key(e, "Enter"); type(e, "c");
    let from = -1, to = -1, n = 0;
    e.state.doc.descendants((node, pos) => {
      if (node.type.name === "listItem" && n++ === 1) { from = pos; to = pos + node.nodeSize; }
    });
    e.commands.deleteRange({ from, to });
    const l = lists(doc(e))[0];
    expect(l.content).toHaveLength(2);
    expect(l.attrs?.start).toBe(1);
    expect(JSON.stringify(l.content)).not.toContain('"b"');
  });
});
