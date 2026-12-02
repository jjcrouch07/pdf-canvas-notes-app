import { describe, expect, it } from "vitest";
import { defaultStyleForDepth, parseOrderedMarker } from "../../src/core/listMarkers";

describe("parseOrderedMarker", () => {
  it.each([
    ["1.", "decimal", 1],
    ["12.", "decimal", 12],
    ["A.", "upper-alpha", 1],
    ["a.", "lower-alpha", 1],
    ["c.", "lower-alpha", 3],
    ["C.", "upper-alpha", 3],
    ["I.", "upper-roman", 1],
    ["i.", "lower-roman", 1],
    ["iv.", "lower-roman", 4],
    ["IX.", "upper-roman", 9],
  ])("reads %s as %s starting at %i", (text, style, start) => {
    expect(parseOrderedMarker(text)).toEqual({ style, start, suffix: "." });
  });

  it.each(["1", ".", "", "ab.", "iiii.", "0.", "1.5."])("does not treat %j as a marker", (text) => {
    expect(parseOrderedMarker(text)).toBeNull();
  });
});

describe("parseOrderedMarker with )", () => {
  it("reads 1) and a) with a ) suffix", () => {
    expect(parseOrderedMarker("1)")).toEqual({ style: "decimal", start: 1, suffix: ")" });
    expect(parseOrderedMarker("a)")).toEqual({ style: "lower-alpha", start: 1, suffix: ")" });
    expect(parseOrderedMarker("1.")?.suffix).toBe(".");
  });
});

describe("defaultStyleForDepth", () => {
  it("climbs 1. then a. then i. and repeats", () => {
    expect([0, 1, 2, 3].map(defaultStyleForDepth)).toEqual(["decimal", "lower-alpha", "lower-roman", "decimal"]);
  });
});
