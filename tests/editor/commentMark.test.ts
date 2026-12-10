import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { commentAt, commentById, commitComment } from "../../src/editor/commentMark";
import { noteExtensions } from "../../src/editor/extensions";

// jsdom has no ClipboardEvent; ProseMirror only needs an event object to hand to its paste hooks.
Object.assign(globalThis, { ClipboardEvent: class extends Event {} });

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const make = (content: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content } }));
const text = (e: Editor): string => e.state.doc.textBetween(0, e.state.doc.content.size, "|");
const ids = (e: Editor): Set<string> => {
  const out = new Set<string>();
  e.state.doc.descendants((n) => { n.marks.forEach((m) => { if (m.type.name === "comment") out.add(m.attrs.id as string); }); });
  return out;
};
const commentsAt = (e: Editor, pos: number): number => e.state.doc.resolve(pos).marks().filter((m) => m.type.name === "comment").length;

describe("comment mark", () => {
  it("setComment adds a mark over the selection and leaves the text unchanged", () => {
    const e = make([para("let x = 1;")]);
    const before = text(e);
    e.commands.setTextSelection({ from: 5, to: 8 });
    expect(e.commands.setComment({ text: "why x" })).toBe(true);
    expect(text(e)).toBe(before);
    expect(commentAt(e.state, 6)).toMatchObject({ text: "why x", from: 5, to: 8 });
  });

  it("setComment on an empty selection does nothing", () => {
    const e = make([para("let x = 1;")]);
    e.commands.setTextSelection(3);
    expect(e.commands.setComment({ text: "no" })).toBe(false);
    expect(ids(e).size).toBe(0);
  });

  it("commentAt returns null outside the commented text", () => {
    const e = make([para("let x = 1;")]);
    e.commands.setTextSelection({ from: 5, to: 8 });
    e.commands.setComment({ text: "c" });
    expect(commentAt(e.state, 2)).toBeNull();
    expect(commentAt(e.state, 10)).toBeNull();
  });

  it("comment sits with a Highlight mark and a tab node inside the range", () => {
    const e = make([{ type: "paragraph", content: [
      { type: "text", text: "a" }, { type: "tab" },
      { type: "text", text: "b", marks: [{ type: "highlight", attrs: { color: "#5eead4" } }] },
    ] }]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text: "mix" });
    const r = commentAt(e.state, 1);
    expect(r).toMatchObject({ text: "mix", from: 1, to: 4 });
    expect(e.getHTML()).toContain("#5eead4");
  });

  it("a comment across two paragraphs is one range for commentById", () => {
    const e = make([para("first line"), para("second line")]);
    e.commands.setTextSelection({ from: 3, to: 18 });
    e.commands.setComment({ text: "both" });
    expect(ids(e).size).toBe(1);
    const id = [...ids(e)][0];
    const r = commentById(e.state, id);
    expect(r?.text).toBe("both");
    expect(r?.from).toBe(3);
    expect(r?.to).toBe(18);
  });

  it("two adjacent comments with the same text stay two ranges", () => {
    const e = make([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text: "same" });
    e.commands.setTextSelection({ from: 4, to: 7 });
    e.commands.setComment({ text: "same" });
    expect(ids(e).size).toBe(2);
    expect(commentAt(e.state, 2)).toMatchObject({ from: 1, to: 4 });
    expect(commentAt(e.state, 5)).toMatchObject({ from: 4, to: 7 });
  });

  it("setComment over an already commented part replaces it", () => {
    const e = make([para("abcdefgh")]);
    e.commands.setTextSelection({ from: 1, to: 6 });
    e.commands.setComment({ text: "old" });
    e.commands.setTextSelection({ from: 4, to: 8 });
    e.commands.setComment({ text: "new" });
    for (let p = 1; p <= 8; p++) expect(commentsAt(e, p)).toBeLessThanOrEqual(1);
    expect(commentAt(e.state, 5)?.text).toBe("new");
    expect(commentAt(e.state, 2)?.text).toBe("old");
  });

  it("updateComment changes the text; whitespace-only text removes the mark", () => {
    const e = make([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text: "first" });
    const id = [...ids(e)][0];
    e.commands.updateComment(id, "second");
    expect(commentById(e.state, id)?.text).toBe("second");
    e.commands.updateComment(id, "   ");
    expect(commentById(e.state, id)).toBeNull();
    expect(ids(e).size).toBe(0);
  });

  it("removeComment removes it; undo restores it", () => {
    const e = make([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text: "keep" });
    const id = [...ids(e)][0];
    e.commands.removeComment(id);
    expect(commentById(e.state, id)).toBeNull();
    e.commands.undo();
    expect(commentById(e.state, id)?.text).toBe("keep");
  });

  it("deleting all the anchored text leaves no comment", () => {
    const e = make([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text: "gone" });
    const id = [...ids(e)][0];
    e.commands.deleteRange({ from: 1, to: 4 });
    expect(commentById(e.state, id)).toBeNull();
  });

  it("getJSON then setContent round trips text and id", () => {
    const e = make([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text: "saved" });
    const id = [...ids(e)][0];
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(commentById(again.state, id)?.text).toBe("saved");
    expect(again.getJSON()).toEqual(e.getJSON());
    again.destroy();
  });

  it("pasting HTML that carries data-comment drops the mark", () => {
    const e = make([para("")]);
    e.commands.setTextSelection(1);
    e.view.pasteHTML('<p>x<span data-comment data-comment-id="zz" data-comment-text="hi">carried</span></p>');
    expect(text(e)).toContain("carried");
    expect(ids(e).size).toBe(0);
  });
});

