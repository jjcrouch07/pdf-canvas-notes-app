import { describe, expect, it } from "vitest";
import { flattenNotes, normalizeNotes } from "../../src/core/noteTree";
import type { NotePage } from "../../src/core/types";

const pg = (id: string, parentId?: string): NotePage => ({ id, title: id, created: 1, doc: { type: "doc" }, ...(parentId ? { parentId } : {}) });
const map = (...p: NotePage[]) => Object.fromEntries(p.map((x) => [x.id, x]));

describe("flattenNotes", () => {
  it("removes every parentId, counts them, and keeps other keys", () => {
    const pages = map({ ...pg("a"), tag: "x" }, pg("a1", "a"), pg("a2", "a"), pg("b"));
    const r = flattenNotes(pages);
    expect(r.fixed).toBe(2);
    for (const id of ["a", "a1", "a2", "b"]) expect("parentId" in r.pages[id]).toBe(false);
    expect(r.pages.a.tag).toBe("x");
    expect(r.pages.a1.title).toBe("a1");
  });
  it("returns the same pages when none has a parent", () => {
    const pages = map(pg("a"), pg("b"));
    expect(flattenNotes(pages)).toEqual({ pages, fixed: 0 });
  });
});

describe("normalizeNotes", () => {
  it("leaves a flat list alone", () => {
    const pages = map(pg("a"), pg("b"));
    const r = normalizeNotes(pages, ["a", "b"]);
    expect(r).toEqual({ pages, order: ["a", "b"], fixed: 0 });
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
  it("flattens sub-notes quietly: order unchanged, no repair counted", () => {
    const r = normalizeNotes(map(pg("a"), pg("b", "a"), pg("c", "ghost")), ["a", "b", "c"]);
    expect(r.order).toEqual(["a", "b", "c"]);
    for (const id of ["a", "b", "c"]) expect("parentId" in r.pages[id]).toBe(false);
    expect(r.fixed).toBe(0);
  });
  it("treats a non-array order as empty", () => {
    const r = normalizeNotes(map(pg("a")), "nope");
    expect(r.order).toEqual(["a"]);
  });
});
