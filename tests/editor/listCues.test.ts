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

describe("Backspace takes only the marker off; Tab puts it back", () => {
  const noMarker = (e: Editor) => Array.from(e.view.dom.querySelectorAll("li[data-no-marker]")).map((li) => li.firstElementChild?.textContent);
  /** Structure with markers ignored: what is nested in what. */
  const shape = (n: J): unknown => ({ t: n.type, text: n.text, c: n.content?.map(shape) });
  const stripAttr = (e: Editor) => JSON.stringify(shape(e.getJSON() as J));
  const family = () => ol(item("a"), item("b", ol(item("b1"), item("b2"))), item("c"));

  it("the second Backspace hides that item's marker and changes nothing else: sub-items and later items stay put", () => {
    const e = make(family());
    at(e, "b", 0);
    const before = stripAttr(e); // after the first transaction, which adds the editor's trailing empty paragraph
    key(e, "Backspace");
    key(e, "Backspace");
    expect(noMarker(e)).toEqual(["b"]);
    expect(stripAttr(e)).toBe(before); // same nesting, same lists, same order
  });
  it("Backspace on an item that already has no marker is not armed again", () => {
    const e = make(family());
    at(e, "b", 0);
    key(e, "Backspace");
    key(e, "Backspace");
    key(e, "Backspace");
    expect(e.view.dom.querySelectorAll("li.li-marker-armed")).toHaveLength(0);
  });
  it("Tab on a line without a marker puts the marker back, wherever the caret is in its text", () => {
    const e = make(family());
    at(e, "b", 0);
    const before = stripAttr(e);
    key(e, "Backspace");
    key(e, "Backspace");
    at(e, "b", 1);
    key(e, "Tab");
    expect(noMarker(e)).toEqual([]);
    expect(stripAttr(e)).toBe(before);
  });
  it("the marker state is saved with the note and loads back", () => {
    const e = make(family());
    at(e, "b", 0);
    key(e, "Backspace");
    key(e, "Backspace");
    const saved = e.getJSON();
    const e2 = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: saved });
    expect(Array.from(e2.view.dom.querySelectorAll("li[data-no-marker]")).map((li) => li.firstElementChild?.textContent)).toEqual(["b"]);
    e2.destroy();
  });
  it("Backspace on the empty first line of a marker-less item deletes just that line: the rest of the item stays in place", () => {
    const e = make(ol(item("Deadlocks"), item("gone", "T1", "T2", ol(item("W1"), item("W2"))), item("next")));
    at(e, "gone", 0);
    key(e, "Backspace");
    key(e, "Backspace"); // marker off
    // empty the line
    e.view.dispatch(e.state.tr.delete(e.state.selection.from, e.state.selection.from + 4));
    expect(noMarker(e)).toEqual([""]); // the item's first line is now empty
    const before = stripAttr(e);
    key(e, "Backspace");
    expect(noMarker(e)).toEqual(["T1"]); // still marker-less, now starting at T1
    const j = e.getJSON() as J;
    const topItems = j.content![0].content!;
    expect(topItems).toHaveLength(3); // nothing lifted out of the list
    const item2 = topItems[1].content!.map((n) => n.type);
    expect(item2).toEqual(["paragraph", "paragraph", "orderedList"]); // T1, T2, nested list
    expect(stripAttr(e)).not.toBe(before);
  });
  it("Backspace on an empty bullet that has a sibling deletes it: the lines around it stay put and the caret goes to the line above", () => {
    const e = make(ol(item("Opt", ol(item("Phases", ol(item(undefined), item("Test"))), item("after")))));
    // caret in the empty bullet
    let empty = -1;
    e.state.doc.descendants((n, pos) => { if (empty < 0 && n.type.name === "paragraph" && n.content.size === 0 && e.state.doc.resolve(pos).depth >= 5) empty = pos + 1; });
    e.commands.setTextSelection(empty);
    key(e, "Backspace");
    const j = e.getJSON() as J;
    const phases = (j.content![0].content![0].content![1] as J).content![0]; // Opt's nested list, first item
    expect(JSON.stringify(phases)).not.toContain('"paragraph"},'); // no empty line left
    const inner = (phases.content![1] as J).content!;
    expect(inner).toHaveLength(1); // only "Test" is left in Phases' list
    expect(JSON.stringify(inner[0])).toContain("Test");
    expect(JSON.stringify(j)).toContain("after");
    expect(e.state.selection.$from.parent.textContent).toBe("Phases"); // caret at the end of the line above
    expect(e.state.selection.$from.parentOffset).toBe(6);
  });
  it("Backspace on the only item of a list still lifts it out, as before", () => {
    const e = make(ol(item("one"), item("two", ol(item(undefined)))));
    let empty = -1;
    e.state.doc.descendants((n, pos) => { if (empty < 0 && n.type.name === "paragraph" && n.content.size === 0 && e.state.doc.resolve(pos).depth >= 5) empty = pos + 1; });
    e.commands.setTextSelection(empty);
    key(e, "Backspace");
    expect(JSON.stringify(e.getJSON())).not.toContain('"paragraph"},{"type":"orderedList"'); // not stuck: it moved out
    expect(Array.from(e.view.dom.querySelectorAll("li")).length).toBeGreaterThan(0);
  });
  it("Backspace on an empty bullet that holds sub-items deletes it: its sub-items move under the bullet above and keep their indent", () => {
    const e = make(ol(item("Opt", ol(item("Phases"), item(undefined, ol(item("Test"))), item(undefined)))));
    let empty = -1;
    e.state.doc.descendants((n, pos) => { if (empty < 0 && n.type.name === "paragraph" && n.content.size === 0 && e.state.doc.resolve(pos).depth >= 4) empty = pos + 1; });
    e.commands.setTextSelection(empty);
    key(e, "Backspace");
    const j = e.getJSON() as J;
    const level2 = ((j.content![0].content![0].content![1]) as J).content!; // Opt's nested list: its items
    expect(level2).toHaveLength(2); // Phases (now with Test under it) and the last empty bullet
    expect(level2[0].content!.map((n) => n.type)).toEqual(["paragraph", "orderedList"]);
    expect(JSON.stringify(level2[0])).toContain("Test"); // still one level below Phases
    expect(e.state.selection.$from.parent.textContent).toBe("Phases");
    expect(e.state.selection.$from.parentOffset).toBe(6);
  });
});
