import { describe, expect, it } from "vitest";
import { WORKSPACE_MIN } from "../../src/layout/constants";
import { DEFAULT_LAYOUT, LAYOUT_KEY, clampLayout, loadLayout, parseLayout, saveLayout, type PaneLayout } from "../../src/layout/layoutState";

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

const custom: PaneLayout = {
  tree: { pinned: false, width: 250 },
  hl: { pinned: true, width: 400 },
  zoomPdf: 1.5,
  zoomNotes: 1.25,
};

describe("loadLayout / saveLayout", () => {
  it("returns the defaults when nothing is saved", () => {
    expect(loadLayout(memory())).toEqual(DEFAULT_LAYOUT);
  });

  it("round-trips a layout", () => {
    const store = memory();
    saveLayout(store, custom);
    expect(store.m.has(LAYOUT_KEY)).toBe(true);
    expect(loadLayout(store)).toEqual(custom);
  });

  it.each(["{", "null", "[]", '{"tree":5}', '"str"', "42", ""])("survives %j", (raw) => {
    expect(loadLayout(memory({ [LAYOUT_KEY]: raw }))).toEqual(DEFAULT_LAYOUT);
  });

  it("swallows a store that throws", () => {
    const bad = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    expect(() => saveLayout(bad, custom)).not.toThrow();
    expect(loadLayout(bad)).toEqual(DEFAULT_LAYOUT);
  });
});

describe("parseLayout", () => {
  it("drops bad fields one by one and keeps valid siblings", () => {
    const l = parseLayout({
      tree: { pinned: true, width: "wide" },
      hl: { pinned: false, width: Infinity },
      zoomPdf: 99,
      zoomNotes: Number.NaN,
    });
    expect(l.tree).toEqual({ pinned: true, width: DEFAULT_LAYOUT.tree.width });
    expect(l.hl).toEqual({ pinned: false, width: DEFAULT_LAYOUT.hl.width });
    expect(l.zoomPdf).toBe(DEFAULT_LAYOUT.zoomPdf);
    expect(l.zoomNotes).toBe(DEFAULT_LAYOUT.zoomNotes);
  });

  it("keeps the valid part of a half-bad layout", () => {
    const l = parseLayout({ tree: { pinned: false, width: 250 }, zoomNotes: "x" });
    expect(l.tree).toEqual({ pinned: false, width: 250 });
    expect(l.zoomNotes).toBe(DEFAULT_LAYOUT.zoomNotes);
  });

  it("ignores a stored pdfWidth", () => {
    expect("pdfWidth" in parseLayout({ pdfWidth: 500 })).toBe(false);
  });

  it("keeps zoomPdf 0 (fit once) but rejects 0 for zoomNotes", () => {
    expect(parseLayout({ zoomPdf: 0 }).zoomPdf).toBe(0);
    expect(parseLayout({ zoomNotes: 0 }).zoomNotes).toBe(DEFAULT_LAYOUT.zoomNotes);
  });

  it("accepts zoom values at the limits", () => {
    expect(parseLayout({ zoomPdf: 0.25, zoomNotes: 2.2 })).toMatchObject({ zoomPdf: 0.25, zoomNotes: 2.2 });
  });
});

describe("clampLayout", () => {
  it("raises widths to the minimums and lowers them to the maximums", () => {
    const high = clampLayout({ ...custom, tree: { pinned: true, width: 5000 }, hl: { pinned: true, width: 5000 } }, 5000);
    expect(high.tree.width).toBe(420);
    expect(high.hl.width).toBe(460);
    const low = clampLayout({ ...custom, tree: { pinned: true, width: 1 }, hl: { pinned: true, width: 1 } }, 5000);
    expect(low.tree.width).toBe(200);
    expect(low.hl.width).toBe(200);
  });

  it("leaves the pinned flags alone", () => {
    const l = clampLayout(custom, 600);
    expect(l.tree.pinned).toBe(false);
    expect(l.hl.pinned).toBe(true);
  });

  it("never leaves the workspace less than WORKSPACE_MIN while it can", () => {
    const wide = { ...DEFAULT_LAYOUT, tree: { pinned: true, width: 360 }, hl: { pinned: true, width: 460 } };
    for (const w of [1000, 1280, 1500]) {
      const l = clampLayout(wide, w);
      expect(w - 16 - l.tree.width - l.hl.width - 24).toBeGreaterThanOrEqual(WORKSPACE_MIN);
    }
    expect(clampLayout(wide, 1000)).toMatchObject({ tree: { width: 340 }, hl: { width: 200 } });
  });

  it("gives both bars the smallest open width when the window is too narrow for the workspace", () => {
    const l = clampLayout({ ...DEFAULT_LAYOUT, tree: { pinned: true, width: 360 }, hl: { pinned: true, width: 460 } }, 700);
    expect(l.tree.width).toBe(200);
    expect(l.hl.width).toBe(200);
  });

  it("counts an unpinned tree as its rail, so the pinned highlights bar keeps its width", () => {
    const l = clampLayout({ ...DEFAULT_LAYOUT, tree: { pinned: false, width: 360 }, hl: { pinned: true, width: 460 } }, 1000);
    expect(l.hl.width).toBe(460);
    expect(l.tree.pinned).toBe(false);
  });
});

import { maxBarWidth } from "../../src/layout/layoutState";

describe("maxBarWidth", () => {
  it("leaves room for the workspace minimum", () => {
    expect(maxBarWidth(1280, 290, 360)).toBe(360);
    expect(maxBarWidth(1280, 360, 460)).toBe(1280 - 16 - 360 - 24 - 420);
  });

  it("never goes below the smallest open width", () => {
    expect(maxBarWidth(700, 290, 460)).toBe(200);
  });

  it("is the plain maximum when the container width is unusable", () => {
    expect(maxBarWidth(Number.NaN, 290, 460)).toBe(460);
    expect(maxBarWidth(0, 290, 460)).toBe(460);
  });
});