describe("adding a comment from the keyboard", () => {
  const withAdd = (content: JSONContent[]): { e: Editor; added: string[] } => {
    const added: string[] = [];
    editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(undefined, undefined, undefined, { onAdd: (id) => added.push(id) }), content: { type: "doc", content } });
    return { e: editor, added };
  };
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const press = (e: Editor): void => {
    e.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "m", keyCode: 77, ctrlKey: !mac, metaKey: mac, altKey: true, bubbles: true, cancelable: true }));
  };

  it("Mod-Alt-m with a selection adds a comment and calls onAdd with its id", () => {
    const { e, added } = withAdd([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    press(e);
    expect(added).toHaveLength(1);
    expect(commentById(e.state, added[0])).toMatchObject({ text: "", from: 1, to: 4 });
  });

  it("Mod-Alt-m with an empty selection does nothing", () => {
    const { e, added } = withAdd([para("abcdef")]);
    e.commands.setTextSelection(3);
    press(e);
    expect(added).toEqual([]);
    expect(ids(e).size).toBe(0);
  });

  it("an empty comment removed on save leaves no mark", () => {
    const { e, added } = withAdd([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    press(e);
    e.commands.updateComment(added[0], "  ");
    expect(ids(e).size).toBe(0);
  });
});

describe("saving a comment from the box", () => {
  const withComment = (text: string): { e: Editor; id: string } => {
    const e = make([para("abcdef")]);
    e.commands.setTextSelection({ from: 1, to: 4 });
    e.commands.setComment({ text });
    return { e, id: [...ids(e)][0] };
  };

  it("saving a new comment that is still empty removes it", () => {
    const { e, id } = withComment("");
    commitComment(e, id, "", false);
    expect(commentById(e.state, id)).toBeNull();
  });

  it("saving changed text updates it", () => {
    const { e, id } = withComment("old");
    commitComment(e, id, "new", false);
    expect(commentById(e.state, id)?.text).toBe("new");
  });

  it("saving unchanged text adds no history step", () => {
    const { e, id } = withComment("same");
    const before = e.state.doc;
    commitComment(e, id, "same", false);
    expect(e.state.doc).toBe(before);
  });

  it("with collapse, the selection ends up after the commented text so typing does not replace it", () => {
    const { e, id } = withComment("note");
    commitComment(e, id, "note", true);
    expect(e.state.selection.empty).toBe(true);
    expect(e.state.selection.from).toBe(4);
    expect(commentById(e.state, id)?.text).toBe("note");
  });
});
