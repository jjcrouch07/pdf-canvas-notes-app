import { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

/** A loose view of the editor's JSON, so tests can walk it without the library's union types. */
type J = { type?: string; attrs?: Record<string, unknown>; content?: J[]; text?: string; marks?: { type: string }[] };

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
/** Sends a real keydown through the view, as typing would (editor.commands.keyboardShortcut replays transactions and drops structural steps). */
function key(e: Editor, k: string) {
  const [mod, name] = k.includes("-") ? k.split("-") : ["", k];
  const ev = new KeyboardEvent("keydown", { key: name, shiftKey: mod === "Shift", bubbles: true, cancelable: true });
  e.view.someProp("handleKeyDown", (f) => f(e.view, ev));
}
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
  it("shift-enter outside a list starts a new paragraph, not a hard break", () => {
    const e = make(p("hello"));
    at(e, "hello", 5);
    key(e, "Shift-Enter");
    expect(JSON.stringify(e.getJSON())).not.toContain("hardBreak");
    expect(json(e)).toHaveLength(2);
  });
});

describe("shift-enter on paragraphs written below a list", () => {
  const indented = (text: string): J => ({ type: "paragraph", attrs: { indent: 1 }, content: [{ type: "text", text }] });
  it("moves the selected paragraphs into the list's last item as continuation paragraphs", () => {
    const e = make(ol(item("one"), item("two")), p("aaa"), p("bbb"), p("ccc"));
    at(e, "aaa", 1, "ccc", 2);
    key(e, "Shift-Enter");
    const top = json(e);
    expect(top[0].type).toBe("orderedList");
    expect(texts(top[0].content![1])).toEqual(["two", "aaa", "bbb", "ccc"]);
    expect(texts(top[0].content![0])).toEqual(["one"]);
  });
  it("joins a list that follows, so numbering continues in one list", () => {
    const e = make(ol(item("one")), p("aaa"), ol(item("three")));
    at(e, "aaa", 0, "aaa", 3);
    key(e, "Shift-Enter");
    const top = json(e);
    expect(top[0].content).toHaveLength(2);
    expect(texts(top[0].content![0])).toEqual(["one", "aaa"]);
    expect(texts(top[0].content![1])).toEqual(["three"]);
    expect(top.filter((n) => n.type === "orderedList")).toHaveLength(1);
  });
  it("drops the indent of moved paragraphs", () => {
    const e = make(ol(item("one")), indented("aaa"));
    at(e, "aaa", 0, "aaa", 3);
    key(e, "Shift-Enter");
    expect(json(e)[0].content![0].content![1].attrs).toMatchObject({ indent: 0 });
  });
  it("moves a paragraph into the deepest last item of a nested list", () => {
    const nested: J = { type: "listItem", content: [p("parent"), ol(item("child"))] };
    const e = make(ol(nested), p("aaa"));
    at(e, "aaa", 0, "aaa", 3);
    key(e, "Shift-Enter");
    const inner = json(e)[0].content![0].content![1];
    expect(texts(inner.content![0])).toEqual(["child", "aaa"]);
  });
  it("leaves the list alone when the paragraph is not directly below it", () => {
    const e = make(p("start"), p("aaa"), ol(item("one")));
    at(e, "aaa", 1);
    key(e, "Shift-Enter"); // a plain new paragraph
    const top = json(e);
    expect(top[3].type).toBe("orderedList");
    expect(top[3].content![0].content).toHaveLength(1);
    expect(top[1].type === "paragraph" && top[2].type === "paragraph").toBe(true);
  });
  it("does nothing when the selection includes list items", () => {
    const e = make(ol(item("one")), p("aaa"));
    at(e, "one", 1, "aaa", 1);
    const before = JSON.stringify(e.getJSON());
    key(e, "Shift-Enter");
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });
  it("one undo restores the original document", () => {
    const e = make(ol(item("one")), p("aaa"), ol(item("three")));
    at(e, "aaa", 0, "aaa", 3);
    const before = JSON.stringify(e.getJSON());
    key(e, "Shift-Enter");
    e.commands.undo();
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });
  it("a caret (no selection) in the paragraph right below a list starts a new paragraph and leaves the list alone", () => {
    const e = make(ol(item("one")), p("aaa"));
    at(e, "aaa", 3);
    key(e, "Shift-Enter");
    const top = json(e);
    expect(top[0].content![0].content).toHaveLength(1);
    expect(top).toHaveLength(3);
  });
  it("a selection across several paragraphs that are not below a list changes nothing", () => {
    const e = make(p("start"), p("aaa"), p("bbb"), ol(item("one")));
    at(e, "aaa", 1, "bbb", 2);
    const before = JSON.stringify(e.getJSON());
    key(e, "Shift-Enter");
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });
});

