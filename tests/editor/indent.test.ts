import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { INDENT_PX, MAX_INDENT } from "../../src/editor/indent";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const make = (content?: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content }));
const para = (t: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: t }] });

describe("indent", () => {
  it("steps a paragraph in by 24 px a level and renders it as a left margin", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    for (let i = 0; i < 3; i++) e.commands.indentMore();
    expect(toolbarState(e).indent).toBe(3);
    expect(e.getHTML()).toContain(`margin-left: ${3 * INDENT_PX}px`);
  });
  it("stops at the maximum level", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    for (let i = 0; i < MAX_INDENT + 1; i++) e.commands.indentMore();
    expect(toolbarState(e).indent).toBe(MAX_INDENT);
  });
  it("stops at zero going the other way", () => {
    const e = make({ type: "doc", content: [para("hello")] });
    e.commands.setTextSelection(2);
    e.commands.indentLess();
    expect(toolbarState(e).indent).toBe(0);
  });
  it("nests a list item instead of moving the margin, and lifts it back", () => {
    const li = (t: string): JSONContent => ({ type: "listItem", content: [para(t)] });
    const e = make({ type: "doc", content: [{ type: "bulletList", content: [li("one"), li("two")] }] });
    e.commands.setTextSelection(e.state.doc.content.size - 3);
    e.commands.indentMore();
    const top = e.getJSON().content![0] as JSONContent;
    expect(top.content).toHaveLength(1);
    expect((top.content![0] as JSONContent).content!.some((n: JSONContent) => n.type === "bulletList")).toBe(true);
    expect(toolbarState(e).indent).toBe(0);
    e.commands.indentLess();
    expect(e.getJSON().content![0].content).toHaveLength(2);
  });
});
