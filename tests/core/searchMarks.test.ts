import { describe, expect, it } from "vitest";
import { findAll, pageText } from "../../src/core/pdfSearch";
import { locateMatches } from "../../src/core/searchMarks";

describe("locateMatches", () => {
  const strs = ["The Calvin", "cycle uses ATP"];
  it("marks a match inside one span", () => expect(locateMatches(strs, "calvin")).toEqual([[{ span: 0, from: 4, to: 10 }]]));
  it("splits a match across two spans, leaving out the joining space", () => {
    expect(locateMatches(strs, "calvin cycle")).toEqual([[{ span: 0, from: 4, to: 10 }, { span: 1, from: 0, to: 5 }]]);
  });
  it("an empty item does not shift later spans", () => {
    const r = locateMatches(["a", "", "a"], "a");
    expect(r).toEqual([[{ span: 0, from: 0, to: 1 }], [{ span: 2, from: 0, to: 1 }]]);
  });
  it("returns nothing for an empty query", () => expect(locateMatches(strs, "  ")).toEqual([]));
  it("finds as many matches as the page search counts", () => {
    const many = ["calvin calvin", "x", "Calvin", "cal", "vin"];
    expect(locateMatches(many, "calvin")).toHaveLength(findAll(pageText(many), "calvin").length);
  });
  it("a match that ends exactly at the end of a span does not add an empty piece to the next one", () => {
    expect(locateMatches(["ab", "cd"], "ab")).toEqual([[{ span: 0, from: 0, to: 2 }]]);
  });
});
