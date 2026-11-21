import { describe, expect, it } from "vitest";
import { noteTree, normalizeNotes } from "../../src/core/noteTree";
import type { NotebookData, NotePage } from "../../src/core/types";

const pg = (id: string, parentId?: string): NotePage => ({ id, title: id, created: 1, doc: { type: "doc" }, ...(parentId ? { parentId } : {}) });
const map = (...p: NotePage[]) => Object.fromEntries(p.map((x) => [x.id, x]));

describe("noteTree", () => {
  it("groups children under their parent in order", () => {
    const pages = map(pg("a"), pg("b"), pg("a1", "a"), pg("a2", "a"), pg("b1", "b"));
    const data: NotebookData = { books: [], highlights: [], removedFiles: [], pages, order: ["a", "b1", "a2", "b", "a1"] };
    expect(noteTree(data).map((n) => [n.page.id, n.children.map((c) => c.id)])).toEqual([["a", ["a2", "a1"]], ["b", ["b1"]]]);
  });
});

describe("normalizeNotes", () => {
  it("leaves a sound tree alone", () => {
    const pages = map(pg("a"), pg("a1", "a"));
    const r = normalizeNotes(pages, ["a", "a1"]);
    expect(r).toEqual({ pages, order: ["a", "a1"], fixed: 0 });
  });
  it("appends a page missing from order as top-level", () => {
    const r = normalizeNotes(map(pg("a"), pg("b")), ["a"]);
    expect(r.order).toEqual(["a", "b"]);
    expect(r.fixed).toBe(1);
  });
  it("drops an id not in pages", () => {
    const r = normalizeNotes(map(pg("a")), ["a", "ghost"]);
    expect(r.order).toEqual(["a"]);
    expect(r.fixed).toBe(1);
  });
  it("drops a duplicate id", () => {
    const r = normalizeNotes(map(pg("a"), pg("b")), ["a", "b", "a"]);
    expect(r.order).toEqual(["a", "b"]);
    expect(r.fixed).toBe(1);
  });
  it("clears a parentId that points at a missing page", () => {
    const r = normalizeNotes(map(pg("a", "ghost")), ["a"]);
    expect("parentId" in r.pages.a).toBe(false);
    expect(r.fixed).toBe(1);
  });
  it("clears a parentId that points at a child", () => {
    const r = normalizeNotes(map(pg("a"), pg("b", "a"), pg("c", "b")), ["a", "b", "c"]);
    expect(r.pages.b.parentId).toBe("a");
    expect("parentId" in r.pages.c).toBe(false);
    expect(r.fixed).toBe(1);
  });
  it("treats a non-array order as empty", () => {
    const r = normalizeNotes(map(pg("a")), "nope");
    expect(r.order).toEqual(["a"]);
  });
});
