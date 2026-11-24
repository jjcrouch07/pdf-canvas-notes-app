import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { findQuotes, findQuotesAcross, firstSpotOnPage, nextQuoteIndex, quotesOnFilePage, quotesOnPage, unlinkHighlight } from "../../src/core/quotes";

const quote = (id: string | null, page: number, text = "t", bookId: string | null = null): JSONContent => ({
  type: "highlightQuote", attrs: { highlightId: id, page, text, bookId },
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
    expect(out.content?.[0].attrs).toEqual({ highlightId: null, page: 1, text: "kept", bookId: null });
    expect(out.content?.[2].attrs).toEqual({ highlightId: null, page: 3, text: "also", bookId: null });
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

describe("unlinkHighlight across note pages", () => {
  it("unlinks the highlight on every page, leaving text and page", () => {
    const pages = [
      { id: "p1", doc: doc(quote("a", 1, "one"), para("x")) },
      { id: "p2", doc: doc(quote("b", 2), quote("a", 3, "two")) },
    ];
    const out = pages.map((p) => unlinkHighlight(p.doc, "a"));
    expect(out[0].content?.[0].attrs).toMatchObject({ highlightId: null, page: 1, text: "one" });
    expect(out[1].content?.[1].attrs).toMatchObject({ highlightId: null, page: 3, text: "two" });
    expect(out[1].content?.[0].attrs?.highlightId).toBe("b");
  });
});

describe("findQuotesAcross", () => {
  const pages = [
    { id: "p1", doc: doc(quote("a", 1), quote("b", 1)) },
    { id: "p2", doc: doc(para("x"), quote("a", 9)) },
    { id: "p3", doc: doc(quote("a", 4), quote("a", 5)) },
  ];
  it("finds the same id on several pages, current page first, then page order", () => {
    expect(findQuotesAcross(pages, "a", "p2")).toEqual([
      { pageId: "p2", index: 0 },
      { pageId: "p1", index: 0 },
      { pageId: "p3", index: 0 },
      { pageId: "p3", index: 1 },
    ]);
  });
  it("uses plain page order when there is no current page", () => {
    expect(findQuotesAcross(pages, "a", null).map((s) => s.pageId)).toEqual(["p1", "p2", "p3", "p3"]);
  });
  it("returns [] when the id is quoted nowhere", () => {
    expect(findQuotesAcross(pages, "zzz", "p1")).toEqual([]);
  });
});

describe("quotesOnFilePage", () => {
  const pages = [
    { id: "p1", doc: doc(quote("a", 42, "t", "b1"), quote("b", 7, "t", "b1")) },
    { id: "p2", doc: doc(quote("c", 42, "t", "b2"), para("x"), quote("d", 42, "t", "b1")) },
    { id: "p3", doc: doc(quote(null, 42, "t", "b1"), quote("e", 42, "t", null)) },
  ];
  it("returns only quotes for that book and file page, in page then document order", () => {
    expect(quotesOnFilePage(pages, "b1", 42)).toEqual([
      { pageId: "p1", index: 0 },
      { pageId: "p2", index: 1 },
    ]);
  });
  it("skips unlinked quotes and, by default, quotes made without a book", () => {
    expect(quotesOnFilePage(pages, "b1", 42).some((s) => s.pageId === "p3")).toBe(false);
  });
  it("counts quotes without a book when the notebook has one textbook", () => {
    expect(quotesOnFilePage(pages, "b1", 42, true).map((s) => s.pageId)).toEqual(["p1", "p2", "p3"]);
  });
  it("returns [] for a page with no quotes", () => {
    expect(quotesOnFilePage(pages, "b1", 1)).toEqual([]);
  });
});

describe("cycling through quotes of one highlight (stable order)", () => {
  const pages = [
    { id: "pA", doc: doc(quote("a", 1), quote("a", 2)) },
    { id: "pB", doc: doc(quote("a", 3)) },
  ];
  const spots = findQuotesAcross(pages, "a", null);
  it("starts on the current page, then walks the same order without repeating or skipping", () => {
    const start = firstSpotOnPage(spots, "pB");
    expect(start).toBe(2);
    const seen = [start];
    for (let i = 0; i < 3; i++) seen.push(nextQuoteIndex(spots.length, seen[seen.length - 1]));
    expect(seen).toEqual([2, 0, 1, 2]);
  });
  it("starts at the first spot when the current page has none, or there is no current page", () => {
    expect(firstSpotOnPage(spots, "other")).toBe(0);
    expect(firstSpotOnPage(spots, null)).toBe(0);
    expect(firstSpotOnPage([], "pA")).toBe(-1);
  });
});
