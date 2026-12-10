import { describe, expect, it } from "vitest";
import { BOX_DEFAULT_H, BOX_DEFAULT_W, BOX_MIN_H, BOX_MIN_W, clampBox, moveBox, resizeBox, toPageDelta } from "../../src/core/noteBox";

const bounds = { minX: -90, maxX: 720 };
const box = { x: 100, y: 50, w: 200, h: 80 };

describe("note text box geometry", () => {
  it("defaults are bigger than the minimum", () => {
    expect(BOX_DEFAULT_W).toBeGreaterThan(BOX_MIN_W);
    expect(BOX_DEFAULT_H).toBeGreaterThan(BOX_MIN_H);
  });

  it("clampBox leaves a box that already fits alone", () => {
    expect(clampBox(box, bounds)).toEqual(box);
  });

  it("clampBox keeps the box inside the left and right bounds", () => {
    expect(clampBox({ ...box, x: -500 }, bounds).x).toBe(-90);
    expect(clampBox({ ...box, x: 900 }, bounds).x).toBe(720 - 200);
  });

  it("clampBox never lets a box start above the page top", () => {
    expect(clampBox({ ...box, y: -30 }, bounds).y).toBe(0);
  });

  it("clampBox enforces the minimum size and a width that fits the bounds", () => {
    expect(clampBox({ ...box, w: 5, h: 5 }, bounds)).toMatchObject({ w: BOX_MIN_W, h: BOX_MIN_H });
    expect(clampBox({ ...box, w: 5000 }, bounds).w).toBe(720 - -90);
  });

  it("clampBox turns NaN and infinity into a usable box", () => {
    const r = clampBox({ x: NaN, y: Infinity, w: NaN, h: -Infinity }, bounds);
    for (const v of Object.values(r)) expect(Number.isFinite(v)).toBe(true);
    expect(r.w).toBeGreaterThanOrEqual(BOX_MIN_W);
    expect(r.h).toBeGreaterThanOrEqual(BOX_MIN_H);
  });

  it("moveBox shifts the box and clamps it", () => {
    expect(moveBox(box, 10, 20, bounds)).toEqual({ ...box, x: 110, y: 70 });
    expect(moveBox(box, 10000, -10000, bounds)).toEqual({ ...box, x: 520, y: 0 });
  });

  it("resizeBox pulls the bottom right corner and respects the minimum and the right bound", () => {
    expect(resizeBox(box, 50, 40, bounds)).toEqual({ ...box, w: 250, h: 120 });
    expect(resizeBox(box, -1000, -1000, bounds)).toEqual({ ...box, w: BOX_MIN_W, h: BOX_MIN_H });
    expect(resizeBox(box, 5000, 0, bounds).w).toBe(720 - 100);
  });

  it("toPageDelta divides screen pixels by the page zoom", () => {
    expect(toPageDelta(100, 50, 2)).toEqual({ dx: 50, dy: 25 });
    expect(toPageDelta(100, 50, 0.5)).toEqual({ dx: 200, dy: 100 });
  });

  it("toPageDelta treats a zero or bad zoom as 1", () => {
    expect(toPageDelta(10, 10, 0)).toEqual({ dx: 10, dy: 10 });
    expect(toPageDelta(10, 10, NaN)).toEqual({ dx: 10, dy: 10 });
  });
});
