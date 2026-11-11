import { describe, expect, it } from "vitest";
import { hitTest, mergeRects, newId, pageOfRects, rectsFromClientRects } from "../../src/core/highlight";
import type { Highlight } from "../../src/core/types";

const box = { left: 100, top: 200, width: 400, height: 800 };
const rc = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

describe("mergeRects", () => {
  it("merges touching rects on the same line into one spanning rect", () => {
    const out = mergeRects([{ x: 0.1, y: 0.1, w: 0.2, h: 0.02 }, { x: 0.3, y: 0.1, w: 0.2, h: 0.02 }]);
    expect(out).toHaveLength(1);
    expect(out[0].x).toBeCloseTo(0.1);
    expect(out[0].w).toBeCloseTo(0.4);
  });
  it("keeps rects on different lines separate", () => {
    const out = mergeRects([{ x: 0.1, y: 0.1, w: 0.2, h: 0.02 }, { x: 0.1, y: 0.2, w: 0.2, h: 0.02 }]);
    expect(out).toHaveLength(2);
  });
});

describe("rectsFromClientRects", () => {
  it("converts to fractions of the page box", () => {
    const out = rectsFromClientRects([rc(200, 400, 100, 40)], box);
    expect(out).toEqual([{ x: 0.25, y: 0.25, w: 0.25, h: 0.05 }]);
  });
  it("drops rects thinner than half a pixel", () => {
    expect(rectsFromClientRects([rc(200, 400, 0, 40), rc(200, 400, 100, 0.2)], box)).toEqual([]);
  });
  it("returns nothing for an empty or zero-size page box", () => {
    expect(rectsFromClientRects([], box)).toEqual([]);
    expect(rectsFromClientRects([rc(1, 1, 5, 5)], rc(0, 0, 0, 0))).toEqual([]);
  });
});

describe("pageOfRects", () => {
  const pages = [
    { page: 2, box: rc(100, 200, 400, 800) },
    { page: 3, box: rc(100, 1040, 400, 800) },
  ];
  it("keeps only the rects on the page that holds the first rect", () => {
    const out = pageOfRects([rc(150, 900, 50, 10), rc(150, 1100, 50, 10)], pages);
    expect(out?.page).toBe(2);
    expect(out?.rects).toHaveLength(1);
  });
  it("returns null for no rects or rects outside every page", () => {
    expect(pageOfRects([], pages)).toBeNull();
    expect(pageOfRects([rc(10, 10, 5, 5)], pages)).toBeNull();
  });
});

describe("hitTest", () => {
  const h = (id: string, page: number, created: number): Highlight => ({
    id, bookId: "b1", page, text: id, created, rects: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.05 }],
  });
  it("returns the newest of overlapping highlights", () => {
    expect(hitTest([h("old", 1, 1), h("new", 1, 2)], 1, { x: 0.2, y: 0.12 })?.id).toBe("new");
  });
  it("returns null outside every highlight or on another page", () => {
    expect(hitTest([h("a", 1, 1)], 1, { x: 0.9, y: 0.9 })).toBeNull();
    expect(hitTest([h("a", 1, 1)], 2, { x: 0.2, y: 0.12 })).toBeNull();
  });
});

describe("newId", () => {
  it("is non-empty and unique", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newId()));
    expect(ids.size).toBe(500);
    expect([...ids][0].length).toBeGreaterThan(3);
  });
});
