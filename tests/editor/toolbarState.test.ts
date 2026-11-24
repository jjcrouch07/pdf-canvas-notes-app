import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { toolbarState } from "../../src/editor/toolbarState";

const make = () => new Editor({ extensions: noteExtensions(), content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "two words" }] }] } });

describe("toolbarState", () => {
  it("reads a live editor", () => {
    const e = make();
    expect(toolbarState(e)).toMatchObject({ bold: false, style: "p", words: 2 });
    e.destroy();
  });
  it("reads strikethrough and undo state", () => {
    const e = make();
    expect(toolbarState(e)).toMatchObject({ strike: false, canUndo: false, canRedo: false });
    e.commands.selectAll();
    e.commands.toggleStrike();
    expect(toolbarState(e)).toMatchObject({ strike: true, canUndo: true });
    e.destroy();
  });
  it("treats a missing editor as empty", () => {
    expect(toolbarState(null)).toMatchObject({ style: "p", words: 0 });
  });
  it("does not throw on a destroyed editor (TipTap keeps handing the old one to selectors)", () => {
    const e = make();
    e.destroy();
    expect(() => toolbarState(e)).not.toThrow();
    expect(toolbarState(e).words).toBe(0);
  });
});
