import { Editor, type JSONContent } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { stopFromClick } from "../../src/editor/optionClickStop";
import { tabBlocks } from "../../src/editor/tabRuns";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const make = (content: JSONContent): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content }));

/**
 * A view with no layout: the click lands nearest the gap at `pos`; `gaps` gives each gap's left edge (`left` for any other);
 * the editor box starts at `rootLeft`, `shown` px wide for `layout` px of layout (zoom = shown / layout). `offset` is the
 * gap's offset in its line and `size` the line's length.
 */
const fakeView = (o: { pos: number | null; left: number; rootLeft: number; shown?: number; layout?: number; gaps?: Record<number, number>; offset?: number; size?: number }): EditorView =>
  ({
    posAtCoords: () => (o.pos === null ? null : { pos: o.pos, inside: -1 }),
    coordsAtPos: (p: number) => ({ left: o.gaps?.[p] ?? o.left, right: o.left, top: 0, bottom: 10 }),
    state: { doc: { resolve: () => ({ parentOffset: o.offset ?? 1, parent: { content: { size: o.size ?? 10 } } }) } },
    dom: { getBoundingClientRect: () => ({ left: o.rootLeft, width: o.shown ?? 600 }), offsetWidth: o.layout ?? 600 },
  }) as unknown as EditorView;

/** Run the editor's mousedown handlers the way ProseMirror does, with no layout and a stubbed click position. */
function mousedown(e: Editor, init: MouseEventInit, left = 230): MouseEvent {
  const view = e.view as unknown as { posAtCoords: unknown; coordsAtPos: unknown };
  view.posAtCoords = () => ({ pos: 2, inside: -1 });
  view.coordsAtPos = () => ({ left, right: left, top: 0, bottom: 10 });
  e.view.dom.getBoundingClientRect = () => ({ left: 100, width: 600 }) as DOMRect;
  const ev = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, ...init });
  e.view.someProp("handleDOMEvents", (h) => h.mousedown?.(e.view, ev));
  return ev;
}

describe("stopFromClick", () => {
  it("returns the left edge of the nearest character", () => {
    expect(stopFromClick(fakeView({ pos: 3, left: 230, rootLeft: 100 }), 235, 0, 624)).toBe(130);
  });
  it("divides out zoom", () => {
    expect(stopFromClick(fakeView({ pos: 3, left: 360, rootLeft: 100, shown: 1200, layout: 600 }), 365, 0, 624)).toBe(130);
  });
  it("uses the left edge of the character under the pointer, even on its right half", () => {
    // The nearest gap is 3 (left 230), but the pointer (225) is over the character between gaps 2 (left 210) and 3.
    expect(stopFromClick(fakeView({ pos: 3, left: 230, gaps: { 2: 210, 3: 230 }, rootLeft: 100 }), 225, 0, 624)).toBe(110);
  });
  it("uses the gap itself when the pointer is at or right of it", () => {
    expect(stopFromClick(fakeView({ pos: 2, left: 210, gaps: { 2: 210, 3: 230 }, rootLeft: 100 }), 214, 0, 624)).toBe(110);
  });
  it("uses the first gap for a click left of the first character of a line", () => {
    expect(stopFromClick(fakeView({ pos: 3, left: 230, gaps: { 2: 210, 3: 230 }, rootLeft: 100, offset: 0 }), 225, 0, 624)).toBe(130);
  });
  it("returns null for a click in empty space beyond the end of the line", () => {
    expect(stopFromClick(fakeView({ pos: 3, left: 230, rootLeft: 100, offset: 4, size: 4 }), 400, 0, 624)).toBeNull();
  });
  it("returns null when the click is outside the text", () => {
    expect(stopFromClick(fakeView({ pos: 3, left: 800, rootLeft: 100 }), 0, 0, 624)).toBeNull();
    expect(stopFromClick(fakeView({ pos: 3, left: 90, rootLeft: 100 }), 0, 0, 624)).toBeNull();
    expect(stopFromClick(fakeView({ pos: null, left: 230, rootLeft: 100 }), 0, 0, 624)).toBeNull();
  });
});

describe("Option-click stop", () => {
  it("adds a stop to the selected line and keeps the selection", () => {
    const e = make({ type: "doc", content: [para("1100"), para("C22")] });
    e.commands.setTextSelection(8);
    const before = e.state.selection.from;
    const ev = mousedown(e, { altKey: true });
    expect(ev.defaultPrevented).toBe(true);
    expect(tabBlocks(e.state.doc).map((b) => b.stops)).toEqual([[], [130]]);
    expect(e.state.selection.from).toBe(before);
  });
  it("does nothing without Option", () => {
    const e = make({ type: "doc", content: [para("C22")] });
    e.commands.setTextSelection(2);
    const ev = mousedown(e, {});
    expect(ev.defaultPrevented).toBe(false);
    expect(tabBlocks(e.state.doc)[0].stops).toEqual([]);
  });
  it("adds no stop when the caret is in a table cell", () => {
    const cell: JSONContent = { type: "noteCell", attrs: { w: 624 }, content: [para("x")] };
    const e = make({ type: "doc", content: [{ type: "noteTable", content: [{ type: "noteRow", content: [cell] }] }] });
    e.commands.setTextSelection(4);
    mousedown(e, { altKey: true });
    expect(tabBlocks(e.state.doc).every((b) => b.stops.length === 0)).toBe(true);
  });
});
