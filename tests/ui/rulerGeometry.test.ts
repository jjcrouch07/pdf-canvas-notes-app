import { describe, expect, it } from "vitest";
import { MAX_INDENT } from "../../src/editor/indent";
import { indentToX, inchTicks, rulerLayout, snapTabStop, xToIndent } from "../../src/ui/ribbon/rulerGeometry";

describe("ruler geometry", () => {
  it("round-trips every indent level at several zooms", () => {
    for (const z of [0.5, 1, 2]) for (let n = 0; n <= MAX_INDENT; n++) expect(xToIndent(indentToX(n, z), z)).toBe(n);
  });
  it("clamps a drag past either end", () => {
    expect(xToIndent(-40, 1)).toBe(0);
    expect(xToIndent(9999, 1)).toBe(MAX_INDENT);
  });
  it("draws an inch tick with its number and minor ticks between", () => {
    const t = inchTicks(576, 96);
    expect(t.find((x) => x.x === 96)).toEqual({ x: 96, major: true, label: 1 });
    expect(t.some((x) => x.x === 48 && !x.major)).toBe(true);
    expect(t.every((x) => x.x <= 576)).toBe(true);
  });
  it("draws nothing for an empty width", () => expect(inchTicks(0, 96)).toEqual([]));
  it("snaps a tab stop to the eighth-inch grid", () => expect(snapTabStop(100, 576)).toBe(96));
  it("refuses a tab stop too near the left edge, negative, or past the page", () => {
    expect(snapTabStop(3, 576)).toBeNull();
    expect(snapTabStop(-20, 576)).toBeNull();
    expect(snapTabStop(9999, 576)).toBeNull();
  });
  it("keeps the page a fixed 8.5 in sheet with 1 in margins: the ruler is always 6.5 in of text", () => {
    expect(rulerLayout(1000, 1)).toEqual({ left: 188, widthPx: 624, contentPx: 624 });
    expect(rulerLayout(1600, 1)).toEqual({ left: 488, widthPx: 624, contentPx: 624 });
    expect(rulerLayout(1000, 2)).toEqual({ left: 214, widthPx: 1248, contentPx: 624 });
  });
  it("starts at the work area's padding when the pane is narrower than the page, and follows horizontal scroll", () => {
    expect(rulerLayout(400, 1)).toEqual({ left: 117, widthPx: 624, contentPx: 624 });
    expect(rulerLayout(400, 1, 50).left).toBe(67);
  });
});
