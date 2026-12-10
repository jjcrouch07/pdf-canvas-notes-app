import { describe, expect, it } from "vitest";
import { createNoteTag, deleteNoteTag, noteTagCount, noteTagList, renameNoteTag, toggleNoteTag } from "../../src/core/noteTags";
import { insertNote } from "../../src/core/moveNote";
import type { NotebookData, NotePage } from "../../src/core/types";

const page = (id: string, tags?: string[]): NotePage => ({ id, title: id, created: 1, doc: { type: "doc", content: [] }, ...(tags ? { tags } : {}) });
const nb = (over: Partial<NotebookData> = {}, pages: NotePage[] = []): NotebookData => ({
  books: [], order: pages.map((p) => p.id), pages: Object.fromEntries(pages.map((p) => [p.id, p])), highlights: [], removedFiles: [], ...over,
});

describe("noteTagList", () => {
  it("lists the stored tags in order, then tags used on notes, without case duplicates", () => {
    const d = nb({ noteTags: ["Test 1"] }, [page("a", ["Midterm", "test 1"])]);
    expect(noteTagList(d)).toEqual(["Test 1", "Midterm"]);
  });
  it("includes tags of a note moved in from another notebook", () => {
    const moved = insertNote(nb(), page("m", ["Final"]));
    expect(noteTagList(moved)).toEqual(["Final"]);
  });
});

describe("createNoteTag", () => {
  it("collapses odd spacing and case into the existing tag", () => {
    expect(createNoteTag(nb({ noteTags: ["Test 1"] }), "  test   1 ").noteTags).toEqual(["Test 1"]);
  });
  it("ignores blank input", () => {
    const d = nb({ noteTags: ["Test 1"] });
    expect(createNoteTag(d, "   ")).toEqual(d);
  });
  it("persists tags that were only used on notes (old files)", () => {
    expect(createNoteTag(nb({}, [page("a", ["Final"])]), "Quiz").noteTags).toEqual(["Final", "Quiz"]);
  });
});

describe("toggleNoteTag", () => {
  it("does nothing for a tag that is not in the list", () => {
    const d = nb({ noteTags: ["Test 1"] }, [page("a")]);
    expect(toggleNoteTag(d, "a", "Nope")).toBe(d);
  });
  it("adds then removes, leaving no tags key", () => {
    const d = nb({ noteTags: ["Test 1"] }, [page("a")]);
    const on = toggleNoteTag(d, "a", "Test 1");
    expect(on.pages.a.tags).toEqual(["Test 1"]);
    const off = toggleNoteTag(on, "a", "test 1");
    expect("tags" in off.pages.a).toBe(false);
    expect(off.noteTags).toEqual(["Test 1"]);
  });
  it("does nothing for a missing note", () => {
    const d = nb({ noteTags: ["Test 1"] });
    expect(toggleNoteTag(d, "zzz", "Test 1")).toBe(d);
  });
});

describe("renameNoteTag", () => {
  const d = nb({ noteTags: ["Test 1", "Midterm"] }, [page("a", ["Test 1"])]);
  it("renames in the list and on every note", () => {
    const r = renameNoteTag(d, "Test 1", "Quiz");
    expect(r.noteTags).toEqual(["Quiz", "Midterm"]);
    expect(r.pages.a.tags).toEqual(["Quiz"]);
  });
  it("refuses a blank name or another tag's name", () => {
    expect(renameNoteTag(d, "Test 1", "  ")).toBe(d);
    expect(renameNoteTag(d, "Test 1", "midterm")).toBe(d);
  });
  it("allows a case-only change", () => {
    expect(renameNoteTag(d, "Midterm", "midterm").noteTags).toEqual(["Test 1", "midterm"]);
  });
});

describe("deleteNoteTag / noteTagCount", () => {
  it("removes the tag from the list and every note", () => {
    const d = nb({ noteTags: ["Test 1", "Final"] }, [page("a", ["Test 1", "Final"]), page("b", ["Test 1"])]);
    expect(noteTagCount(d, "test 1")).toBe(2);
    const r = deleteNoteTag(d, "Test 1");
    expect(r.noteTags).toEqual(["Final"]);
    expect(r.pages.a.tags).toEqual(["Final"]);
    expect("tags" in r.pages.b).toBe(false);
    expect(noteTagCount(r, "Test 1")).toBe(0);
  });
  it("drops the noteTags key when the list empties", () => {
    expect("noteTags" in deleteNoteTag(nb({ noteTags: ["X"] }), "X")).toBe(false);
  });
});
