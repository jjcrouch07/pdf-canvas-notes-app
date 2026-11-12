import { describe, expect, it } from "vitest";
import { NOTES_ZOOM_MAX, NOTES_ZOOM_MIN, PDF_ZOOM_MAX, PDF_ZOOM_MIN } from "../../src/layout/constants";
import { ZOOM_STEPS, fitZoom, formatZoom, stepZoom, wheelZoom } from "../../src/layout/zoom";

const PDF = [PDF_ZOOM_MIN, PDF_ZOOM_MAX] as const;
const NOTES = [NOTES_ZOOM_MIN, NOTES_ZOOM_MAX] as const;

describe("ZOOM_STEPS", () => {
  it("are the fifteen steps from 25 to 400 percent", () => {
    expect(ZOOM_STEPS).toEqual([0.25, 0.33, 0.5, 0.6, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]);
  });
});

describe("stepZoom", () => {
  it("goes from 60 up to 75 and down to 50", () => {
    expect(stepZoom(0.6, 1, PDF)).toBe(0.75);
    expect(stepZoom(0.6, -1, PDF)).toBe(0.5);
  });

  it("stops at both PDF limits", () => {
    expect(stepZoom(4, 1, PDF)).toBe(4);
    expect(stepZoom(0.25, -1, PDF)).toBe(0.25);
  });

  it("from between steps goes to the neighbouring step inside the notes limits", () => {
    expect(stepZoom(0.65, 1, NOTES)).toBe(0.75);
    expect(stepZoom(0.65, -1, NOTES)).toBe(0.6);
  });

  it("stops at both notes limits", () => {
    expect(stepZoom(0.6, -1, NOTES)).toBe(0.6);
    expect(stepZoom(2, 1, NOTES)).toBe(2.2);
    expect(stepZoom(2.2, 1, NOTES)).toBe(2.2);
  });
});

describe("wheelZoom", () => {
  it("leaves zoom alone for a zero delta", () => {
    expect(wheelZoom(1.2, 0, PDF)).toBe(1.2);
  });

  it("zooms in for a negative delta and out for a positive one", () => {
    expect(wheelZoom(1, -10, PDF)).toBeGreaterThan(1);
    expect(wheelZoom(1, 10, PDF)).toBeLessThan(1);
  });

  it("caps the effect of one large event so a mouse-wheel notch is not a leap", () => {
    expect(wheelZoom(1, -500, PDF)).toBeCloseTo(wheelZoom(1, -50, PDF), 10);
    expect(wheelZoom(1, 500, PDF)).toBeCloseTo(wheelZoom(1, 50, PDF), 10);
    expect(wheelZoom(1, -100, PDF)).toBeLessThan(2);
  });

  it("clamps to the limits", () => {
    expect(wheelZoom(3.9, -500, PDF)).toBe(4);
    expect(wheelZoom(0.3, 500, PDF)).toBe(0.25);
  });
});

describe("fitZoom", () => {
  it("is the ratio of the space to the page", () => {
    expect(fitZoom(352, 600, PDF)).toBeCloseTo(352 / 600, 10);
  });

  it("clamps to the limits", () => {
    expect(fitZoom(5000, 100, PDF)).toBe(4);
    expect(fitZoom(10, 1000, PDF)).toBe(0.25);
  });

  it.each([
    [0, 600], [-5, 600], [Number.NaN, 600], [Number.POSITIVE_INFINITY, 600],
    [352, 0], [352, -1], [352, Number.NaN], [352, Number.POSITIVE_INFINITY],
  ])("falls back to 100%% for width %s and page %s", (avail, page) => {
    expect(fitZoom(avail, page, PDF)).toBe(1);
  });
});

describe("formatZoom", () => {
  it("rounds to whole percent", () => {
    expect(formatZoom(0.6)).toBe("60%");
    expect(formatZoom(0.333)).toBe("33%");
    expect(formatZoom(2.2)).toBe("220%");
  });
});
