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
  it("1) makes a numbered list with a ) suffix", () => {
    const e = make();
    type(e, "1) ");
    expect(lists(doc(e))[0].type).toBe("orderedList");
    expect(lists(doc(e))[0].attrs).toMatchObject({ listStyle: "decimal", listSuffix: ")", start: 1 });
  });
  it("1. makes a numbered list", () => {
    const e = make();
    type(e, "1. ");
    expect(lists(doc(e))).toHaveLength(1);
    expect(lists(doc(e))[0].type).toBe("orderedList");
    expect(lists(doc(e))[0].attrs).toMatchObject({ listStyle: "decimal", start: 1 });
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

describe("changing the marker on an empty item", () => {
  const item = (t?: string): JSONContent => ({ type: "listItem", content: [t ? { type: "paragraph", content: [{ type: "text", text: t }] } : { type: "paragraph" }] });
  const list = (type: "orderedList" | "bulletList", ...items: JSONContent[]): JSONContent =>
    type === "orderedList" ? { type, attrs: { start: 1, listStyle: "decimal" }, content: items } : { type, content: items };
  /** Puts the cursor in the empty paragraph of the n-th list item (0-based). */
  function cursorInItem(e: Editor, n: number) {
    let i = 0, at = -1;
    e.state.doc.descendants((node, pos) => {
      if (node.type.name === "listItem" && i++ === n) at = pos + 2;
    });
    e.commands.setTextSelection(at);
  }
  const texts = (l: JSONContent) => (l.content ?? []).map((i) => JSON.stringify(i)).join("");

  it("restyles from that item on and leaves the items before it alone", () => {
    const e = make({ type: "doc", content: [list("orderedList", item("a"), item("b"), item(), item("d"))] });
    cursorInItem(e, 2);
    type(e, "A. ");
    const l = lists(doc(e));
    expect(l).toHaveLength(2);
    expect(l[0].attrs).toMatchObject({ listStyle: "decimal" });
    expect(l[0].content).toHaveLength(2);
    expect(l[1].attrs).toMatchObject({ listStyle: "upper-alpha", start: 1 });
    expect(l[1].content).toHaveLength(2); // the empty item and "d"
    expect(texts(l[0])).toContain('"b"');
    expect(texts(l[1])).toContain('"d"');
  });
  it("starts the new run at the typed number", () => {
    const e = make({ type: "doc", content: [list("orderedList", item("a"), item())] });
    cursorInItem(e, 1);
    type(e, "c. ");
    expect(lists(doc(e))[1].attrs).toMatchObject({ listStyle: "lower-alpha", start: 3 });
  });
  it("restyles the whole list when the empty item is the first one", () => {
    const e = make({ type: "doc", content: [list("orderedList", item(), item("b"))] });
    cursorInItem(e, 0);
    type(e, "a. ");
    const l = lists(doc(e));
    expect(l).toHaveLength(1);
    expect(l[0].attrs).toMatchObject({ listStyle: "lower-alpha" });
    expect(l[0].content).toHaveLength(2);
  });
  it("a numbered marker on an empty bullet item starts a numbered list there and keeps the bullets above", () => {
    const e = make({ type: "doc", content: [list("bulletList", item("x"), item())] });
    cursorInItem(e, 1);
    type(e, "1. ");
    const l = lists(doc(e));
    expect(l.map((n) => n.type)).toEqual(["bulletList", "orderedList"]);
    expect(l[0].content).toHaveLength(1);
  });
  it("keeps the cursor in the new run", () => {
    const e = make({ type: "doc", content: [list("orderedList", item("a"), item())] });
    cursorInItem(e, 1);
    type(e, "a. ");
    type(e, "typed");
    const l = lists(doc(e));
    expect(texts(l[1])).toContain("typed");
    expect(texts(l[0])).not.toContain("typed");
  });
  it("a marker typed at the start of an item that already has text restyles that item, keeping its text", () => {
    const e = make();
    type(e, "1. x"); e.commands.setTextSelection(3); type(e, "a. ");
    expect(lists(doc(e))[0].attrs).toMatchObject({ listStyle: "lower-alpha", start: 1 });
    expect(e.state.doc.textContent).toBe("x");
  });
  it("on a later item with text it starts a new run there and leaves the items above alone", () => {
    const e = make({ type: "doc", content: [list("orderedList", item("a"), item("b"), item("c"))] });
    cursorInItem(e, 1);
    type(e, "2. ");
    const l = lists(doc(e));
    expect(l).toHaveLength(2);
    expect(l[0].attrs).toMatchObject({ listStyle: "decimal", start: 1 });
    expect(l[0].content).toHaveLength(1);
    expect(l[1].attrs).toMatchObject({ listStyle: "decimal", start: 2 });
    expect(l[1].content).toHaveLength(2);
    expect(JSON.stringify(l[1])).toMatch(/b.*c/);
    expect(e.state.doc.textContent).toBe("abc");
  });
  it("a marker typed in the middle of an item's text is left as text", () => {
    const e = make();
    type(e, "1. xy"); e.commands.setTextSelection(4); type(e, "a. ");
    expect(lists(doc(e))[0].attrs).toMatchObject({ listStyle: "decimal" });
    expect(e.state.doc.textContent).toContain("a. ");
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
  it("a second Backspace at the start of an item removes the marker (the first only highlights it)", () => {
    const e = make();
    // Real keydown events: editor.commands.keyboardShortcut drops the meta the first press uses to remember the highlight.
    const press = () => e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true })));
    type(e, "1. hello"); e.commands.setTextSelection(3); press();
    expect(lists(doc(e))).toHaveLength(1);
    press();
    expect(lists(doc(e))).toHaveLength(1); // the item stays in its list; only the marker is hidden
    expect(JSON.stringify(doc(e))).toContain('"noMarker":true');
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

describe("nested list styles follow the level", () => {
  const li = (text: string, nested?: JSONContent): JSONContent => ({
    type: "listItem",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }, ...(nested ? [nested] : [])],
  });
  const ol = (listStyle: string, ...items: JSONContent[]): JSONContent => ({ type: "orderedList", attrs: { listStyle, start: 1 }, content: items });

  it("a new list under II. reuses the lower-alpha style used under I.", () => {
    const e = make({
      type: "doc",
      content: [ol("upper-roman",
        li("Judgment", ol("upper-alpha",
          li("Preparations", ol("upper-roman",
            li("Constructing the Ark", ol("lower-alpha", li("Proportions"), li("Comfort"))),
            li("Explaining the ark"),
          )),
        )),
      )],
    });
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === "Explaining the ark") pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
    key(e, "Enter");
    type(e, "God reveals");
    e.commands.sinkListItem("listItem");
    const json = JSON.stringify(doc(e));
    const idx = json.indexOf("God reveals");
    const before = json.slice(0, idx);
    const lastStyle = [...before.matchAll(/"listStyle":"([a-z-]+)"/g)].pop()?.[1];
    expect(lastStyle).toBe("lower-alpha");
  });
});

describe("typing a marker on a new item after II.", () => {
  const item = (text: string): JSONContent => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  it("2. on a new item under II. starts a decimal run at 2", () => {
    const e = make({
      type: "doc",
      content: [{ type: "orderedList", attrs: { listStyle: "upper-roman", start: 1 }, content: [item("Constructing the Ark"), item("Explaining the ark")] }],
    });
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === "Explaining the ark") pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
    key(e, "Enter");
    type(e, "2. ");
    const tops = lists(doc(e));
    expect(tops.length).toBeGreaterThanOrEqual(2);
    expect(tops[tops.length - 1].attrs).toMatchObject({ listStyle: "decimal", start: 2 });
  });
});

