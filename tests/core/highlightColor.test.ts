import { describe, expect, it } from "vitest";
import { HL_COLORS, colorOf, colorVar } from "../../src/core/highlight";

describe("colorOf", () => {
  it("reads yellow for a highlight saved before colours existed", () => expect(colorOf({})).toBe("yellow"));
  it("reads yellow for an unknown stored value", () => expect(colorOf({ color: "purple" })).toBe("yellow"));
  it.each(["yellow", "teal", "pink"] as const)("keeps %s", (c) => expect(colorOf({ color: c })).toBe(c));
  it("HL_COLORS lists the three swatches in order", () => expect(HL_COLORS).toEqual(["yellow", "teal", "pink"]));
  it("colorVar maps each colour to its token", () => expect(HL_COLORS.map(colorVar)).toEqual(["var(--hl)", "var(--hl-teal)", "var(--hl-pink)"]));
});
