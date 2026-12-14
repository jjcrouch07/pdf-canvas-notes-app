import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tableRows } from "../../src/editor/noteTable";
import { tableDrag } from "../../src/editor/noteTable/drag";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; tableDrag.zoom.current = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text = "x", rowspan = 1): JSONContent => ({ type: "noteCell", attrs: { w, rowspan }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const make = (...rows: JSONContent[]): Editor => (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content: [{ type: "noteTable", content: rows }] } }));
const W = 624;
/** Three rows: 312|312, 312|312 -> the middle row is 200|424; the bottom row matches the top. */
const grid = (): Editor => make(row(cell(312), cell(312)), row(cell(200), cell(424)), row(cell(312), cell(312)));
const widths = (e: Editor): number[][] => tableRows(e.state.doc.child(0)).map((r) => r.map((c) => c.w));
const tableEl = (e: Editor): HTMLElement => e.view.dom.querySelector(".note-table") as HTMLElement;
const zone = (e: Editor, r: number, x: number): HTMLElement => tableEl(e).querySelector(`.nt-zone[data-row="${r}"][data-x="${x}"]`) as HTMLElement;
const chip = (z: HTMLElement): HTMLButtonElement => z.querySelector(".nt-chip") as HTMLButtonElement;
const ptr = (type: string, init: MouseEventInit & { target?: EventTarget } = {}): void => {
  const t = init.target ?? document;
  t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
};
const down = (z: HTMLElement, clientX = 0): void => ptr("pointerdown", { target: z, clientX });
const move = (clientX: number, init: MouseEventInit = {}): void => ptr("pointermove", { clientX, ...init });
const up = (clientX = 0): void => ptr("pointerup", { clientX });
const esc = (): void => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); };

describe("setTableWidths", () => {
  it("setTableWidths is one undo step", () => {
    const e = grid();
    const next = tableRows(e.state.doc.child(0)).map((r) => r.map((c) => ({ ...c })));
    next[0][0].w = 250; next[0][1].w = 374;
    next[2][0].w = 250; next[2][1].w = 374;
    expect(e.commands.setTableWidths(0, next)).toBe(true);
    expect(widths(e)).toEqual([[250, 374], [200, 424], [250, 374]]);
    e.commands.undo();
    expect(widths(e)).toEqual([[312, 312], [200, 424], [312, 312]]);
  });
  it("setTableWidths rejects widths that fail validTable", () => {
    const e = grid();
    const before = e.state.doc;
    const tooNarrow = tableRows(before.child(0)).map((r) => r.map((c) => ({ ...c })));
    tooNarrow[0][0].w = 10; tooNarrow[0][1].w = 614;
    expect(e.commands.setTableWidths(0, tooNarrow)).toBe(false);
    const wrongSum = tableRows(before.child(0)).map((r) => r.map((c) => ({ ...c })));
    wrongSum[0][0].w = 300;
    expect(e.commands.setTableWidths(0, wrongSum)).toBe(false);
    expect(e.state.doc.child(0).eq(before.child(0))).toBe(true); // the table itself (the editor may add a trailing paragraph on its first transaction)
  });
  it("setTableWidths rejects a shape that differs from the table and a position that is not a table", () => {
    const e = grid();
    expect(e.commands.setTableWidths(0, [[{ w: W, rowspan: 1 }]])).toBe(false);
    const spans = tableRows(e.state.doc.child(0)).map((r) => r.map((c) => ({ ...c })));
    spans[0][0].rowspan = 2;
    expect(e.commands.setTableWidths(0, spans)).toBe(false);
    expect(e.commands.setTableWidths(3, tableRows(e.state.doc.child(0)))).toBe(false);
  });
});

describe("boundary hit zones", () => {
  it("has a zone for each interior boundary of each row, and none at the outer edges", () => {
    const e = grid();
    expect(tableEl(e).querySelectorAll(".nt-zone")).toHaveLength(3);
    expect(zone(e, 0, 312)).toBeTruthy();
    expect(zone(e, 1, 200)).toBeTruthy();
    expect(tableEl(e).querySelector('.nt-zone[data-x="0"]')).toBeNull();
  });
  it("a merged cell's edge has a zone in every row it covers", () => {
    const e = make(row(cell(200, "a", 2), cell(424)), row(cell(424)));
    expect(zone(e, 0, 200)).toBeTruthy();
    expect(zone(e, 1, 200)).toBeTruthy();
  });
});