describe("switching a numbered list to bullets", () => {
  const li = (text: string, nested?: JSONContent): JSONContent => ({
    type: "listItem",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }, ...(nested ? [nested] : [])],
  });
  const ol = (listStyle: string, ...items: JSONContent[]): JSONContent => ({ type: "orderedList", attrs: { listStyle, start: 1 }, content: items });
  const depthOf = (e: Editor, text: string): { depth: number; types: string[] } => {
    let out = { depth: -1, types: [] as string[] };
    e.state.doc.descendants((n, p) => {
      if (n.isText && n.text === text) {
        const $p = e.state.doc.resolve(p);
        const types: string[] = [];
        for (let d = 1; d <= $p.depth; d++) { const name = $p.node(d).type.name; if (name === "orderedList" || name === "bulletList") types.push(name); }
        out = { depth: types.length, types };
      }
    });
    return out;
  };
  it("keeps a nested item at its level", () => {
    const e = make({ type: "doc", content: [ol("decimal", li("top", ol("lower-alpha", li("inner one"), li("inner two"))))] });
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === "inner two") pos = p + 1; });
    e.commands.setTextSelection(pos);
    e.commands.toggleBulletList();
    const r = depthOf(e, "inner two");
    expect(r.depth).toBe(2);
    expect(r.types[r.types.length - 1]).toBe("bulletList");
    expect(depthOf(e, "inner one").depth).toBe(2);
    expect(depthOf(e, "top").depth).toBe(1);
  });
  it("turning bullets back into numbers uses the level's style, not decimal", () => {
    const e = make({ type: "doc", content: [ol("decimal", li("top", ol("lower-alpha", li("inner one"), li("inner two"))))] });
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === "inner two") pos = p + 1; });
    e.commands.setTextSelection(pos);
    e.commands.toggleBulletList();
    e.commands.toggleOrderedList();
    const json = JSON.stringify(doc(e));
    const before = json.slice(0, json.indexOf("inner one"));
    expect([...before.matchAll(/"listStyle":"([a-z-]+)"/g)].pop()?.[1]).toBe("lower-alpha");
  });
});

