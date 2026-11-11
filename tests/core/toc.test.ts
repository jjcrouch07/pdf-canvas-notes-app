import { describe, expect, it } from "vitest";
import {
  buildChapters, chapterForPage, defaultChapterLevel, orphanNoteKeys, resolveOutline, tocLevels,
  type OutlineSource, type TocEntry,
} from "../../src/core/toc";

const e = (title: string, page: number | null, level: number, hasChildren = false): TocEntry =>
  ({ title, page, level, hasChildren });
const build = (entries: TocEntry[], level: number | null = null, manual: { title: string; page: number }[] = []) =>
  buildChapters({ entries, level, manual, pageCount: 120 });
const spans = (cs: ReturnType<typeof build>) => cs.map((c) => [c.title, c.startPage, c.endPage]);

describe("buildChapters", () => {
  it("makes chapters from a flat outline and adds front matter before the first one", () => {
    const cs = build([e("One", 10, 0), e("Two", 40, 0), e("Three", 80, 0)]);
    expect(spans(cs)).toEqual([["Front matter", 1, 9], ["One", 10, 39], ["Two", 40, 79], ["Three", 80, 120]]);
    expect(cs.map((c) => c.key)).toEqual([1, 10, 40, 80]);
  });

  it("uses the chapters inside Parts when every top-level entry is a Part", () => {
    const entries = [
      e("Part I", 10, 0, true), e("Ch 1", 12, 1), e("Ch 2", 30, 1),
      e("Part II", 50, 0, true), e("Ch 3", 52, 1),
    ];
    expect(defaultChapterLevel(entries)).toBe(1);
    expect(build(entries).map((c) => c.title)).toEqual(["Front matter", "Ch 1", "Ch 2", "Ch 3"]);
  });

  it("keeps level 0 when a top-level entry such as a Preface has no children", () => {
    const entries = [e("Preface", 5, 0), e("Part I", 10, 0, true), e("Ch 1", 12, 1)];
    expect(defaultChapterLevel(entries)).toBe(0);
  });

  it("honours an explicit level", () => {
    const entries = [e("Part I", 10, 0, true), e("Ch 1", 12, 1)];
    expect(build(entries, 0).map((c) => c.title)).toEqual(["Front matter", "Part I"]);
  });

  it("falls back to the default level when the saved level has no entries", () => {
    expect(build([e("One", 10, 0)], 5).map((c) => c.title)).toEqual(["Front matter", "One"]);
  });

  it("drops entries whose page could not be resolved and collapses duplicate pages", () => {
    const cs = build([e("Broken", null, 0), e("One", 1, 0), e("Also one", 1, 0), e("Two", 30, 0)]);
    expect(spans(cs)).toEqual([["One", 1, 29], ["Two", 30, 120]]);
  });

  it("gives one Notes chapter when there is no usable outline", () => {
    expect(spans(build([]))).toEqual([["Notes", 1, 120]]);
    expect(spans(build([e("Broken", null, 0)]))).toEqual([["Notes", 1, 120]]);
  });

  it("uses manual chapters when there is no outline", () => {
    const cs = build([], null, [{ title: "B", page: 30 }, { title: "A", page: 1 }]);
    expect(spans(cs)).toEqual([["A", 1, 29], ["B", 30, 120]]);
  });
});

describe("chapterForPage", () => {
  const cs = build([e("One", 10, 0), e("Two", 40, 0)]);
  it("returns the chapter containing the page", () => {
    expect(chapterForPage(cs, 1).title).toBe("Front matter");
    expect(chapterForPage(cs, 39).title).toBe("One");
    expect(chapterForPage(cs, 40).title).toBe("Two");
  });
  it("returns the last chapter for the last page", () => {
    expect(chapterForPage(cs, 120).title).toBe("Two");
  });
});

describe("tocLevels", () => {
  it("lists levels that have a resolvable entry, shallowest first", () => {
    expect(tocLevels([e("a", 1, 1), e("b", 2, 0), e("c", null, 2)])).toEqual([0, 1]);
  });
});

describe("resolveOutline", () => {
  it("resolves named and direct destinations and keeps unresolved entries with a null page", async () => {
    const doc: OutlineSource = {
      getOutline: async () => [
        { title: "A", dest: "nameA", items: [{ title: " A1 ", dest: [7] }] },
        { title: "B", dest: "bad" },
      ],
      getDestination: async (n: string) => {
        if (n === "nameA") return [3];
        throw new Error("no such destination");
      },
      getPageIndex: async (ref: unknown) => (ref as number) - 1,
    };
    expect(await resolveOutline(doc)).toEqual([
      { title: "A", page: 3, level: 0, hasChildren: true },
      { title: "A1", page: 7, level: 1, hasChildren: false },
      { title: "B", page: null, level: 0, hasChildren: false },
    ]);
  });
  it("returns an empty list when the PDF has no outline", async () => {
    const doc: OutlineSource = {
      getOutline: async () => null,
      getDestination: async () => null,
      getPageIndex: async () => 0,
    };
    expect(await resolveOutline(doc)).toEqual([]);
  });
});

describe("orphanNoteKeys", () => {
  const text = (t: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
  const chapters = build([e("One", 10, 0), e("Two", 40, 0)]);
  it("lists note keys that no longer match a chapter, when they have content", () => {
    const notes = { "10": text("kept"), "20": text("orphaned"), "5": text("also orphaned") };
    expect(orphanNoteKeys(chapters, notes)).toEqual([5, 20]);
  });
  it("ignores empty documents and keys that still match", () => {
    const notes = { "10": text("kept"), "20": { type: "doc", content: [{ type: "paragraph" }] } };
    expect(orphanNoteKeys(chapters, notes)).toEqual([]);
  });
});
