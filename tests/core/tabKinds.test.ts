import { describe, expect, it } from "vitest";
import { exactStop, kindAt, kindLetter, MIN_TAB_PX, nextTabKind, parseTabKinds, pruneKinds, splitLead, tabWidth, withKind } from "../../src/core/tabKinds";

describe("tab kinds", () => {
  it("cycles left, center, right, decimal, split, then back to left", () => {
    expect(nextTabKind("left")).toBe("center");
    expect(nextTabKind("center")).toBe("right");
    expect(nextTabKind("right")).toBe("decimal");
    expect(nextTabKind("decimal")).toBe("split");
    expect(nextTabKind("split")).toBe("left");
  });

  it("stores and labels the split kind", () => {
    expect(kindLetter("split")).toBe("S");
    expect(parseTabKinds({ "36": "split" })).toEqual({ "36": "split" });
    expect(withKind({}, 36, "split")).toEqual({ "36": "split" });
  });

  it("a split tab has no width of its own; the label's spacer does the work", () => {
    expect(tabWidth("split", 50, 100, { width: 20, beforeDecimal: null })).toBe(0);
  });

  it("splitLead is how far the label must move to end on the stop", () => {
    expect(splitLead(60, 100)).toBe(40);
    expect(splitLead(120, 100)).toBe(0);
    expect(splitLead(Number.NaN, 100)).toBe(0);
  });

  it("sizes a tab so the text lands on the stop by kind", () => {
    const after = { width: 30, beforeDecimal: 20 };
    expect(tabWidth("left", 0, 100, after)).toBe(100);
    expect(tabWidth("center", 0, 100, after)).toBe(85);
    expect(tabWidth("right", 0, 100, after)).toBe(70);
    expect(tabWidth("decimal", 0, 100, after)).toBe(80);
  });

  it("ends decimal text at the stop when it has no decimal point", () => {
    expect(tabWidth("decimal", 0, 100, { width: 30, beforeDecimal: null })).toBe(70);
  });

  it("never goes below the minimum width when the text is wider than the room", () => {
    expect(tabWidth("right", 90, 100, { width: 50, beforeDecimal: null })).toBe(MIN_TAB_PX);
    expect(tabWidth("left", 120, 100, { width: 5, beforeDecimal: null })).toBe(MIN_TAB_PX);
  });

  it("a left tab ends exactly on its stop, even when the text stops a hair short of it", () => {
    expect(tabWidth("left", 97.5, 100, { width: 5, beforeDecimal: null })).toBe(2.5);
    expect(tabWidth("left", 99.9, 100, { width: 5, beforeDecimal: null })).toBeCloseTo(0.1, 5);
  });

  it("returns the minimum width for non-finite input", () => {
    expect(tabWidth("right", Number.NaN, 100, { width: 30, beforeDecimal: null })).toBe(MIN_TAB_PX);
    expect(tabWidth("decimal", 0, 100, { width: Infinity, beforeDecimal: null })).toBe(MIN_TAB_PX);
  });

  it("reads kinds from JSON text or an object, and drops anything invalid", () => {
    expect(parseTabKinds('{"96":"decimal"}')).toEqual({ "96": "decimal" });
    expect(parseTabKinds({ "96": "right", "144": "center" })).toEqual({ "96": "right", "144": "center" });
    for (const bad of ["not json", '{"96":"bogus"}', '["decimal"]', null, 42, '{"96":"left"}', undefined]) {
      expect(parseTabKinds(bad), String(bad)).toEqual({});
    }
    expect(parseTabKinds('{"96":"decimal","144":"bogus"}')).toEqual({ "96": "decimal" });
  });

  it("sets a kind, and left removes it", () => {
    const k = withKind({}, 96, "decimal");
    expect(k).toEqual({ "96": "decimal" });
    expect(withKind(k, 96, "left")).toEqual({});
    expect(k).toEqual({ "96": "decimal" });
  });

  it("drops kinds for stops a line does not have", () => {
    expect(pruneKinds({ "96": "right", "144": "center" }, [96])).toEqual({ "96": "right" });
  });

  it("treats a missing kind as left", () => {
    expect(kindAt(undefined, 96)).toBe("left");
    expect(kindAt({ "96": "center" }, 96)).toBe("center");
    expect(kindAt({ "96": "center" }, 144)).toBe("left");
  });

  it("rounds an exact stop to a whole px", () => {
    expect(exactStop(130.4, 624)).toBe(130);
    expect(exactStop(130.6, 624)).toBe(131);
  });

  it("rejects exact stops out of range", () => {
    for (const px of [0, -5, 625, NaN, Infinity]) expect(exactStop(px, 624)).toBeNull();
    expect(exactStop(624, 624)).toBe(624);
  });

  it("gives every kind one letter", () => {
    expect(kindLetter("left")).toBe("L");
    expect(kindLetter("center")).toBe("C");
    expect(kindLetter("right")).toBe("R");
    expect(kindLetter("decimal")).toBe("D");
  });
});
