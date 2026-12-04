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