/** A real key press through the view (editor.commands.keyboardShortcut captures the transaction, so events and meta are lost). */
function press(e: Editor, k: string, shiftKey = false) {
  e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true })));
}

describe("Tab after Shift+Tab out of a list", () => {
  const li = (text: string): JSONContent => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  const caretAtEnd = (e: Editor, text: string) => {
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === text) pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
  };
  it("Tab puts the paragraph back into the list it left", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("one"), li("two")] }] });
    caretAtEnd(e, "two");
    press(e, "Tab", true);
    expect(doc(e).content?.slice(0, 2).map((n) => n.type)).toEqual(["orderedList", "paragraph"]);
    press(e, "Tab");
    const j = doc(e);
    expect(j.content?.[0].type).toBe("orderedList");
    expect(j.content?.[0].content).toHaveLength(2);
    expect(j.content?.[1]?.content).toBeUndefined(); // only the trailing empty paragraph is left
    expect(JSON.stringify(j)).not.toContain('"type":"tab"');
  });
  it("from the middle of a list, Tab rejoins the list below so numbering does not restart", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("a"), li("b"), li("c")] }] });
    caretAtEnd(e, "b");
    press(e, "Tab", true);
    expect(doc(e).content?.slice(0, 3).map((n) => n.type)).toEqual(["orderedList", "paragraph", "orderedList"]);
    press(e, "Tab");
    const lists3 = (doc(e).content ?? []).filter((n) => n.type === "orderedList");
    expect(lists3).toHaveLength(1);
    expect(lists3[0].content).toHaveLength(3);
    expect(JSON.stringify(lists3[0])).toMatch(/a.*b.*c/);
  });
  const caretAtStart = (e: Editor, text: string) => {
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === text) pos = p; });
    e.commands.setTextSelection(pos);
  };
  it("after Shift+Tab lifts a middle item, Tab at the line start puts it back as a numbered item", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("a"), li("b"), li("c")] }] });
    caretAtStart(e, "b");
    press(e, "Tab", true);
    expect(doc(e).content?.slice(0, 3).map((n) => n.type)).toEqual(["orderedList", "paragraph", "orderedList"]);
    press(e, "Tab");
    const lists3 = (doc(e).content ?? []).filter((n) => n.type === "orderedList");
    expect(lists3).toHaveLength(1);
    expect(lists3[0].content).toHaveLength(3);
    expect((lists3[0].content?.[1] as JSONContent).content).toHaveLength(1); // a numbered item, not a continuation line under "a"
    expect(JSON.stringify(doc(e))).not.toContain('"type":"tab"');
  });
  it("after Shift+Tab lifts the first item, Tab puts it back at the start of the list below", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("a"), li("b")] }] });
    caretAtStart(e, "a");
    press(e, "Tab", true);
    expect(doc(e).content?.[0].type).toBe("paragraph");
    press(e, "Tab");
    const lists3 = (doc(e).content ?? []).filter((n) => n.type === "orderedList");
    expect(lists3).toHaveLength(1);
    expect(lists3[0].content).toHaveLength(2);
    expect(JSON.stringify(doc(e))).not.toContain('"type":"tab"');
  });
  it("Tab on a list item that cannot nest (nothing above it) stays in the editor instead of moving focus to the buttons", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("a"), li("b")] }] });
    caretAtStart(e, "a");
    const ev = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    const handled = e.view.someProp("handleKeyDown", (f) => f(e.view, ev));
    expect(handled).toBe(true); // an unhandled Tab goes to the browser, which focuses the next button
    expect(doc(e).content?.[0].content).toHaveLength(2); // and the list is unchanged
  });
  it("Tab on the first item of a list that follows another list joins it and nests under that list's last item", () => {
    const bl = (...items: JSONContent[]): JSONContent => ({ type: "bulletList", content: items });
    const e = make({ type: "doc", content: [bl(li("x")), bl(li("y"), li("z"))] });
    caretAtStart(e, "y");
    press(e, "Tab");
    const lists3 = (doc(e).content ?? []).filter((n) => n.type === "bulletList");
    expect(lists3).toHaveLength(1);
    expect(lists3[0].content).toHaveLength(2); // x (with y nested under it) and z
    const xItem = lists3[0].content?.[0] as JSONContent;
    expect(xItem.content?.map((n) => n.type)).toEqual(["paragraph", "bulletList"]);
    expect(JSON.stringify(xItem)).toContain("y");
    expect(JSON.stringify(lists3[0].content?.[1])).toContain("z");
  });
  it("Tab on the first item of a list with nothing above to nest under indents it one more level (invisible placeholder)", () => {
    // Opt > [Phases, Other]: Phases is first in its list and the line above it is not a list
    const e = make({ type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Opt" }] }, { type: "bulletList", content: [li("Phases"), li("Other")] }] }] }] });
    caretAtStart(e, "Phases");
    press(e, "Tab");
    const nested = ((doc(e).content?.[0].content?.[0] as JSONContent).content?.[1] as JSONContent).content as JSONContent[];
    expect(nested).toHaveLength(2); // the placeholder item and Other
    expect((nested[0].attrs as Record<string, unknown>).placeholder).toBe(true);
    expect(JSON.stringify(nested[0])).toContain("Phases");
    expect(e.view.dom.querySelectorAll("li[data-placeholder]")).toHaveLength(1);
    expect(e.state.selection.$from.parent.textContent).toBe("Phases"); // caret stays in its text
    // Shift+Tab takes it back out and the empty placeholder goes away
    press(e, "Tab", true);
    expect(e.view.dom.querySelectorAll("li[data-placeholder]")).toHaveLength(0);
    const back = ((doc(e).content?.[0].content?.[0] as JSONContent).content?.[1] as JSONContent).content as JSONContent[];
    expect(back).toHaveLength(2);
    expect(JSON.stringify(back[0])).toContain("Phases");
  });
  const bl = (...items: JSONContent[]): JSONContent => ({ type: "bulletList", content: items });
  const withSubs = (text: string, ...subs: JSONContent[]): JSONContent => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text }] }, bl(...subs)] });
  const texts = (n: JSONContent): string[] => (n.type === "text" ? [n.text as string] : (n.content ?? []).flatMap(texts));
  /** A real key press with the Control key held (Ctrl+Tab and Ctrl+Shift+Tab move a whole block). */
  const pressCtrl = (e: Editor, k: string, shiftKey = false) => {
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: k, ctrlKey: true, shiftKey, bubbles: true, cancelable: true })));
  };
  const family = () => ({ type: "doc", content: [bl(withSubs("Opt", li("Phases"), withSubs("Mid", li("Test")), li("After")))] });
  const level2Of = (e: Editor) => ((doc(e).content?.[0].content?.[0] as JSONContent).content?.[1] as JSONContent).content as JSONContent[];

  it("Tab moves only the line: its sub-items stay at their level as siblings of it", () => {
    const e = make(family());
    caretAtStart(e, "Mid");
    press(e, "Tab");
    const level2 = level2Of(e);
    expect(level2.map((n) => texts(n)[0])).toEqual(["Phases", "After"]);
    const underPhases = (level2[0].content?.[1] as JSONContent).content as JSONContent[];
    expect(underPhases.map((n) => texts(n).join("|"))).toEqual(["Mid", "Test"]); // Test is Mid's sibling now, not its child
    expect(e.state.selection.$from.parent.textContent).toBe("Mid");
    expect(e.state.selection.$from.parentOffset).toBe(0);
  });
  it("Ctrl+Tab moves the item together with its sub-items", () => {
    const e = make(family());
    caretAtStart(e, "Mid");
    pressCtrl(e, "Tab");
    const underPhases = (level2Of(e)[0].content?.[1] as JSONContent).content as JSONContent[];
    expect(underPhases).toHaveLength(1); // Mid, with Test still under it
    expect(texts(underPhases[0])).toEqual(["Mid", "Test"]);
    expect((underPhases[0].content?.[1] as JSONContent).type).toBe("bulletList");
  });
  it("Tab on a first item that has sub-items: only it indents (placeholder), the sub-items stay at their level", () => {
    const e = make({ type: "doc", content: [bl(withSubs("Opt", withSubs("Phases", li("Test")), li("Other")))] });
    caretAtStart(e, "Phases");
    press(e, "Tab");
    const level2 = level2Of(e);
    expect(level2).toHaveLength(2); // the placeholder and Other
    const inner = (level2[0].content?.[1] as JSONContent).content as JSONContent[];
    expect(inner.map((n) => texts(n).join("|"))).toEqual(["Phases", "Test"]); // siblings, one level in
    expect(e.state.selection.$from.parent.textContent).toBe("Phases");
  });
  it("Ctrl+Tab on a first item with sub-items nests it with them", () => {
    const e = make({ type: "doc", content: [bl(withSubs("Opt", withSubs("Phases", li("Test")), li("Other")))] });
    caretAtStart(e, "Phases");
    pressCtrl(e, "Tab");
    const inner = ((level2Of(e)[0].content?.[1] as JSONContent).content as JSONContent[]);
    expect(inner).toHaveLength(1);
    expect(texts(inner[0])).toEqual(["Phases", "Test"]);
    expect((inner[0].content?.[1] as JSONContent).type).toBe("bulletList"); // Test is still under Phases
  });
  it("Shift+Tab moves only the line out: its sub-items keep their indent, the items after it stay at their level", () => {
    const e = make(family());
    caretAtStart(e, "Mid");
    press(e, "Tab", true);
    const top = (doc(e).content?.[0].content) as JSONContent[];
    expect(top.map((n) => texts(n)[0])).toEqual(["Opt", "Mid"]); // Mid is at Opt's level now
    expect(texts(top[0])).toEqual(["Opt", "Phases"]);
    const midKids = (top[1].content?.[1] as JSONContent).content as JSONContent[]; // what sits one level in under Mid
    expect(midKids).toHaveLength(2);
    expect(midKids[0].attrs?.placeholder).toBe(true); // holds Test, one level deeper than After
    expect(texts(midKids[0])).toEqual(["Test"]);
    expect(texts(midKids[1])).toEqual(["After"]);
    expect(e.state.selection.$from.parent.textContent).toBe("Mid");
  });
  it("Ctrl+Shift+Tab moves the item out together with its sub-items", () => {
    const e = make(family());
    caretAtStart(e, "Mid");
    pressCtrl(e, "Tab", true);
    const top = (doc(e).content?.[0].content) as JSONContent[];
    expect(top.map((n) => texts(n)[0])).toEqual(["Opt", "Mid"]);
    const midKids = (top[1].content?.[1] as JSONContent).content as JSONContent[];
    expect(midKids[0].attrs?.placeholder).toBeFalsy();
    expect(texts(midKids[0])[0]).toBe("Test"); // Test stays Mid's child
  });
  it("Tab on a list item that can nest still nests it", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("a"), li("b")] }] });
    caretAtStart(e, "b");
    press(e, "Tab");
    expect(doc(e).content?.[0].content).toHaveLength(1);
  });
  it("Tab in an ordinary paragraph after a list still inserts a tab when it has text before the caret", () => {
    const e = make({ type: "doc", content: [{ type: "orderedList", attrs: { listStyle: "decimal", start: 1 }, content: [li("one")] }, { type: "paragraph", content: [{ type: "text", text: "plain" }] }] });
    caretAtEnd(e, "plain");
    press(e, "Tab");
    expect(JSON.stringify(doc(e))).toContain('"type":"tab"');
  });
});
