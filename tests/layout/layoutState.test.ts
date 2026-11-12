import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, LAYOUT_KEY, clampLayout, loadLayout, parseLayout, saveLayout, type PaneLayout } from "../../src/layout/layoutState";

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

const custom: PaneLayout = {
  tree: { pinned: false, width: 250 },
  hl: { pinned: true, width: 400 },
  pdfWidth: 500,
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
      pdfWidth: -5,
      zoomPdf: 99,
      zoomNotes: Number.NaN,
    });
    expect(l.tree).toEqual({ pinned: true, width: DEFAULT_LAYOUT.tree.width });
    expect(l.hl).toEqual({ pinned: false, width: DEFAULT_LAYOUT.hl.width });
    expect(l.pdfWidth).toBe(DEFAULT_LAYOUT.pdfWidth);
    expect(l.zoomPdf).toBe(DEFAULT_LAYOUT.zoomPdf);
    expect(l.zoomNotes).toBe(DEFAULT_LAYOUT.zoomNotes);
  });

  it("keeps the valid part of a half-bad layout", () => {
    const l = parseLayout({ tree: { pinned: false, width: 250 }, pdfWidth: "x" });
    expect(l.tree).toEqual({ pinned: false, width: 250 });
    expect(l.pdfWidth).toBe(DEFAULT_LAYOUT.pdfWidth);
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
    const high = clampLayout({ ...custom, tree: { pinned: true, width: 5000 }, hl: { pinned: true, width: 5000 }, pdfWidth: 1 }, 5000);
    expect(high.tree.width).toBe(360);
    expect(high.hl.width).toBe(460);
    expect(high.pdfWidth).toBe(240);
    const low = clampLayout({ ...custom, tree: { pinned: true, width: 1 }, hl: { pinned: true, width: 1 } }, 5000);
    expect(low.tree.width).toBe(170);
    expect(low.hl.width).toBe(170);
  });

  it("in a narrow window shrinks the PDF but never below 240", () => {
    const l = clampLayout({ ...DEFAULT_LAYOUT, pdfWidth: 600 }, 700);
    expect(l.pdfWidth).toBe(240);
  });

  it("leaves the pinned flags alone", () => {
    const l = clampLayout(custom, 600);
    expect(l.tree.pinned).toBe(false);
    expect(l.hl.pinned).toBe(true);
  });

  it("counts an unpinned bar as the 40 px strip", () => {
    const l = clampLayout({ ...DEFAULT_LAYOUT, tree: { pinned: false, width: 220 }, pdfWidth: 900 }, 1000);
    expect(l.pdfWidth).toBe(1000 - 16 - 40 - 290 - 24 - 260);
  });

  it("keeps the PDF width in a roomy window", () => {
    expect(clampLayout({ ...DEFAULT_LAYOUT, pdfWidth: 380 }, 1500).pdfWidth).toBe(380);
  });

  it("ignores a container width that is not a positive number", () => {
    expect(clampLayout({ ...DEFAULT_LAYOUT, pdfWidth: 900 }, Number.NaN).pdfWidth).toBe(900);
    expect(clampLayout({ ...DEFAULT_LAYOUT, pdfWidth: 900 }, 0).pdfWidth).toBe(900);
  });
});

import { maxPdfWidth } from "../../src/layout/layoutState";

describe("maxPdfWidth", () => {
  it("leaves notes at their minimum", () => {
    expect(maxPdfWidth(1500, 220, 290)).toBe(1500 - 16 - 220 - 290 - 24 - 260);
  });

  it("never goes below the PDF minimum", () => {
    expect(maxPdfWidth(700, 220, 290)).toBe(240);
  });

  it("is unlimited when the container width is unusable", () => {
    expect(maxPdfWidth(Number.NaN, 220, 290)).toBe(Number.POSITIVE_INFINITY);
    expect(maxPdfWidth(0, 220, 290)).toBe(Number.POSITIVE_INFINITY);
  });
});

import { maxBarWidth } from "../../src/layout/layoutState";

describe("maxBarWidth", () => {
  it("leaves room for the PDF minimum and the notes minimum", () => {
    expect(maxBarWidth(1280, 290, 360)).toBe(360);
    expect(maxBarWidth(1280, 360, 460)).toBe(1280 - 16 - 360 - 24 - 240 - 260);
  });

  it("never goes below the smallest open width", () => {
    expect(maxBarWidth(700, 290, 460)).toBe(170);
  });

  it("is the plain maximum when the container width is unusable", () => {
    expect(maxBarWidth(Number.NaN, 290, 460)).toBe(460);
    expect(maxBarWidth(0, 290, 460)).toBe(460);
  });
});
