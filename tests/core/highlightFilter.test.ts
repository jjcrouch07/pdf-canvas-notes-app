import { describe, expect, it } from "vitest";
import { filterHighlights, groupByBook, tabCounts, type HlFilter } from "../../src/core/highlightFilter";
import type { Highlight, Textbook } from "../../src/core/types";

const hl = (id: string, bookId: string, page: number, text: string, created: number, color?: Highlight["color"]): Highlight => ({ id, bookId, page, text, rects: [], created, color });
const all = [
  hl("a", "b1", 5, "Alpha cell", 3),
  hl("b", "b1", 2, "Beta Cell wall", 2, "teal"),
  hl("c", "b2", 2, "Gamma", 1, "pink"),
  hl("d", "b1", 2, "Delta", 9),
];
const base: HlFilter = { tab: "all", color: null, query: "", openBookId: "b1", currentPage: 2, quotedIds: new Set(["a"]) };
const ids = (l: Highlight[]) => l.map((h) => h.id);

describe("filterHighlights", () => {
  it("all tab sorts by page then created", () => expect(ids(filterHighlights(all, base))).toEqual(["c", "b", "d", "a"]));
  it("page tab keeps the open book's current page", () => expect(ids(filterHighlights(all, { ...base, tab: "page" }))).toEqual(["b", "d"]));
  it("unused tab drops quoted", () => expect(ids(filterHighlights(all, { ...base, tab: "unused" }))).toEqual(["c", "b", "d"]));
  it("colour filter treats missing colour as yellow", () => {
    expect(ids(filterHighlights(all, { ...base, color: "yellow" }))).toEqual(["d", "a"]);
    expect(ids(filterHighlights(all, { ...base, color: "teal" }))).toEqual(["b"]);
  });
  it("query is case-insensitive on text", () => expect(ids(filterHighlights(all, { ...base, query: " CELL " }))).toEqual(["b", "a"]));
  it("does not mutate the input", () => { const copy = [...all]; filterHighlights(all, base); expect(all).toEqual(copy); });
});

describe("tabCounts", () => {
  it("counts the three tabs", () => expect(tabCounts(all, base)).toEqual({ all: 4, page: 2, unused: 3 }));
  it("takes no search or colour", () => expect(tabCounts(all, { ...base, query: "zzz", color: "pink" } as HlFilter)).toEqual({ all: 4, page: 2, unused: 3 }));
});

describe("groupByBook", () => {
  const books = [{ id: "b2", title: "Two" }, { id: "b3", title: "Three" }, { id: "b1", title: "One" }] as Textbook[];
  it("follows notebook order and omits empty groups", () => {
    const g = groupByBook(filterHighlights(all, base), books);
    expect(g.map((x) => x.book.id)).toEqual(["b2", "b1"]);
    expect(ids(g[1].items)).toEqual(["b", "d", "a"]);
  });
});
