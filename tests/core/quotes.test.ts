import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { findQuotes, locateQuotes, nextQuoteIndex, quotesOnPage, unlinkHighlight } from "../../src/core/quotes";

const quote = (id: string | null, page: number, text = "t"): JSONContent => ({
  type: "highlightQuote", attrs: { highlightId: id, page, text },
});
const para = (t: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

describe("findQuotes", () => {
  it("returns every document-order index of a highlight quoted twice", () => {
    const d = doc(quote("a", 1), para("x"), quote("b", 1), quote("a", 2));
    expect(findQuotes(d, "a")).toEqual([0, 2]);
    expect(findQuotes(d, "b")).toEqual([1]);
    expect(findQuotes(d, "zzz")).toEqual([]);
  });
  it("finds quotes nested inside lists", () => {
    const d = doc({ type: "orderedList", content: [{ type: "listItem", content: [para("a"), quote("a", 1)] }] });
    expect(findQuotes(d, "a")).toEqual([0]);
  });
});

describe("quotesOnPage", () => {
  it("lists only that page's quotes, in order, with their indices", () => {
    const d = doc(quote("a", 42), quote("b", 7), quote("c", 42));
    expect(quotesOnPage(d, 42)).toEqual([{ id: "a", index: 0 }, { id: "c", index: 2 }]);
  });
  it("skips unlinked quotes", () => {
    expect(quotesOnPage(doc(quote(null, 42)), 42)).toEqual([]);
  });
});

describe("unlinkHighlight", () => {
  it("nulls the id on every matching quote but keeps text and page", () => {
    const d = doc(quote("a", 1, "kept"), quote("b", 2), quote("a", 3, "also"));
    const out = unlinkHighlight(d, "a");
    expect(out.content?.[0].attrs).toEqual({ highlightId: null, page: 1, text: "kept" });
    expect(out.content?.[2].attrs).toEqual({ highlightId: null, page: 3, text: "also" });
    expect(out.content?.[1].attrs?.highlightId).toBe("b");
  });
  it("does not modify its input", () => {
    const d = doc(quote("a", 1));
    unlinkHighlight(d, "a");
    expect(d.content?.[0].attrs?.highlightId).toBe("a");
  });
  it("returns an equal doc when nothing is quoted", () => {
    const d = doc(para("hi"));
    expect(unlinkHighlight(d, "a")).toEqual(d);
  });
});

describe("nextQuoteIndex", () => {
  it("starts at the first match, then cycles through them", () => {
    expect(nextQuoteIndex(2, null)).toBe(0);
    expect(nextQuoteIndex(2, 0)).toBe(1);
    expect(nextQuoteIndex(2, 1)).toBe(0);
  });
  it("returns -1 when there are no matches", () => {
    expect(nextQuoteIndex(0, null)).toBe(-1);
    expect(nextQuoteIndex(0, 3)).toBe(-1);
  });
});

describe("locateQuotes", () => {
  const notes = {
    "1": doc(quote("a", 1), para("x")),
    "20": doc(quote("b", 22), quote("a", 23)),
  };
  it("finds the chapter holding a highlight, preferring the given chapter", () => {
    expect(locateQuotes(notes, "a", 20)).toEqual({ key: 20, indices: [1] });
    expect(locateQuotes(notes, "a", 1)).toEqual({ key: 1, indices: [0] });
  });
  it("falls back to any other chapter when the preferred one has none", () => {
    expect(locateQuotes(notes, "b", 1)).toEqual({ key: 20, indices: [0] });
  });
  it("returns null when it is quoted nowhere", () => {
    expect(locateQuotes(notes, "zzz", 1)).toBeNull();
  });
});
