import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const make = (content?: object) => (editor = new Editor({
  element: document.createElement("div"),
  extensions: noteExtensions({ onJump: () => {}, labelOf: (p) => String(p) }),
  content,
}));

describe("highlightQuote node", () => {
  it("is inserted at the cursor with its attributes", () => {
    const e = make();
    e.commands.insertHighlightQuote({ highlightId: "h1", text: "cristae", page: 42 });
    expect(JSON.stringify(e.getJSON())).toContain('"highlightId":"h1"');
  });
  it("round-trips through JSON", () => {
    const content = { type: "doc", content: [{ type: "highlightQuote", attrs: { highlightId: "h1", text: "x", page: 3, bookId: null } }] };
    const e = make(content);
    expect(e.getJSON().content?.[0]).toEqual(content.content[0]);
  });
  it("keeps the book id when inserted and when round-tripped", () => {
    const e = make();
    e.commands.insertHighlightQuote({ highlightId: "h1", text: "x", page: 3, bookId: "b1" });
    const json = e.getJSON();
    expect(json.content?.[0].attrs?.bookId).toBe("b1");
    e.commands.setContent(json);
    expect(e.getJSON()).toEqual(json);
  });
  it("defaults the book id to null for older quotes", () => {
    const e = make({ type: "doc", content: [{ type: "highlightQuote", attrs: { highlightId: "h1", text: "x", page: 3 } }] });
    expect(e.getJSON().content?.[0].attrs?.bookId).toBeNull();
  });
  it("shows a page pill only while the highlight still exists", () => {
    const e = make({ type: "doc", content: [
      { type: "highlightQuote", attrs: { highlightId: "h1", text: "x", page: 3 } },
      { type: "highlightQuote", attrs: { highlightId: null, text: "y", page: 3 } },
    ] });
    expect(e.view.dom.querySelectorAll(".quote-pill")).toHaveLength(1);
  });
});
