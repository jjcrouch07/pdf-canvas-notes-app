import { describe, expect, it } from "vitest";
import { ancestorIds, contentsEntries, entryChain, filterEntries, parentIds, resolveOutline, visibleEntries, type ContentsEntry, type OutlineSource, type TocEntry } from "../../src/core/toc";

const e = (title: string, page: number | null, level: number, hasChildren = false): TocEntry =>
  ({ title, page, level, hasChildren });

const outline = [e("4 Receptor kinases", 4, 0, true), e("4.1 Structure", 4, 1), e("4.2 Activation", 5, 1)];

describe("contentsEntries", () => {
  it("keeps outline order and gives each entry its page and level", () => {
    const list = contentsEntries(outline, []);
    expect(list.map((c) => [c.title, c.page, c.level])).toEqual([
      ["4 Receptor kinases", 4, 0], ["4.1 Structure", 4, 1], ["4.2 Activation", 5, 1],
    ]);
  });

  it("drops entries whose page could not be resolved", () => {
    expect(contentsEntries([e("Broken", null, 0), e("One", 1, 0)], []).map((c) => c.title)).toEqual(["One"]);
  });

  it("collapses an exact duplicate (same title and page) to the first", () => {
    const list = contentsEntries([e("One", 3, 0), e("One", 3, 0), e("One", 4, 0)], []);
    expect(list.map((c) => c.page)).toEqual([3, 4]);
  });

  it("gives entries with the same page and title slug ids ending :0 and :1", () => {
    const list = contentsEntries([e("Intro!", 2, 0), e("Intro?", 2, 0)], []);
    expect(list[0].id).toMatch(/^2:intro:0$/);
    expect(list[1].id).toMatch(/^2:intro:1$/);
  });

  it("gives stable ids built from page, slug and count", () => {
    const list = contentsEntries(outline, []);
    expect(list.map((c) => c.id)).toEqual(["4:4-receptor-kinases:0", "4:4-1-structure:0", "5:4-2-activation:0"]);
    expect(contentsEntries(outline, []).map((c) => c.id)).toEqual(list.map((c) => c.id));
  });

  it("merges manual entries at level 0 in page order and works with an empty outline", () => {
    const manual = [{ title: "Appendix", page: 9 }, { title: "Intro", page: 1 }];
    expect(contentsEntries([], manual).map((c) => [c.title, c.page, c.level])).toEqual([["Intro", 1, 0], ["Appendix", 9, 0]]);
    const merged = contentsEntries(outline, manual);
    expect(merged.map((c) => c.title)).toEqual(["Intro", "4 Receptor kinases", "4.1 Structure", "4.2 Activation", "Appendix"]);
  });
});

describe("entryChain", () => {
  const entries = contentsEntries(outline, []);
  it("returns the deepest entry first, then its ancestors", () => {
    expect(entryChain(entries, 5).map((c) => c.title)).toEqual(["4.2 Activation", "4 Receptor kinases"]);
  });
  it("lets the later entry on the same page win", () => {
    expect(entryChain(entries, 4).map((c) => c.title)).toEqual(["4.1 Structure", "4 Receptor kinases"]);
  });
  it("returns [] before the first entry", () => {
    expect(entryChain(entries, 3)).toEqual([]);
  });
  it("stays on the last entry for pages after it", () => {
    expect(entryChain(entries, 99)[0].title).toBe("4.2 Activation");
  });
  it("returns [] for an empty list", () => {
    expect(entryChain([], 5)).toEqual([]);
  });
});

describe("filterEntries", () => {
  const list = contentsEntries([e("Ligands and receptors", 2, 0), e("Receptor kinases", 4, 0), e("Disease", 14, 0)], []);
  it("ranks titles that start with the query before other matches", () => {
    expect(filterEntries(list, "rec").map((c) => c.title)).toEqual(["Receptor kinases", "Ligands and receptors"]);
  });
  it("matches case-insensitively", () => {
    expect(filterEntries(list, "DISEASE").map((c) => c.title)).toEqual(["Disease"]);
  });
  it("returns everything for an empty query and [] for no match", () => {
    expect(filterEntries(list, "")).toEqual(list);
    expect(filterEntries(list, "zzz")).toEqual([]);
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

describe("folding the contents", () => {
  const ce = (id: string, level: number, page = 1): ContentsEntry => ({ id, title: id, page, level });
  const list = [ce("a", 0), ce("a1", 1), ce("a1x", 2), ce("a2", 1), ce("b", 0), ce("c", 0), ce("c1", 1)];
  it("finds the entries that have sub-entries", () => {
    expect(parentIds(list)).toEqual(["a", "a1", "c"]);
  });
  it("lists ancestors nearest first", () => {
    expect(ancestorIds(list, "a1x")).toEqual(["a1", "a"]);
    expect(ancestorIds(list, "a")).toEqual([]);
    expect(ancestorIds(list, "nope")).toEqual([]);
  });
  it("hides everything under a folded parent, including deeper levels", () => {
    expect(visibleEntries(list, new Set(["a"])).map((x) => x.id)).toEqual(["a", "b", "c", "c1"]);
    expect(visibleEntries(list, new Set(["a1"])).map((x) => x.id)).toEqual(["a", "a1", "a2", "b", "c", "c1"]);
    expect(visibleEntries(list, new Set()).length).toBe(7);
  });
});
