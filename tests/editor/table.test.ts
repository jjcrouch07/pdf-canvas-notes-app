import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { toolbarState } from "../../src/editor/toolbarState";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const make = (content?: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: content ?? { type: "doc", content: [para("")] } }));
const table = (e: Editor): JSONContent => e.getJSON().content!.find((n) => n.type === "table")!;
const shape = (e: Editor): [number, number] => { const t = table(e); return [t.content!.length, t.content![0].content!.length]; };

describe("tables", () => {
  it("inserts 3 x 3 with a header row", () => {
    const e = make();
    e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true });
    expect(shape(e)).toEqual([3, 3]);
    expect(table(e).content![0].content!.every((c) => c.type === "tableHeader")).toBe(true);
    expect(table(e).content![1].content!.every((c) => c.type === "tableCell")).toBe(true);
  });
  it("round-trips through JSON", () => {
    const e = make();
    e.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true });
    const again = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: e.getJSON() });
    expect(again.getJSON()).toEqual(e.getJSON());
    again.destroy();
  });
  it("adds and deletes rows and columns, and deletes the table", () => {
    const e = make();
    e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true });
    e.commands.addRowAfter(); expect(shape(e)).toEqual([4, 3]);
    e.commands.addColumnAfter(); expect(shape(e)).toEqual([4, 4]);
    e.commands.deleteRow(); expect(shape(e)).toEqual([3, 4]);
    e.commands.deleteColumn(); expect(shape(e)).toEqual([3, 3]);
    e.commands.deleteTable(); expect(e.getJSON().content!.some((n) => n.type === "table")).toBe(false);
  });
  it("knows when the caret is in a table", () => {
    const e = make({ type: "doc", content: [para("before"), para("")] });
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    e.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true });
    expect(toolbarState(e).inTable).toBe(true);
    e.commands.setTextSelection(2);
    expect(toolbarState(e).inTable).toBe(false);
  });
  it("a note with no table loads unchanged", () => {
    const doc: JSONContent = { type: "doc", content: [para("plain")] };
    const e = make(doc);
    expect(e.getJSON().content).toEqual([expect.objectContaining({ type: "paragraph" })]);
  });
});
