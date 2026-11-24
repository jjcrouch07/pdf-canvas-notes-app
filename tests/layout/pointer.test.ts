import { describe, expect, it } from "vitest";
import { isTypingTarget, nudge, pointInside } from "../../src/layout/pointer";

const rect = { left: 10, right: 110, top: 20, bottom: 220 };

describe("pointInside", () => {
  it("is true inside and on the edge", () => {
    expect(pointInside(50, 100, rect, 0)).toBe(true);
    expect(pointInside(10, 20, rect, 0)).toBe(true);
  });

  it("is false outside with no margin", () => {
    expect(pointInside(5, 100, rect, 0)).toBe(false);
    expect(pointInside(50, 230, rect, 0)).toBe(false);
  });

  it("honours the margin on every side", () => {
    expect(pointInside(5, 100, rect, 6)).toBe(true);
    expect(pointInside(116, 100, rect, 6)).toBe(true);
    expect(pointInside(50, 14, rect, 6)).toBe(true);
    expect(pointInside(50, 226, rect, 6)).toBe(true);
    expect(pointInside(50, 227, rect, 6)).toBe(false);
  });
});

describe("isTypingTarget", () => {
  it("is true for inputs, textareas, selects and editable content", () => {
    expect(isTypingTarget(document.createElement("input"))).toBe(true);
    expect(isTypingTarget(document.createElement("textarea"))).toBe(true);
    expect(isTypingTarget(document.createElement("select"))).toBe(true);
    const div = document.createElement("div");
    div.setAttribute("contenteditable", "true");
    const child = document.createElement("p");
    div.appendChild(child);
    expect(isTypingTarget(div)).toBe(true);
    expect(isTypingTarget(child)).toBe(true);
  });

  it("is false for buttons, plain elements and null", () => {
    expect(isTypingTarget(document.createElement("button"))).toBe(false);
    expect(isTypingTarget(document.createElement("div"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("nudge", () => {
  it("moves 16 px per arrow press and 48 with Shift", () => {
    expect(nudge("ArrowLeft", false)).toBe(-16);
    expect(nudge("ArrowRight", false)).toBe(16);
    expect(nudge("ArrowLeft", true)).toBe(-48);
    expect(nudge("ArrowRight", true)).toBe(48);
  });

  it("ignores other keys", () => {
    expect(nudge("Enter", false)).toBeNull();
    expect(nudge("a", true)).toBeNull();
  });
});

import { releaseVelocity } from "../../src/layout/pointer";

describe("releaseVelocity", () => {
  it("is zero with fewer than two samples", () => {
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ t: 0, x: 5 }])).toBe(0);
  });

  it("measures steady motion in px per second", () => {
    const s = [0, 10, 20, 30, 40].map((t) => ({ t, x: t * 0.5 }));
    expect(releaseVelocity(s)).toBeCloseTo(500, 5);
  });

  it("is zero when the pointer has been still", () => {
    const s = [{ t: 0, x: 0 }, { t: 10, x: 100 }, { t: 200, x: 100 }, { t: 210, x: 100 }];
    expect(releaseVelocity(s)).toBe(0);
  });

  it("uses only the most recent 90 ms", () => {
    // the first two samples (t=0, t=50) are older than 90 ms before the last one and must not count
    const s = [{ t: 0, x: -500 }, { t: 50, x: 0 }, { t: 150, x: 0 }, { t: 190, x: 40 }];
    expect(releaseVelocity(s)).toBeCloseTo(1000, 5);
  });

  it("falls back to the previous sample when only the last one is recent", () => {
    const s = [{ t: 0, x: 0 }, { t: 500, x: 50 }];
    expect(releaseVelocity(s)).toBeCloseTo(100, 5);
  });

  it("does not divide by zero when timestamps repeat", () => {
    expect(releaseVelocity([{ t: 5, x: 0 }, { t: 5, x: 40 }])).toBe(0);
  });

  it("keeps the sign for leftward motion", () => {
    const s = [{ t: 0, x: 100 }, { t: 20, x: 80 }];
    expect(releaseVelocity(s)).toBeCloseTo(-1000, 5);
  });
});

describe("releaseVelocity after a pause", () => {
  const fast = [{ t: 0, x: 300 }, { t: 16, x: 250 }, { t: 32, x: 200 }];

  it("is zero when the pointer was held still before release", () => {
    expect(releaseVelocity(fast, 90, 32 + 1000)).toBe(0);
  });

  it("keeps the velocity when the release is right after the last move", () => {
    expect(releaseVelocity(fast, 90, 32 + 10)).toBeCloseTo(-3125, 0);
  });

  it("is unchanged when no release time is given", () => {
    expect(releaseVelocity(fast)).toBeCloseTo(-3125, 0);
  });
});
