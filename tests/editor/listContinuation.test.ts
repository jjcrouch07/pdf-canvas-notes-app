import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

/** A loose view of the editor's JSON, so tests can walk it without the library's union types. */
type J = { type?: string; attrs?: Record<string, unknown>; content?: J[]; text?: string };

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });

const p = (text?: string): J => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const item = (...paras: (string | undefined)[]): J => ({ type: "listItem", content: paras.map(p) });
const ol = (...items: J[]): J => ({ type: "orderedList", attrs: { start: 1, listStyle: "decimal" }, content: items });

function make(...content: J[]): Editor {
  editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content } as never });
  return editor;
}
/** Place the caret (or a selection) by the offset inside the first occurrence of `text` in the document. */
function at(e: Editor, text: string, offset: number, endText?: string, endOffset?: number) {
  const find = (t: string, o: number) => {
    let found = -1;
    e.state.doc.descendants((n, pos) => {
      if (found < 0 && n.isText && n.text!.includes(t)) found = pos + n.text!.indexOf(t) + o;
    });
    if (found < 0) throw new Error(`no text ${t}`);
    return found;
  };
  const from = find(text, offset);
  const to = endText ? find(endText, endOffset ?? 0) : from;
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, from, to)));
}
const key = (e: Editor, k: string) => e.commands.keyboardShortcut(k);
const json = (e: Editor): J[] => (e.getJSON() as J).content ?? [];
const texts = (n: J): (string | undefined)[] => (n.content ?? []).map((c) => c.content?.map((t) => t.text).join("") || undefined);

describe("shift-enter inside a list item", () => {
  it("at the end of an item adds an empty paragraph inside that item", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "one", 3);
    key(e, "Shift-Enter");
    const list = json(e)[0];
    expect(list.content).toHaveLength(2);
    expect(list.content![0].content).toHaveLength(2);
    expect(texts(list.content![0])).toEqual(["one", undefined]);
    const { $from } = e.state.selection;
    expect($from.index($from.depth - 1)).toBe(1); // caret is in the item's second paragraph
  });
  it("mid-text moves the text after the caret into the continuation", () => {
    const e = make(ol(item("onetwo")));
    at(e, "onetwo", 3);
    key(e, "Shift-Enter");
    expect(texts(json(e)[0].content![0])).toEqual(["one", "two"]);
  });
  it("with a selection moves the selection and the text after it into the continuation, keeping them", () => {
    const e = make(ol(item("abcdef")));
    at(e, "abcdef", 2, "abcdef", 4);
    key(e, "Shift-Enter");
    expect(texts(json(e)[0].content![0])).toEqual(["ab", "cdef"]);
  });
  it("works in a nested item", () => {
    const nested = { type: "listItem", content: [p("parent"), ol(item("child"))] } as J;
    const e = make(ol(nested));
    at(e, "child", 5);
    key(e, "Shift-Enter");
    const inner = json(e)[0].content![0].content![1];
    expect(texts(inner.content![0])).toEqual(["child", undefined]);
    expect(json(e)[0].content![0].content).toHaveLength(2); // parent item untouched
  });
  it("one undo reverses it", () => {
    const e = make(ol(item("one")));
    at(e, "one", 3);
    const before = JSON.stringify(e.getJSON());
    key(e, "Shift-Enter");
    e.commands.undo();
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });
  it("at the very start of an empty-looking item does not crash and lands in the continuation", () => {
    const e = make(ol(item(undefined)));
    e.commands.setTextSelection(3);
    key(e, "Shift-Enter");
    expect(json(e)[0].content![0].content).toHaveLength(2);
  });
});

describe("continuation paragraphs", () => {
  it("enter in a non-empty continuation adds another continuation in the same item", () => {
    const e = make(ol(item("one", "line")));
    at(e, "line", 4);
    key(e, "Enter");
    expect(json(e)[0].content).toHaveLength(1);
    expect(texts(json(e)[0].content![0])).toEqual(["one", "line", undefined]);
  });
  it("shift-enter in a continuation starts the next item, numbering continues", () => {
    const e = make(ol(item("one", "lineX")));
    at(e, "lineX", 4);
    key(e, "Shift-Enter");
    const list = json(e)[0];
    expect(list.type).toBe("orderedList");
    expect(list.attrs).toMatchObject({ start: 1 });
    expect(list.content).toHaveLength(2);
    expect(texts(list.content![0])).toEqual(["one", "line"]);
    expect(texts(list.content![1])).toEqual(["X"]);
  });
  it("enter in an empty continuation leaves the list", () => {
    const e = make(ol(item("one", undefined)));
    e.commands.setTextSelection(e.state.doc.content.size - 3);
    key(e, "Enter");
    const top = json(e); // the editor's trailing-node plugin adds one more empty paragraph at the end
    expect(top.length).toBeGreaterThanOrEqual(2);
    expect(top[0].type).toBe("orderedList");
    expect(top[0].content![0].content).toHaveLength(1);
    expect(top[1].type).toBe("paragraph");
  });
});

describe("outside lists", () => {
  it("shift-enter still inserts a hard break", () => {
    const e = make(p("hello"));
    at(e, "hello", 5);
    key(e, "Shift-Enter");
    expect(JSON.stringify(e.getJSON())).toContain("hardBreak");
  });
});
