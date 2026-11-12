import { describe, expect, it } from "vitest";
import { rubberBand, restingWidth, softClamp, springStep, type Spring } from "../../src/layout/motion";

const frames = (s: Spring, n: number, dt = 1 / 60): Spring => {
  let cur = s;
  for (let i = 0; i < n; i++) cur = springStep(cur, dt);
  return cur;
};

describe("springStep", () => {
  it("converges to the target without overshoot", () => {
    let s: Spring = { x: 0, v: 0, t: 100 };
    let max = 0;
    for (let i = 0; i < 120; i++) {
      s = springStep(s, 1 / 60);
      max = Math.max(max, s.x);
    }
    expect(max).toBeLessThanOrEqual(100);
    expect(Math.abs(s.x - 100)).toBeLessThan(0.3);
  });

  it("carries the initial velocity", () => {
    const still = springStep({ x: 0, v: 0, t: 100 }, 1 / 60);
    const flung = springStep({ x: 0, v: 500, t: 100 }, 1 / 60);
    expect(flung.x).toBeGreaterThan(still.x);
  });

  it("stays finite on a very long frame", () => {
    const s = springStep({ x: 0, v: 0, t: 100 }, 1);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Number.isFinite(s.v)).toBe(true);
    // a 1 s frame is clamped to 1/30 s, so it moves no further than a 1/30 s frame
    expect(s.x).toBeCloseTo(springStep({ x: 0, v: 0, t: 100 }, 1 / 30).x, 10);
  });

  it("keeps the target", () => {
    expect(frames({ x: 0, v: 0, t: 42 }, 3).t).toBe(42);
  });
});

describe("softClamp", () => {
  it("is the identity inside the limits", () => {
    expect(softClamp(200, 40, 360)).toBe(200);
    expect(softClamp(40, 40, 360)).toBe(40);
    expect(softClamp(360, 40, 360)).toBe(360);
  });

  it("resists past the maximum", () => {
    const w = softClamp(460, 40, 360);
    expect(w).toBeGreaterThan(360);
    expect(w).toBeLessThan(460);
  });

  it("resists past the minimum", () => {
    const w = softClamp(-60, 40, 360);
    expect(w).toBeLessThan(40);
    expect(w).toBeGreaterThan(-60);
  });
});

describe("rubberBand", () => {
  it("is zero at zero and grows more slowly than its input", () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(100)).toBeGreaterThan(0);
    expect(rubberBand(100)).toBeLessThan(100);
  });
});

describe("restingWidth", () => {
  it("collapses a slow release under 120", () => {
    expect(restingWidth(100, 0, 360)).toBe(40);
  });

  it("a flick toward the edge shuts the bar", () => {
    expect(restingWidth(300, -2000, 360)).toBe(40);
  });

  it("a flick outward keeps it open at no less than the minimum open width", () => {
    expect(restingWidth(100, 2000, 360)).toBeGreaterThanOrEqual(170);
  });

  it("clamps to the maximum", () => {
    expect(restingWidth(500, 0, 360)).toBe(360);
  });

  it("stays open when the projection is exactly 120", () => {
    expect(restingWidth(120, 0, 360)).toBe(170);
  });

  it("a width below the strip collapses to the strip", () => {
    expect(restingWidth(10, 0, 360)).toBe(40);
  });

  it("handles enormous velocities in both directions", () => {
    expect(restingWidth(200, 1e9, 360)).toBe(200);
    expect(restingWidth(200, -1e9, 360)).toBe(40);
  });

  it("keeps a slow release where it was left", () => {
    expect(restingWidth(250, 0, 360)).toBe(250);
  });
});

import { clampVelocity } from "../../src/layout/motion";

describe("clampVelocity", () => {
  it("passes ordinary velocities through", () => {
    expect(clampVelocity(1200)).toBe(1200);
    expect(clampVelocity(-1200)).toBe(-1200);
  });

  it("caps huge velocities at 3000 px/s in both directions", () => {
    expect(clampVelocity(1e6)).toBe(3000);
    expect(clampVelocity(-12000)).toBe(-3000);
  });

  it("turns NaN into zero", () => {
    expect(clampVelocity(Number.NaN)).toBe(0);
  });
});