describe("formatting and outdent round trip", () => {
  it("shift-enter keeps the bold mark for the next typed text", () => {
    const e = make(ol({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one", marks: [{ type: "bold" }] }] }] }));
    at(e, "one", 3);
    key(e, "Shift-Enter");
    const marks = e.state.storedMarks ?? e.state.selection.$from.marks();
    expect(marks.some((m) => m.type.name === "bold")).toBe(true);
  });
  const list3 = () => make(ol(item("one"), item("two", "cont"), item("three")));
  it("shift-tab then tab puts an item and all its continuation paragraphs back (caret in the item text)", () => {
    const e = list3();
    const before = JSON.stringify(json(e)[0]); // the trailing-node paragraph appears after the first change, so compare the list
    at(e, "two", 1);
    key(e, "Shift-Tab");
    key(e, "Tab");
    expect(JSON.stringify(json(e)[0])).toBe(before);
    expect(json(e)[0].content).toHaveLength(3);
  });
  it("shift-tab then tab restores the item when the caret was in a continuation paragraph", () => {
    const e = list3();
    const before = JSON.stringify(json(e)[0]);
    at(e, "cont", 2);
    key(e, "Shift-Tab");
    key(e, "Tab");
    expect(JSON.stringify(json(e)[0])).toBe(before);
    expect(json(e)[0].content).toHaveLength(3);
  });
});

describe("Tab under a list item", () => {
  const hasTab = (e: Editor) => JSON.stringify(e.getJSON()).includes('"type":"tab"');
  it("in a continuation paragraph of the first item inserts a tab character", () => {
    const e = make(ol(item("one", "under")));
    at(e, "under", 0);
    key(e, "Tab");
    expect(hasTab(e)).toBe(true);
    expect(json(e)[0].content).toHaveLength(1);
  });
  it("in a continuation paragraph of a later item inserts a tab character and does not nest the item", () => {
    const e = make(ol(item("one"), item("two", "under")));
    at(e, "under", 0);
    key(e, "Tab");
    expect(hasTab(e)).toBe(true);
    expect(json(e)[0].content).toHaveLength(2); // still two items in the one list
    expect(JSON.stringify(json(e)[0].content![0])).not.toContain("two");
  });
  it("in an item's own text still nests the item (unchanged)", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 0);
    key(e, "Tab");
    expect(hasTab(e)).toBe(false);
    expect(json(e)[0].content).toHaveLength(1); // item two moved under item one
  });
});

describe("Tab on selected lines under a list item", () => {
  const indents = (e: Editor) => (json(e)[0].content![0].content ?? []).map((para) => (para.attrs as { indent?: number } | undefined)?.indent ?? 0);
  const hasTab = (e: Editor) => JSON.stringify(e.getJSON()).includes('"type":"tab"');
  const three = () => make(ol(item("one", "line a", "line b")));
  it("Tab indents every selected line and keeps the text", () => {
    const e = three();
    at(e, "line a", 2, "line b", 3);
    key(e, "Tab");
    expect(indents(e)).toEqual([0, 1, 1]);
    expect(hasTab(e)).toBe(false);
    expect(JSON.stringify(e.getJSON())).toContain("line a");
    expect(JSON.stringify(e.getJSON())).toContain("line b");
  });
  it("Shift-Tab outdents every selected line", () => {
    const e = three();
    at(e, "line a", 2, "line b", 3);
    key(e, "Tab");
    key(e, "Tab");
    key(e, "Shift-Tab");
    expect(indents(e)).toEqual([0, 1, 1]);
  });
  it("a selection inside one line indents that line instead of replacing the selected text", () => {
    const e = three();
    at(e, "line a", 1, "line a", 4);
    key(e, "Tab");
    expect(indents(e)).toEqual([0, 1, 0]);
    expect(JSON.stringify(e.getJSON())).toContain("line a");
  });
  it("stops at the maximum indent", () => {
    const e = three();
    at(e, "line a", 0, "line b", 2);
    for (let i = 0; i < 12; i++) key(e, "Tab");
    expect(indents(e)).toEqual([0, 8, 8]);
  });
  it("a selection that includes the item's own text is left to the list (no line is indented)", () => {
    const e = three();
    at(e, "one", 1, "line b", 2);
    key(e, "Tab");
    expect(indents(e)).toEqual([0, 0, 0]);
  });
  it("a caret with Shift-Tab still lifts the item out of the list (unchanged)", () => {
    const e = three();
    at(e, "line a", 2);
    key(e, "Shift-Tab");
    expect(json(e)[0].type).toBe("paragraph"); // the item became plain paragraphs, so the list is gone
  });
});

describe("removing the indent of a line under a list item", () => {
  const paras = (e: Editor) => json(e)[0].content![0].content ?? [];
  const indentOf = (e: Editor, i: number) => (paras(e)[i].attrs as { indent?: number } | undefined)?.indent ?? 0;
  /** Two lines under the item, the second indented by `n` levels (set through the real selection Tab). */
  const indented = (n: number) => {
    const e = make(ol(item("one", "line a", "line b")));
    at(e, "line b", 0, "line b", 6);
    for (let i = 0; i < n; i++) key(e, "Tab");
    return e;
  };
  it("Backspace at the start of an indented line removes one indent level and does not merge it upward", () => {
    const e = indented(2);
    at(e, "line b", 0);
    key(e, "Backspace");
    expect(indentOf(e, 2)).toBe(1);
    expect(paras(e)).toHaveLength(3);
  });
  it("Backspace at the start of an unindented line still merges it into the line above", () => {
    const e = indented(0);
    at(e, "line b", 0);
    key(e, "Backspace");
    expect(paras(e)).toHaveLength(2);
  });
  it("Backspace in the middle of an indented line keeps its indent", () => {
    const e = indented(1);
    at(e, "line b", 3);
    key(e, "Backspace");
    expect(indentOf(e, 2)).toBe(1);
  });
  it("Shift-Tab with a caret on an indented line removes one indent level and keeps the item in the list", () => {
    const e = indented(2);
    at(e, "line b", 3);
    key(e, "Shift-Tab");
    expect(indentOf(e, 2)).toBe(1);
    expect(json(e)[0].type).toBe("orderedList");
  });
  it("one undo puts the indent level back", () => {
    const e = indented(1);
    e.view.dispatch(closeHistory(e.state.tr)); // the setup Tab and the Backspace would otherwise share one undo step
    at(e, "line b", 0);
    key(e, "Backspace");
    expect(indentOf(e, 2)).toBe(0);
    e.commands.undo();
    expect(indentOf(e, 2)).toBe(1);
  });
});

describe("Shift+Enter and tab stops", () => {
  const stops = { tabStops: [36, 72], tabKinds: { "36": "right" }, indent: 2 };
  const withStops = (text: string): J => ({ type: "paragraph", attrs: stops, content: [{ type: "text", text }] });
  const paras = (e: Editor) => (e.getJSON().content as J[]).filter((n) => n.type === "paragraph");
  const noStops = (n: J) => { expect(n.attrs?.tabStops).toEqual([]); expect(n.attrs?.tabKinds).toEqual({}); };

  it("outside a list starts a new paragraph with no stops, keeping indent", () => {
    const e = make(withStops("abcd"));
    at(e, "abcd", 2);
    key(e, "Shift-Enter");
    const [a, b] = paras(e);
    expect(a.attrs?.tabStops).toEqual([36, 72]);
    noStops(b);
    expect(b.attrs?.indent).toBe(2);
    expect(JSON.stringify(e.getJSON())).not.toContain("hardBreak");
  });
  it("keeps the typing format on the new line", () => {
    const e = make({ type: "paragraph", content: [{ type: "text", text: "abcd", marks: [{ type: "bold" }] }] });
    at(e, "abcd", 4);
    key(e, "Shift-Enter");
    e.commands.insertContent("x");
    const last = paras(e)[1].content![0];
    expect(last.marks?.map((m) => m.type)).toContain("bold");
  });
  it("replaces a selection inside one paragraph", () => {
    const e = make(withStops("abcd"));
    at(e, "abcd", 1, "abcd", 3);
    key(e, "Shift-Enter");
    expect(paras(e).map((n) => n.content?.[0].text)).toEqual(["a", "d"]);
  });
  it("in a list item the new line has no stops", () => {
    const e = make({ type: "orderedList", attrs: { start: 1, listStyle: "decimal" }, content: [{ type: "listItem", content: [withStops("one")] }] });
    at(e, "one", 3);
    key(e, "Shift-Enter");
    const li = (e.getJSON().content as J[])[0].content![0].content!;
    expect(li[0].attrs?.tabStops).toEqual([36, 72]);
    noStops(li[1]);
    key(e, "Shift-Enter");
    const items = (e.getJSON().content as J[])[0].content!;
    noStops(items[1].content![0]);
  });
  it("leaves a heading to the stock behaviour", () => {
    const e = make({ type: "heading", attrs: { level: 2, ...stops }, content: [{ type: "text", text: "head" }] });
    at(e, "head", 2);
    expect(() => key(e, "Shift-Enter")).not.toThrow();
    expect((e.getJSON().content as J[]).filter((n) => n.type === "heading")).toHaveLength(1);
  });
  it("plain Enter still copies the stops", () => {
    const e = make(withStops("abcd"));
    at(e, "abcd", 4);
    key(e, "Enter");
    expect(paras(e)[1].attrs?.tabStops).toEqual([36, 72]);
  });
});

describe("Shift+Enter edge cases", () => {
  const stops = { tabStops: [100], tabKinds: { "100": "right" } };
  const paras = (e: Editor) => (e.getJSON().content as J[]).filter((n) => n.type === "paragraph");
  it("at the start of a line the text keeps its stops and the new empty line above has none", () => {
    const e = make({ type: "paragraph", attrs: stops, content: [{ type: "text", text: "Name" }] });
    at(e, "Name", 0);
    key(e, "Shift-Enter");
    const [above, text] = paras(e);
    expect(above.attrs?.tabStops).toEqual([]);
    expect(text.attrs?.tabStops).toEqual([100]);
    expect(text.content?.[0].text).toBe("Name");
  });
  it("at the start of a list item's text the text keeps its stops", () => {
    const e = make({ type: "orderedList", attrs: { start: 1, listStyle: "decimal" }, content: [{ type: "listItem", content: [{ type: "paragraph", attrs: stops, content: [{ type: "text", text: "Name" }] }] }] });
    at(e, "Name", 0);
    key(e, "Shift-Enter");
    const found: J[] = [];
    const walk = (n: J) => { if (n.type === "paragraph" && n.content?.[0]?.text === "Name") found.push(n); n.content?.forEach(walk); };
    walk(e.getJSON() as J);
    expect(found).toHaveLength(1);
    expect(found[0].attrs?.tabStops).toEqual([100]);
  });
  it("select-all then Shift+Enter leaves the document alone", () => {
    const e = make(p("one"), p("two"));
    e.commands.selectAll();
    const before = JSON.stringify(e.getJSON());
    key(e, "Shift-Enter");
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });
});
