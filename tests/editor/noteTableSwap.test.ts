import { Editor, type JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { cellPosIn } from "../../src/editor/noteTable/selection";
import { swapDrag } from "../../src/editor/noteTable/swap";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; swapDrag.hit.current = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text: string, extra: Record<string, unknown> = {}): JSONContent => ({ type: "noteCell", attrs: { w, ...extra }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const table = (...rows: JSONContent[]): JSONContent => ({ type: "noteTable", content: rows });
const make = (...tables: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content: tables } }));
const tableNode = (e: Editor, n = 0): PMNode => e.state.doc.child(n);
const at = (e: Editor, r: number, i: number, n = 0): number => cellPosIn(tableNode(e, n), n === 0 ? 0 : e.state.doc.child(0).nodeSize, r, i);
const cellAt = (e: Editor, r: number, i: number): PMNode => tableNode(e).child(r).child(i);
const text = (e: Editor, r: number, i: number): string => cellAt(e, r, i).textContent;
const attrs = (e: Editor): unknown[][] => tableNode(e).children.map((r) => r.children.map((c) => c.attrs));
const tableEl = (e: Editor): HTMLElement => e.view.dom.querySelector(".note-table") as HTMLElement;
const cellEls = (e: Editor): HTMLElement[] => Array.from(tableEl(e).querySelectorAll<HTMLElement>(".nt-cell"));
const handle = (e: Editor): HTMLElement => tableEl(e).querySelector(".nt-swap") as HTMLElement;
const ptr = (type: string, init: MouseEventInit & { target?: EventTarget } = {}): void => {
  (init.target ?? document).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
};
const hover = (el: HTMLElement): void => ptr("mouseover", { target: el });
const down = (e: Editor): void => ptr("pointerdown", { target: handle(e) });
const move = (): void => ptr("pointermove");
const up = (): void => ptr("pointerup");
const esc = (): void => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); };
const grid = (): Editor => make(table(row(cell(312, "one", { fill: "#ff0000", align: "right" }), cell(312, "two", { borders: { t: false, r: true, b: true, l: true } })), row(cell(200, "three"), cell(424, "four", { valign: "bottom" }))));

describe("swapCells", () => {
  it("swapCells exchanges content and keeps widths", () => {
    const e = grid();
    const before = attrs(e);
    expect(e.commands.swapCells(at(e, 0, 0), at(e, 1, 1))).toBe(true);
    expect([text(e, 0, 0), text(e, 0, 1), text(e, 1, 0), text(e, 1, 1)]).toEqual(["four", "two", "three", "one"]);
    expect(attrs(e)).toEqual(before); // widths, spans, align, valign, fill, borders stay with their cells
  });
  it("swapCells works between a spanning and a plain cell", () => {
    const e = make(table(row(cell(200, "tall", { rowspan: 2 }), cell(424, "top")), row(cell(424, "bottom"))));
    expect(e.commands.swapCells(at(e, 0, 0), at(e, 1, 0))).toBe(true);
    expect([text(e, 0, 0), text(e, 0, 1), text(e, 1, 0)]).toEqual(["bottom", "top", "tall"]);
    expect(cellAt(e, 0, 0).attrs.rowspan).toBe(2);
    expect(cellAt(e, 1, 0).attrs.rowspan).toBe(1);
    expect(cellAt(e, 0, 0).attrs.w).toBe(200);
    expect(cellAt(e, 1, 0).attrs.w).toBe(424);
  });
  it("swapCells is one undo step", () => {
    const e = grid();
    let changed = 0;
    e.on("transaction", ({ transaction }) => { if (transaction.docChanged) changed++; });
    expect(e.commands.swapCells(at(e, 0, 1), at(e, 1, 0))).toBe(true);
    expect(changed).toBe(1);
    expect([text(e, 0, 1), text(e, 1, 0)]).toEqual(["three", "two"]);
    e.commands.undo();
    expect([text(e, 0, 0), text(e, 0, 1), text(e, 1, 0), text(e, 1, 1)]).toEqual(["one", "two", "three", "four"]);
  });
  it("puts the caret in the cell that received the dragged cell's content, whichever comes first", () => {
    const e = grid();
    e.commands.swapCells(at(e, 0, 0), at(e, 1, 1)); // a before b
    expect(e.state.selection.$from.parent.textContent).toBe("one");
    expect(e.state.selection.$from.node(e.state.selection.$from.depth - 1)).toBe(cellAt(e, 1, 1));
    e.commands.swapCells(at(e, 1, 1), at(e, 0, 1)); // a after b
    expect(e.state.selection.$from.parent.textContent).toBe("one");
    expect(e.state.selection.$from.node(e.state.selection.$from.depth - 1)).toBe(cellAt(e, 0, 1));
  });
  it("swapCells refuses with a CellRangeSelection of 2+ cells", () => {
    const e = grid();
    e.commands.setCellSelection(at(e, 0, 0), at(e, 0, 1));
    const doc = e.state.doc;
    expect(e.commands.swapCells(at(e, 0, 0), at(e, 1, 0))).toBe(false);
    expect(tableNode(e).eq(doc.child(0))).toBe(true);
  });
  it("swaps while a single-cell range is selected", () => {
    const e = grid();
    e.commands.setCellSelection(at(e, 0, 0), at(e, 0, 0));
    expect(e.commands.swapCells(at(e, 0, 0), at(e, 1, 0))).toBe(true);
  });
  it("refuses the same cell, a position that is not a cell, and cells of different tables", () => {
    const e = make(table(row(cell(312, "a"), cell(312, "b"))), table(row(cell(312, "c"), cell(312, "d"))));
    const doc = e.state.doc;
    const second = e.state.doc.child(0).nodeSize;
    expect(e.commands.swapCells(0, 0)).toBe(false);
    expect(e.commands.swapCells(0, 1)).toBe(false); // 1 is a row, not a cell
    expect(e.commands.swapCells(0, 3)).toBe(false); // inside a cell's paragraph
    expect(e.commands.swapCells(at(e, 0, 0), cellPosIn(e.state.doc.child(1), second, 0, 1))).toBe(false);
    expect(tableNode(e).eq(doc.child(0))).toBe(true);
  });
});

