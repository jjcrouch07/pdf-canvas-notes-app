import { describe, expect, it } from "vitest";
import { emptyNotebook } from "../../src/core/notebook";
import { clampRect, dragRect, dropEmptyBoxes, isBox, moveBox, newTextBox, rectFromDrag, setBoxText, DEFAULT_BOX, MIN_BOX } from "../../src/core/textBox";
import type { Highlight, NotebookData } from "../../src/core/types";

const box = (id: string, text: string): Highlight => ({ id, bookId: "b1", page: 2, text, rects: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }], created: 1, color: "teal", box: true });
const plain = (id: string): Highlight => ({ id, bookId: "b1", page: 2, text: "", rects: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }], created: 1 });
const withHl = (...h: Highlight[]): NotebookData => ({ ...emptyNotebook(), highlights: h });

describe("newTextBox", () => {
  it("is a highlight with the rect, empty text, the colour and the box mark", () => {
    const b = newTextBox({ bookId: "b1", page: 4, rect: { x: 0.2, y: 0.3, w: 0.25, h: 0.08 }, color: "pink", now: 7 });
    expect(b).toMatchObject({ bookId: "b1", page: 4, text: "", rects: [{ x: 0.2, y: 0.3, w: 0.25, h: 0.08 }], created: 7, color: "pink", box: true });
    expect(b.id).toMatch(/^h/);
    expect(isBox(b)).toBe(true);
    expect(isBox(plain("x"))).toBe(false);
  });
});

describe("clampRect", () => {
  it("keeps a box inside the page", () => {
    const r = clampRect({ x: 0.95, y: 0.95, w: 0.3, h: 0.3 });
    expect(r.w).toBeCloseTo(0.3); expect(r.h).toBeCloseTo(0.3);
    expect(r.x).toBeCloseTo(0.7); expect(r.y).toBeCloseTo(0.7);
    expect(clampRect({ x: -1, y: -1, w: 0.2, h: 0.1 })).toMatchObject({ x: 0, y: 0 });
  });
  it("never goes below the minimum size or above the page", () => {
    expect(clampRect({ x: 0.5, y: 0.5, w: 0, h: -3 })).toMatchObject({ w: MIN_BOX, h: MIN_BOX });
    expect(clampRect({ x: 0, y: 0, w: 5, h: 5 })).toMatchObject({ w: 1, h: 1 });
  });
});

describe("rectFromDrag", () => {
  it("a click makes a default-size box at the point", () => {
    expect(rectFromDrag({ x: 0.2, y: 0.3 }, { x: 0.2, y: 0.3 })).toEqual({ x: 0.2, y: 0.3, ...DEFAULT_BOX });
  });
  it("a drag makes the box between the two corners, in any direction", () => {
    const r = rectFromDrag({ x: 0.6, y: 0.5 }, { x: 0.2, y: 0.3 });
    expect(r.x).toBeCloseTo(0.2); expect(r.y).toBeCloseTo(0.3); expect(r.w).toBeCloseTo(0.4); expect(r.h).toBeCloseTo(0.2);
  });
});

describe("dragRect", () => {
  const start = { x: 0.2, y: 0.2, w: 0.3, h: 0.1 };
  it("move shifts the box and keeps it on the page", () => {
    expect(dragRect(start, 0.1, 0.1, "move")).toMatchObject({ x: expect.closeTo(0.3), y: expect.closeTo(0.3), w: 0.3, h: 0.1 });
    expect(dragRect(start, 5, 5, "move")).toMatchObject({ x: expect.closeTo(0.7), y: expect.closeTo(0.9) });
  });
  it("resize changes the size from the top left corner and respects the minimum", () => {
    expect(dragRect(start, 0.1, 0.05, "resize")).toMatchObject({ x: 0.2, y: 0.2, w: expect.closeTo(0.4), h: expect.closeTo(0.15) });
    expect(dragRect(start, -5, -5, "resize")).toMatchObject({ w: MIN_BOX, h: MIN_BOX });
  });
});

describe("setBoxText and moveBox", () => {
  it("setBoxText changes only that box", () => {
    const d = withHl(box("a", "one"), box("b", "two"), plain("c"));
    const r = setBoxText(d, "a", "changed");
    expect(r.highlights.map((h) => h.text)).toEqual(["changed", "two", ""]);
    expect(r.highlights[1]).toBe(d.highlights[1]);
  });
  it("setBoxText leaves a plain highlight and an unknown id alone", () => {
    const d = withHl(plain("c"));
    expect(setBoxText(d, "c", "x")).toBe(d);
    expect(setBoxText(d, "zzz", "x")).toBe(d);
  });
  it("moveBox replaces the rect, clamped, for a box only", () => {
    const d = withHl(box("a", "one"), plain("c"));
    expect(moveBox(d, "a", { x: 0.95, y: 0.1, w: 0.2, h: 0.1 }).highlights[0].rects).toEqual([{ x: expect.closeTo(0.8), y: 0.1, w: 0.2, h: 0.1 }]);
    expect(moveBox(d, "c", { x: 0, y: 0, w: 0.5, h: 0.5 })).toBe(d);
  });
});

describe("dropEmptyBoxes", () => {
  it("removes boxes with blank text, except the one being edited, and never a plain highlight", () => {
    const list = [box("a", ""), box("b", "   "), box("c", "keep"), box("d", ""), plain("e")];
    expect(dropEmptyBoxes(list, "d").map((h) => h.id)).toEqual(["c", "d", "e"]);
    expect(dropEmptyBoxes(list, null).map((h) => h.id)).toEqual(["c", "e"]);
  });
});
