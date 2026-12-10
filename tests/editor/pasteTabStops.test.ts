import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tabBlocks } from "../../src/editor/tabRuns";

// jsdom has no ClipboardEvent; ProseMirror only needs an event object to hand to its paste hooks.
Object.assign(globalThis, { ClipboardEvent: class extends Event {} });

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "paragraph", attrs, content: t ? [{ type: "text", text: t }] : [] });
const make = (content: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content } }));
const stopsOf = (e: Editor) => tabBlocks(e.state.doc).map((b) => ({ stops: b.stops, kinds: b.kinds }));
const html = (attrs: string, text: string) => `<p ${attrs}>${text}</p>`;

describe("pasting keeps tab stops", () => {
  it("pasting whole paragraphs into an empty line keeps their stops and kinds", () => {
    const e = make([para("")]);
    e.commands.setTextSelection(1);
    e.view.pasteHTML(html('data-tab-stops="[36,120]" data-tab-kinds=\'{"36":"center"}\'', "C22") + html('data-tab-stops="[36,120]"', "next"));
    expect(stopsOf(e)).toEqual([
      { stops: [36, 120], kinds: { "36": "center" } },
      { stops: [36, 120], kinds: {} },
    ]);
  });

  it("pasting part of a line into a paragraph with no stops gives it the pasted stops", () => {
    const e = make([para("start ")]);
    e.commands.setTextSelection(7);
    e.view.pasteHTML(html('data-tab-stops="[72]"', "mid"));
    expect(stopsOf(e)).toEqual([{ stops: [72], kinds: {} }]);
  });

  it("pasting into a paragraph that already has stops keeps the target's stops", () => {
    const e = make([para("start ", { tabStops: [24] })]);
    e.commands.setTextSelection(7);
    e.view.pasteHTML(html('data-tab-stops="[72]"', "mid"));
    expect(stopsOf(e)).toEqual([{ stops: [24], kinds: {} }]);
  });

  it("pasting text that has no stops adds none", () => {
    const e = make([para("start ")]);
    e.commands.setTextSelection(7);
    e.view.pasteHTML("<p>plain</p>");
    expect(stopsOf(e)).toEqual([{ stops: [], kinds: {} }]);
  });

  it("a tab node survives copy and paste", () => {
    const e = make([para("")]);
    e.commands.setTextSelection(1);
    e.view.pasteHTML('<p>a<span data-tab=""></span>b</p>');
    expect(JSON.stringify(e.getJSON())).toContain('"type":"tab"');
    expect(e.state.doc.textBetween(0, e.state.doc.content.size, "|", "\t")).toBe("a\tb");
  });

  it("plain text with a tab character becomes a tab node and adds no stops", () => {
    const e = make([para("")]);
    e.commands.setTextSelection(1);
    e.view.pasteText("a\tb");
    expect(JSON.stringify(e.getJSON())).toContain('"type":"tab"');
    expect(stopsOf(e)).toEqual([{ stops: [], kinds: {} }]);
  });
});
