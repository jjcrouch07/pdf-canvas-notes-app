import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { defaultBoxPosition } from "../../src/editor/noteBox";
import { tabBlocks } from "../../src/editor/tabRuns";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const box = (attrs: Record<string, unknown> = {}): JSONContent => ({ type: "noteBox", attrs: { x: 10, y: 20, w: 200, h: 80, text: "hi", ...attrs } });
const make = (content: JSONContent[]): Editor => {
  const host = document.createElement("div");
  document.body.append(host);
  return (editor = new Editor({ element: host, extensions: noteExtensions(), content: { type: "doc", content } }));
};
const kinds = (e: Editor): string[] => e.state.doc.children.map((n) => n.type.name);
const boxPos = (e: Editor): number => { let p = -1; e.state.doc.forEach((n, o) => { if (n.type.name === "noteBox" && p < 0) p = o; }); return p; };

describe("note text box node", () => {
  it("insertNoteBox puts a box after the caret's block and leaves the text alone", () => {
    const e = make([para("one"), para("two")]);
    e.commands.setTextSelection(2);
    expect(e.commands.insertNoteBox({ x: 30, y: 40 })).toBe(true);
    expect(kinds(e)).toEqual(["paragraph", "noteBox", "paragraph"]);
    expect(e.state.doc.child(1).attrs).toMatchObject({ x: 30, y: 40, text: "" });
    expect(e.state.doc.child(0).textContent).toBe("one");
    expect(e.state.doc.child(2).textContent).toBe("two");
  });

  it("a box inserted after the last block is followed by an empty paragraph, so the caret still has a place", () => {
    const e = make([para("only")]);
    e.commands.setTextSelection(2);
    e.commands.insertNoteBox({ x: 0, y: 0 });
    expect(kinds(e)).toEqual(["paragraph", "noteBox", "paragraph"]);
    expect(e.state.doc.lastChild?.textContent).toBe("");
  });

  it("the box is clamped to the page when inserted", () => {
    const e = make([para("x")]);
    e.commands.setTextSelection(1);
    e.commands.insertNoteBox({ x: -9999, y: -50 });
    const a = e.state.doc.child(1).attrs;
    expect(a.x).toBeGreaterThanOrEqual(-96);
    expect(a.y).toBe(0);
  });

  it("round trips through JSON with position, size and text", () => {
    const e = make([para("a"), box({ x: 5, y: 6, w: 150, h: 60, text: "kept" })]);
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(again.getJSON()).toEqual(e.getJSON());
    expect(again.state.doc.child(1).attrs).toMatchObject({ x: 5, y: 6, w: 150, h: 60, text: "kept" });
    again.destroy();
  });

  it("updateNoteBox changes attrs and clamps them; undo restores", () => {
    const e = make([para("a"), box()]);
    const pos = boxPos(e);
    e.commands.updateNoteBox(pos, { x: 50, w: 10 });
    expect(e.state.doc.child(1).attrs).toMatchObject({ x: 50, w: 80 });
    e.commands.undo();
    expect(e.state.doc.child(1).attrs).toMatchObject({ x: 10, w: 200 });
  });

  it("removeNoteBox removes it; undo brings it back with its text", () => {
    const e = make([para("a"), box({ text: "mine" })]);
    e.commands.removeNoteBox(boxPos(e));
    expect(kinds(e)).not.toContain("noteBox");
    e.commands.undo();
    expect(e.state.doc.child(1).attrs.text).toBe("mine");
  });

  it("renders a textarea with the text, and typing saves it into the note", () => {
    const e = make([para("a"), box({ text: "start" })]);
    const ta = e.view.dom.querySelector<HTMLTextAreaElement>(".note-box textarea");
    expect(ta?.value).toBe("start");
    ta!.value = "changed";
    ta!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(e.state.doc.child(1).attrs.text).toBe("changed");
  });

  it("the delete button removes the box", () => {
    const e = make([para("a"), box()]);
    e.view.dom.querySelector<HTMLButtonElement>(".note-box .nb-del")!.click();
    expect(kinds(e)).not.toContain("noteBox");
  });

  it("a box between paragraphs does not disturb tab stop lines or the toolbar state", () => {
    const stops = { tabStops: [36, 120] };
    const e = make([{ type: "paragraph", attrs: stops, content: [{ type: "text", text: "a" }] }, box(), { type: "paragraph", attrs: stops, content: [{ type: "text", text: "b" }] }]);
    expect(tabBlocks(e.state.doc).map((b) => b.stops)).toEqual([[36, 120], [36, 120]]);
    e.commands.setTextSelection(2);
    expect(toolbarState(e).tabStops).toEqual([36, 120]);
  });

  it("text typed in the page never lands inside a box", () => {
    const e = make([para("a"), box({ text: "box text" })]);
    e.commands.setTextSelection(2);
    e.commands.insertContent("Z");
    expect(e.state.doc.child(0).textContent).toBe("aZ");
    expect(e.state.doc.child(1).attrs.text).toBe("box text");
  });

  it("defaultBoxPosition gives finite numbers against the right edge even where nothing has layout", () => {
    const e = make([para("a")]);
    e.commands.setTextSelection(1);
    const p = defaultBoxPosition(e);
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    expect(p.x).toBeGreaterThan(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
  });
});
