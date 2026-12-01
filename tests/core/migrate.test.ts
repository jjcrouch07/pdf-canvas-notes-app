import { describe, expect, it } from "vitest";
import { migrateSectionsToNotes } from "../../src/core/migrate";
import type { NotePage } from "../../src/core/types";

const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }] };
const pg = (id: string): NotePage => ({ id, title: id.toUpperCase(), created: 1, doc });
const pages = () => ({ p1: pg("p1"), p2: pg("p2"), p3: pg("p3") });
let n = 0;
const newId = () => `new${++n}`;
/** The section -> pages shape the migration builds (a section is a note that others name as their parent). */
const tree = (r: ReturnType<typeof migrateSectionsToNotes>) =>
  r.order.filter((id) => !r.pages[id].parentId).map((id) => [r.pages[id].title, r.order.filter((c) => r.pages[c].parentId === id).map((c) => r.pages[c].title)]);

describe("migrateSectionsToNotes", () => {
  it("turns each section into a parent note with its pages as sub-notes, in order", () => {
    const r = migrateSectionsToNotes(
      [{ id: "s1", title: "Lectures", pageIds: ["p1", "p2"] }, { id: "s2", title: "Labs", pageIds: ["p3"] }],
      pages(), 9, newId,
    );
    expect(tree(r)).toEqual([["Lectures", ["P1", "P2"]], ["Labs", ["P3"]]]);
    for (const id of ["s1", "s2"]) {
      expect(r.pages[id].autoTitle).toBe(false);
      expect(r.pages[id].doc).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
      expect(r.pages[id].created).toBe(9);
    }
    expect(r.dropped).toBe(0);
  });

  it("keeps an empty section as a childless note", () => {
    const r = migrateSectionsToNotes([{ id: "s1", title: "Empty", pageIds: [] }], {}, 1, newId);
    expect(tree(r)).toEqual([["Empty", []]]);
  });

  it("appends pages no section lists as top-level notes after every section", () => {
    const r = migrateSectionsToNotes([{ id: "s1", title: "Lectures", pageIds: ["p1"] }], pages(), 1, newId);
    expect(tree(r)).toEqual([["Lectures", ["P1"]], ["P2", []], ["P3", []]]);
  });

  it("a page listed in two sections stays under the first, and missing ids are counted as dropped", () => {
    const r = migrateSectionsToNotes(
      [{ id: "s1", title: "A", pageIds: ["p1", "ghost"] }, { id: "s2", title: "B", pageIds: ["p1", "p2", "ghost2"] }],
      pages(), 1, newId,
    );
    expect(tree(r)).toEqual([["A", ["P1"]], ["B", ["P2"]], ["P3", []]]);
    expect(r.dropped).toBe(2);
  });

  it("extra keys on a section land on its parent note, but pageIds is not copied", () => {
    const r = migrateSectionsToNotes([{ id: "s1", title: "A", color: "x", pageIds: ["p1"] }], pages(), 1, newId);
    expect(r.pages.s1.color).toBe("x");
    expect("pageIds" in r.pages.s1).toBe(false);
  });

  it("the parent reuses the section id unless a page already has that id, then it takes a fresh id", () => {
    const r = migrateSectionsToNotes([{ id: "p1", title: "Clash", pageIds: ["p2"] }, { id: "s2", title: "Ok", pageIds: [] }], pages(), 1, () => "fresh");
    expect(r.pages.fresh.title).toBe("Clash");
    expect(r.pages.p1.title).toBe("P1");
    expect(r.pages.s2.title).toBe("Ok");
    expect(tree(r)).toEqual([["Clash", ["P2"]], ["Ok", []], ["P1", []], ["P3", []]]);
  });
});

