import { describe, expect, it } from "vitest";
import { overflowed } from "../../src/core/tabGuard";

const r = (stop: number) => ({ stop, kind: "right" as const });
const l = (stop: number) => ({ stop, kind: "left" as const });

describe("overflowed", () => {
  it("is false when every tab stays on its stop", () => expect(overflowed([r(100), r(200)], [r(100), r(200)])).toBe(false));
  it("is true when a right tab's segment no longer fits and skips to a later stop", () => expect(overflowed([r(100), r(200)], [r(100), r(300)])).toBe(true));
  it("ignores left tabs, which are meant to move on", () => expect(overflowed([l(100)], [l(200)])).toBe(false));
  it("is false when a tab moved to an earlier stop (text got shorter)", () => expect(overflowed([r(200)], [r(100)])).toBe(false));
  it("is false when the tab count changed (not a plain text edit)", () => expect(overflowed([r(100)], [r(100), r(200)])).toBe(false));
});