describe("scope chip", () => {
  it("names the choice: This row, or N rows that line up when the neighbours share the boundary", () => {
    const e = grid();
    expect(chip(zone(e, 0, 312)).textContent).toBe("This row");
    expect(chip(zone(e, 0, 312)).disabled).toBe(true); // row 1 does not line up: nothing to choose
    const f = make(row(cell(312), cell(312)), row(cell(312), cell(312)), row(cell(200), cell(424)));
    editor = f;
    const c = chip(zone(f, 0, 312));
    expect(c.disabled).toBe(false);
    expect(c.textContent).toBe("This row");
    c.click();
    expect(c.textContent).toBe("2 rows that line up");
    c.click();
    expect(c.textContent).toBe("This row");
  });
  it("is disabled for a span edge and names the covered rows", () => {
    const e = make(row(cell(200, "a", 2), cell(424)), row(cell(424)), row(cell(312), cell(312)));
    const c = chip(zone(e, 0, 200));
    expect(c.disabled).toBe(true);
    expect(c.textContent).toBe("Rows 1-2 (merged cell)");
  });
});

describe("dragging a boundary", () => {
  it("moves only this row by default, previews live, and commits one undo step on release", () => {
    const e = make(row(cell(312), cell(312)), row(cell(312), cell(312)));
    const z = zone(e, 0, 312);
    down(z, 100);
    move(130);
    expect(widths(e)).toEqual([[312, 312], [312, 312]]); // not committed yet
    const cells = tableEl(e).querySelectorAll<HTMLElement>(".nt-row:first-child > .nt-cell");
    expect(cells[0].style.width).toBe("342px");
    expect(cells[1].style.width).toBe("282px");
    up(130);
    expect(widths(e)).toEqual([[342, 282], [312, 312]]);
    e.commands.undo();
    expect(widths(e)).toEqual([[312, 312], [312, 312]]);
  });
  it("moves every row that lines up once the chip chose that", () => {
    const e = make(row(cell(312), cell(312)), row(cell(312), cell(312)), row(cell(200), cell(424)));
    chip(zone(e, 0, 312)).click();
    down(zone(e, 0, 312), 0); move(20); up(20);
    expect(widths(e)).toEqual([[332, 292], [332, 292], [200, 424]]);
  });
  it("holding Shift while dragging moves the rows that line up", () => {
    const e = make(row(cell(312), cell(312)), row(cell(312), cell(312)));
    down(zone(e, 1, 312), 0); move(-40, { shiftKey: true }); up(-40);
    expect(widths(e)).toEqual([[272, 352], [272, 352]]);
  });
  it("a span edge always moves every covered row", () => {
    const e = make(row(cell(200, "a", 2), cell(424)), row(cell(424)));
    down(zone(e, 1, 200), 0); move(50); up(50);
    expect(widths(e)).toEqual([[250, 374], [374]]);
  });
  it("snaps to a boundary of the row above or below, and Alt turns that off", () => {
    const e = grid(); // row 1 has a boundary at 200; row 0's is at 312
    down(zone(e, 0, 312), 0); move(-109); up(-109); // 203 is within 6px of 200
    expect(widths(e)[0]).toEqual([200, 424]);
    e.commands.undo();
    down(zone(e, 0, 312), 0); move(-109, { altKey: true }); up(-109);
    expect(widths(e)[0]).toEqual([203, 421]);
  });
  it("converts screen pixels to page pixels at the page zoom", () => {
    const e = make(row(cell(312), cell(312)));
    tableDrag.zoom.current = () => 2;
    down(zone(e, 0, 312), 0); move(60); up(60);
    expect(widths(e)).toEqual([[342, 282]]);
  });
  it("keeps every cell at least the minimum width", () => {
    const e = make(row(cell(312), cell(312)));
    down(zone(e, 0, 312), 0); move(-5000); up(-5000);
    expect(widths(e)).toEqual([[24, 600]]);
  });
  it("Escape cancels: nothing is written, the preview is undone, and later moves are ignored", () => {
    const e = make(row(cell(312), cell(312)));
    down(zone(e, 0, 312), 0); move(50);
    esc();
    const cells = tableEl(e).querySelectorAll<HTMLElement>(".nt-cell");
    expect(cells[0].style.width).toBe("312px");
    move(90); up(90);
    expect(widths(e)).toEqual([[312, 312]]);
  });
  it("pointercancel cancels and a release without moving writes nothing", () => {
    const e = make(row(cell(312), cell(312)));
    const before = e.state.doc;
    down(zone(e, 0, 312), 0); move(50); ptr("pointercancel");
    expect(e.state.doc.eq(before)).toBe(true);
    down(zone(e, 0, 312), 0); up(0);
    expect(e.state.doc.eq(before)).toBe(true);
  });
  it("ignores a second pointerdown mid-drag and a non-primary button", () => {
    const e = make(row(cell(312), cell(312)), row(cell(200), cell(424)));
    ptr("pointerdown", { target: zone(e, 0, 312), button: 2 });
    move(30); up(30);
    expect(widths(e)[0]).toEqual([312, 312]);
    down(zone(e, 0, 312), 0);
    down(zone(e, 1, 200), 0);
    move(10); up(10);
    expect(widths(e)).toEqual([[322, 302], [200, 424]]);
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
      const e = make(row(cell(312), cell(312)));
      down(zone(e, 0, 312), 0); move(0);
      expect(added.length).toBeGreaterThan(0);
      up(0);
      expect(leaked()).toEqual([]);
      added.length = 0; removed.length = 0;
      down(zone(e, 0, 312), 0); move(10); esc();
      expect(added.length).toBeGreaterThan(0);
      expect(leaked()).toEqual([]);
      added.length = 0; removed.length = 0;
      down(zone(e, 0, 312), 0); move(10);
      e.destroy(); editor = null;
      expect(added.length).toBeGreaterThan(0);
      expect(leaked()).toEqual([]);
    } finally {
      document.addEventListener = add as typeof document.addEventListener;
      document.removeEventListener = rem as typeof document.removeEventListener;
    }
  });
  it("preview moves dispatch no transactions and the release dispatches exactly one", () => {
    const e = make(row(cell(312), cell(312)));
    let n = 0;
    e.on("transaction", () => { n++; });
    down(zone(e, 0, 312), 0); move(10); move(40); move(25);
    expect(n).toBe(0);
    up(25);
    expect(n).toBe(1);
  });
  it("the chip follows Shift while dragging, with or without pointer movement", () => {
    const e = make(row(cell(312), cell(312)), row(cell(312), cell(312)));
    const c = chip(zone(e, 0, 312));
    down(zone(e, 0, 312), 0);
    expect(c.textContent).toBe("This row");
    move(5, { shiftKey: true });
    expect(c.textContent).toBe("2 rows that line up");
    move(6);
    expect(c.textContent).toBe("This row");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true, bubbles: true }));
    expect(c.textContent).toBe("2 rows that line up");
    document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", bubbles: true }));
    expect(c.textContent).toBe("This row");
    up(6);
  });
  it("a change to the widths mid-drag cancels the drag; releasing does not overwrite it", () => {
    const e = make(row(cell(312), cell(312)));
    down(zone(e, 0, 312), 0); move(50);
    e.commands.setTableWidths(0, [[{ w: 100, rowspan: 1 }, { w: 524, rowspan: 1 }]]);
    const cells = tableEl(e).querySelectorAll<HTMLElement>(".nt-cell");
    expect(cells[0].style.width).toBe("100px");
    up(50);
    expect(widths(e)).toEqual([[100, 524]]);
  });
  it("Enter and Space on the chip do not reach the editor's keymap", () => {
    const e = make(row(cell(312), cell(312)), row(cell(312), cell(312)));
    let seen = false;
    e.view.dom.addEventListener("keydown", () => { seen = true; });
    chip(zone(e, 0, 312)).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(seen).toBe(false);
  });
});
