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
  it("lines the ruler up with the note page's text at 100% and 200%", () => {
    expect(rulerLayout(1000, 1)).toEqual({ left: 51, widthPx: 898, contentPx: 898 });
    expect(rulerLayout(1000, 2)).toEqual({ left: 82, widthPx: 836, contentPx: 418 });
  });
  it("never reports a negative width in a very narrow pane", () => expect(rulerLayout(60, 2).widthPx).toBe(0));
});
