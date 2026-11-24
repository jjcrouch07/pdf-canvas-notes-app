import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { findTags, nextSpotIndex, spotsForChain, taggedEntryIds, taggedRegions } from "../../src/core/tags";
import type { ContentsEntry } from "../../src/core/toc";

const para = (...inline: JSONContent[]): JSONContent => ({ type: "paragraph", content: inline });
const text = (t: string): JSONContent => ({ type: "text", text: t });
const tag = (entryId: string, title = entryId, page = 1, bookId = "b1"): JSONContent =>
  ({ type: "chapterTag", attrs: { bookId, entryId, title, page } });
const doc = (...blocks: JSONContent[]): JSONContent => ({ type: "doc", content: blocks });

describe("findTags", () => {
  it("returns tags in document order with their top-level block index", () => {
    const d = doc(para(text("a")), para(text("x "), tag("e1", "One", 4)), para(text("b")), para(tag("e2", "Two", 9)));
    expect(findTags(d)).toEqual([
      { bookId: "b1", entryId: "e1", title: "One", page: 4, block: 1 },
      { bookId: "b1", entryId: "e2", title: "Two", page: 9, block: 3 },
    ]);
  });
  it("finds a tag nested inside a list and reports the top-level block", () => {
    const d = doc(para(text("a")), { type: "bulletList", content: [{ type: "listItem", content: [para(tag("e1"))] }] });
    expect(findTags(d)[0].block).toBe(1);
  });
  it("returns [] for no tags and for an empty doc", () => {
    expect(findTags(doc(para(text("a"))))).toEqual([]);
    expect(findTags({ type: "doc" })).toEqual([]);
  });
});

describe("taggedRegions", () => {
  const six = (tagsAt: Record<number, JSONContent[]>) =>
    doc(...[0, 1, 2, 3, 4, 5].map((i) => para(text("b" + i), ...(tagsAt[i] ?? []))));

  it("covers everything below a tag until the next tag's block", () => {
    const regions = taggedRegions(six({ 0: [tag("a")], 3: [tag("b")] }));
    expect(regions.map((r) => [r.entryId, r.fromBlock, r.toBlock])).toEqual([["a", 0, 3], ["b", 3, 6]]);
  });
  it("gives the earlier of two tags in one block an empty region", () => {
    const regions = taggedRegions(six({ 2: [tag("a"), tag("b")] }));
    expect(regions.map((r) => [r.entryId, r.fromBlock, r.toBlock])).toEqual([["a", 2, 2], ["b", 2, 6]]);
  });
  it("covers just the last block for a tag in the last block", () => {
    const regions = taggedRegions(six({ 5: [tag("a")] }));
    expect(regions.map((r) => [r.fromBlock, r.toBlock])).toEqual([[5, 6]]);
  });
  it("covers a tag in an otherwise empty page", () => {
    expect(taggedRegions(doc(para(tag("a")))).map((r) => [r.fromBlock, r.toBlock])).toEqual([[0, 1]]);
  });
  it("returns [] when there are no tags", () => {
    expect(taggedRegions(six({}))).toEqual([]);
  });
});

const entry = (id: string, level = 0): ContentsEntry => ({ id, title: id, page: 1, level });

describe("spotsForChain", () => {
  const pages = [
    { id: "p1", doc: doc(para(tag("parent")), para(text("x")), para(tag("child"))) },
    { id: "p2", doc: doc(para(tag("child")), para(tag("other", "Other", 1, "b2"))) },
  ];
  it("puts the deepest entry's tags first, then page order, then block order", () => {
    const spots = spotsForChain(pages, "b1", [entry("child", 1), entry("parent")]);
    expect(spots).toEqual([
      { pageId: "p1", block: 2, entryId: "child" },
      { pageId: "p2", block: 0, entryId: "child" },
      { pageId: "p1", block: 0, entryId: "parent" },
    ]);
  });
  it("ignores tags for another book", () => {
    expect(spotsForChain(pages, "b1", [entry("other")])).toEqual([]);
    expect(spotsForChain(pages, "b2", [entry("other")])).toEqual([{ pageId: "p2", block: 1, entryId: "other" }]);
  });
  it("returns [] for an empty chain", () => {
    expect(spotsForChain(pages, "b1", [])).toEqual([]);
  });
});

describe("taggedEntryIds", () => {
  it("collects entry ids across pages for one book", () => {
    const pages = [{ doc: doc(para(tag("a"))) }, { doc: doc(para(tag("b"), tag("c", "C", 1, "b2"))) }];
    expect([...taggedEntryIds(pages, "b1")].sort()).toEqual(["a", "b"]);
  });
});

describe("nextSpotIndex", () => {
  it("cycles like quotes do", () => {
    expect(nextSpotIndex(3, null)).toBe(0);
    expect(nextSpotIndex(3, 2)).toBe(0);
    expect(nextSpotIndex(0, null)).toBe(-1);
  });
});
