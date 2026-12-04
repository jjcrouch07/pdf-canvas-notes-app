import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

/** A loose view of the editor's JSON, so tests can build documents without the library's union types. */
type J = { type?: string; attrs?: Record<string, unknown>; content?: J[]; text?: string };

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });

const p = (text?: string): J => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const item = (...paras: (string | undefined | J)[]): J => ({ type: "listItem", content: paras.map((x) => (typeof x === "object" ? x : p(x))) });
const ol = (...items: J[]): J => ({ type: "orderedList", attrs: { start: 1, listStyle: "decimal" }, content: items });

function make(...content: J[]): Editor {
  editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content } as never });
  return editor;
}
/** Caret at `offset` inside the first text node containing `text`. */
function at(e: Editor, text: string, offset: number) {
  let found = -1;
  e.state.doc.descendants((n, pos) => {
    if (found < 0 && n.isText && n.text!.includes(text)) found = pos + n.text!.indexOf(text) + offset;
  });
  if (found < 0) throw new Error(`no text ${text}`);
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, found)));
}
/** A real keydown through the view, as typing would. */
function key(e: Editor, name: string) {
  const ev = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  e.view.someProp("handleKeyDown", (f) => f(e.view, ev));
}
const active = (e: Editor) => Array.from(e.view.dom.querySelectorAll("li.li-active")).map((li) => li.firstElementChild?.textContent);

describe("side bar: the active list item", () => {
  it("caret in an item gives that li the class li-active", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 1);
    expect(active(e)).toEqual(["two"]);
  });
  it("caret outside any list: no li-active", () => {
    const e = make(ol(item("one")), p("note"));
    at(e, "note", 2);
    expect(active(e)).toEqual([]);
  });
  it("nested: only the innermost item has li-active", () => {
    const e = make(ol({ type: "listItem", content: [p("parent"), ol(item("child"))] }));
    at(e, "child", 2);
    expect(active(e)).toEqual(["child"]);
  });
  it("caret in a continuation paragraph: the item has li-active", () => {
    const e = make(ol(item("one", "under"), item("two")));
    at(e, "under", 2);
    expect(active(e)).toEqual(["one"]);
  });
  it("moving the caret to another item moves the class", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "one", 1);
    expect(active(e)).toEqual(["one"]);
    at(e, "two", 1);
    expect(active(e)).toEqual(["two"]);
  });
});

describe("marker highlight before Backspace removes an item", () => {
  const armed = (e: Editor) => Array.from(e.view.dom.querySelectorAll("li.li-marker-armed")).map((li) => li.firstElementChild?.textContent);
  const items = (e: Editor) => (e.getJSON() as J).content?.[0]?.content?.length;
  const snapshot = (e: Editor) => JSON.stringify((e.getJSON() as J).content?.[0]);

  it("first Backspace at the start of a non-empty item leaves the doc unchanged and highlights the marker", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 0);
    const before = snapshot(e);
    key(e, "Backspace");
    expect(snapshot(e)).toBe(before);
    expect(armed(e)).toEqual(["two"]);
  });
  it("second Backspace does the normal thing and clears the highlight", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 0);
    const before = snapshot(e);
    key(e, "Backspace");
    key(e, "Backspace");
    expect(snapshot(e)).not.toBe(before);
    expect(armed(e)).toEqual([]);
  });
  it("typing a character clears the highlight", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 0);
    key(e, "Backspace");
    e.view.dispatch(e.state.tr.insertText("x"));
    expect(armed(e)).toEqual([]);
  });
  it("moving the caret clears the highlight", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 0);
    key(e, "Backspace");
    at(e, "one", 1);
    expect(armed(e)).toEqual([]);
  });
  it("works on the first item too", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "one", 0);
    const before = snapshot(e);
    key(e, "Backspace");
    expect(armed(e)).toEqual(["one"]);
    expect(snapshot(e)).toBe(before);
  });
  it("Backspace on an empty item acts at once", () => {
    const e = make(ol(item("one"), item(undefined)));
    e.commands.setTextSelection(e.state.doc.content.size - 3);
    const before = items(e);
    key(e, "Backspace");
    expect(armed(e)).toEqual([]);
    expect(items(e)).not.toBe(before);
  });
  it("Backspace at the start of a continuation paragraph is unchanged: no highlight", () => {
    const e = make(ol(item("one", "under")));
    at(e, "under", 0);
    key(e, "Backspace");
    expect(armed(e)).toEqual([]);
  });
  it("Backspace mid-text is unchanged: no highlight", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 2);
    key(e, "Backspace");
    expect(armed(e)).toEqual([]);
  });
  it("losing focus clears the highlight", () => {
    const e = make(ol(item("one"), item("two")));
    at(e, "two", 0);
    key(e, "Backspace");
    e.view.dispatch(e.state.tr.setMeta("blur", { event: {} }));
    expect(armed(e)).toEqual([]);
  });
});