describe("swap handle", () => {
  it("is a button outside the tab order with an accessible name, and sits outside the content DOM", () => {
    const e = grid();
    const h = handle(e) as HTMLButtonElement;
    expect(h.tagName).toBe("BUTTON");
    expect(h.tabIndex).toBe(-1);
    expect(h.getAttribute("aria-label")).toBe("Drag to swap cell");
    expect(tableEl(e).querySelector(".nt-body")!.contains(h)).toBe(false);
  });
  it("shows on the hovered cell, then on the focused cell once the pointer leaves", () => {
    const e = grid();
    e.commands.setTextSelection(at(e, 1, 0) + 2);
    hover(cellEls(e)[3]);
    expect(handle(e).classList.contains("nt-on")).toBe(true);
    expect([handle(e).dataset.row, handle(e).dataset.index]).toEqual(["1", "1"]);
    tableEl(e).dispatchEvent(new MouseEvent("mouseleave"));
    expect([handle(e).dataset.row, handle(e).dataset.index]).toEqual(["1", "0"]);
    expect(handle(e).classList.contains("nt-on")).toBe(true);
  });
  it("is hidden when the caret is outside the table and the pointer is elsewhere", () => {
    const e = make(para("before"), table(row(cell(624, "a"))));
    e.commands.setTextSelection(2);
    e.commands.focus();
    expect(handle(e).classList.contains("nt-on")).toBe(false);
  });
  it("dropping on another cell swaps once, highlighting the target while dragging", () => {
    const e = grid();
    const els = cellEls(e);
    let n = 0;
    hover(els[0]);
    down(e);
    e.on("transaction", ({ transaction }) => { if (transaction.docChanged) n++; });
    swapDrag.hit.current = () => els[3];
    move(); move();
    expect(els[3].classList.contains("nt-swap-target")).toBe(true);
    expect(n).toBe(0); // preview writes nothing
    up();
    expect(n).toBe(1);
    expect(els[3].classList.contains("nt-swap-target")).toBe(false);
    expect([text(e, 0, 0), text(e, 1, 1)]).toEqual(["four", "one"]);
  });
  it("does nothing when released over the origin cell or outside any cell", () => {
    const e = grid();
    const els = cellEls(e);
    const doc = e.state.doc;
    let n = 0;
    e.on("transaction", () => { n++; });
    hover(els[0]); down(e);
    swapDrag.hit.current = () => els[0]; move(); up();
    hover(els[0]); down(e);
    swapDrag.hit.current = () => document.body; move(); up();
    expect(n).toBe(0);
    expect(tableNode(e).eq(doc.child(0))).toBe(true);
  });
  it("Escape cancels with no transaction", () => {
    const e = grid();
    const els = cellEls(e);
    const doc = e.state.doc;
    let n = 0;
    e.on("transaction", () => { n++; });
    hover(els[0]); down(e);
    swapDrag.hit.current = () => els[3]; move();
    esc();
    expect(els[3].classList.contains("nt-swap-target")).toBe(false);
    up();
    expect(n).toBe(0);
    expect(tableNode(e).eq(doc.child(0))).toBe(true);
  });
  it("a second pointerdown during a drag is ignored: the swap is still from the first cell", () => {
    const e = grid();
    const els = cellEls(e);
    hover(els[0]); down(e);
    hover(els[1]); down(e); // ignored
    swapDrag.hit.current = () => els[3]; move(); up();
    expect([text(e, 0, 0), text(e, 0, 1), text(e, 1, 0), text(e, 1, 1)]).toEqual(["four", "two", "three", "one"]);
  });
  it("the release location decides the commit, not the last pointermove target", () => {
    const e = grid();
    const els = cellEls(e);
    hover(els[0]); down(e);
    swapDrag.hit.current = () => els[2]; move();
    swapDrag.hit.current = () => els[3]; up();
    expect([text(e, 0, 0), text(e, 1, 0), text(e, 1, 1)]).toEqual(["four", "three", "one"]);
  });
  it("uses its own active class, leaving the boundary drag's nt-active alone", () => {
    const e = grid();
    const els = cellEls(e);
    hover(els[0]); down(e);
    expect(tableEl(e).classList.contains("nt-swap-active")).toBe(true);
    expect(tableEl(e).classList.contains("nt-active")).toBe(false);
    esc();
    expect(tableEl(e).classList.contains("nt-swap-active")).toBe(false);
    tableEl(e).classList.add("nt-active"); // a boundary drag in progress
    hover(els[0]); down(e); esc();
    expect(tableEl(e).classList.contains("nt-active")).toBe(true);
  });
  it("is hidden while a 2+ cell range is selected, even over a hovered cell, and shown for a single-cell range", () => {
    const e = grid();
    e.commands.setCellSelection(at(e, 0, 0), at(e, 0, 1));
    hover(cellEls(e)[3]);
    expect(handle(e).classList.contains("nt-on")).toBe(false);
    tableEl(e).dispatchEvent(new MouseEvent("mouseleave"));
    expect(handle(e).classList.contains("nt-on")).toBe(false);
    e.commands.setCellSelection(at(e, 0, 0), at(e, 0, 0));
    expect(handle(e).classList.contains("nt-on")).toBe(true);
  });
  it("a document change mid-drag cancels it: the release does not swap stale positions", () => {
    const e = grid();
    const els = cellEls(e);
    hover(els[0]); down(e);
    swapDrag.hit.current = () => els[3]; move();
    e.commands.setCellFill("#00ff00");
    const doc = e.state.doc;
    up();
    expect(tableNode(e).eq(doc.child(0))).toBe(true);
  });
  it("removes every listener it added after release, after Escape and after destroy mid-drag", () => {
    const added: [string, unknown, unknown][] = [];
    const removed: [string, unknown, unknown][] = [];
    const cap = (o: unknown): boolean => (typeof o === "boolean" ? o : !!(o as AddEventListenerOptions | undefined)?.capture);
    const add = document.addEventListener.bind(document);
    const rem = document.removeEventListener.bind(document);
    document.addEventListener = ((t: string, l: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => { added.push([t, l, cap(o)]); add(t, l, o); }) as typeof document.addEventListener;
    document.removeEventListener = ((t: string, l: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => { removed.push([t, l, cap(o)]); rem(t, l, o); }) as typeof document.removeEventListener;
    try {
      const leaked = (): [string, unknown, unknown][] => added.filter((a) => !removed.some((r) => r[0] === a[0] && r[1] === a[1] && r[2] === a[2]));
      const e = grid();
      const els = cellEls(e);
      swapDrag.hit.current = () => els[3];
      hover(els[0]); down(e); move();
      expect(added.length).toBeGreaterThan(0);
      up();
      expect(leaked()).toEqual([]);
      added.length = 0; removed.length = 0;
      hover(els[0]); down(e); move(); esc();
      expect(added.length).toBeGreaterThan(0);
      expect(leaked()).toEqual([]);
      added.length = 0; removed.length = 0;
      hover(els[1]); down(e); move();
      e.destroy(); editor = null;
      expect(added.length).toBeGreaterThan(0);
      expect(leaked()).toEqual([]);
    } finally {
      document.addEventListener = add as typeof document.addEventListener;
      document.removeEventListener = rem as typeof document.removeEventListener;
    }
  });
});
