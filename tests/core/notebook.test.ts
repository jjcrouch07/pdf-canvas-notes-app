import { describe, expect, it } from "vitest";
import { emptyNotebook, loadNotebook, saveAnnotations, saveNotes, textbookPath, type NotebookFs } from "../../src/core/notebook";
import type { Highlight, NotebookData, NotePage, Textbook } from "../../src/core/types";

function memFs(initial: Record<string, string> = {}, opts: { failRename?: boolean } = {}) {
  const files = new Map(Object.entries(initial));
  const fs: NotebookFs = {
    readText: async (p) => files.get(p) ?? null,
    writeText: async (p, t) => void files.set(p, t),
    rename: async (from, to) => {
      if (opts.failRename) throw new Error("disk full");
      const t = files.get(from);
      if (t === undefined) throw new Error("missing " + from);
      files.set(to, t);
      files.delete(from);
    },
  };
  return { fs, files };
}

const hl: Highlight = { id: "h1", bookId: "b1", page: 3, text: "cristae", created: 1, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }] };
const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }] };
const book: Textbook = { id: "b1", file: "cell.pdf", title: "Cell Signalling", pageOffset: 12, manualEntries: [{ title: "Intro", page: 1 }], bookmarks: [] };
const page = (id: string, extra: Record<string, unknown> = {}): NotePage => ({ id, title: "Page " + id, created: 5, doc, ...extra });

function sample(): NotebookData {
  return {
    books: [book],
    order: ["p1", "p2"],
    pages: { p1: page("p1"), p2: page("p2") },
    highlights: [hl],
    removedFiles: [],
  };
}

describe("loadNotebook", () => {
  it("returns an empty notebook with no warnings when files are missing", async () => {
    const { fs } = memFs();
    expect(await loadNotebook(fs)).toEqual({ data: emptyNotebook(), warnings: [], migrated: false });
  });

  it("round-trips books, notes, pages and highlights (with bookId)", async () => {
    const { fs } = memFs();
    const data = sample();
    await saveNotes(fs, data);
    await saveAnnotations(fs, data);
    const loaded = await loadNotebook(fs);
    expect(loaded.warnings).toEqual([]);
    expect(loaded.data).toEqual(data);
    expect(loaded.data.highlights[0].bookId).toBe("b1");
  });

  it("keeps a highlight's color and loads highlights saved without one", async () => {
    const teal: Highlight = { ...hl, id: "h2", color: "teal" };
    const { fs, files } = memFs({ "annotations.json": JSON.stringify({ version: 2, highlights: [teal, hl] }) });
    const { data, warnings } = await loadNotebook(fs);
    expect(warnings).toEqual([]);
    expect(data.highlights.map((h) => h.color)).toEqual(["teal", undefined]);
    await saveAnnotations(fs, data);
    expect(JSON.parse(files.get("annotations.json")!).highlights[0].color).toBe("teal");
  });

  it("moves a corrupt notes.json aside, warns, and still loads the other file", async () => {
    const { fs, files } = memFs({
      "notes.json": "{ not json",
      "annotations.json": JSON.stringify({ version: 2, highlights: [hl] }),
    });
    const { data, warnings } = await loadNotebook(fs);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/notes\.json/);
    expect(data.pages).toEqual({});
    expect(data.highlights).toEqual([hl]);
    expect(files.has("notes.json")).toBe(false);
    expect([...files.keys()].some((k) => k.startsWith("notes.json.corrupt-"))).toBe(true);
  });

  it("sets a version 1 (old spike) file aside, warns, and starts that file empty", async () => {
    const { fs, files } = memFs({
      "notes.json": JSON.stringify({ version: 1, settings: {}, chapters: { "1": doc } }),
      "annotations.json": JSON.stringify({ version: 1, highlights: [{ id: "x", page: 1, text: "t", rects: [], created: 1 }] }),
    });
    const { data, warnings } = await loadNotebook(fs);
    expect(warnings).toHaveLength(2);
    expect(warnings.every((w) => /earlier version|older/i.test(w))).toBe(true);
    expect(data).toEqual(emptyNotebook());
    expect(files.has("notes.json")).toBe(false);
    expect([...files.keys()].some((k) => k.startsWith("notes.json.v1-"))).toBe(true);
    expect([...files.keys()].some((k) => k.startsWith("annotations.json.v1-"))).toBe(true);
  });

  it("leaves a version 4 file untouched, warns, and saveNotes rejects", async () => {
    const newer = JSON.stringify({ version: 4, books: [] });
    const { fs, files } = memFs({ "notes.json": newer });
    const { warnings } = await loadNotebook(fs);
    expect(warnings.some((w) => /newer/i.test(w))).toBe(true);
    await expect(saveNotes(fs, emptyNotebook())).rejects.toThrow(/newer/i);
    expect(files.get("notes.json")).toBe(newer);
  });

  it("repairs an order that lists a missing page, with a warning", async () => {
    const { fs } = memFs({ "notes.json": JSON.stringify({ version: 3, books: [], order: ["p1", "ghost"], pages: { p1: page("p1") }, removedFiles: [] }) });
    const { data: loaded, warnings } = await loadNotebook(fs);
    expect(loaded.order).toEqual(["p1"]);
    expect(warnings).toHaveLength(1);
  });

  it("keeps a page that order does not list, appended as top-level", async () => {
    const { fs } = memFs({ "notes.json": JSON.stringify({ version: 3, books: [], order: ["p1"], pages: { p1: page("p1"), loose: page("loose") }, removedFiles: [] }) });
    const { data: loaded } = await loadNotebook(fs);
    expect(loaded.order).toEqual(["p1", "loose"]);
  });

  it("removedFiles loads as [] when absent or not a string array", async () => {
    for (const removedFiles of [undefined, "x", [1, "a"]]) {
      const { fs } = memFs({ "notes.json": JSON.stringify({ version: 3, books: [], order: [], pages: {}, removedFiles }) });
      expect((await loadNotebook(fs)).data.removedFiles).toEqual([]);
    }
    const { fs } = memFs({ "notes.json": JSON.stringify({ version: 3, books: [], order: [], pages: {}, removedFiles: ["a.pdf"] }) });
    expect((await loadNotebook(fs)).data.removedFiles).toEqual(["a.pdf"]);
  });

  it("round-trips unknown extra keys on a page unchanged", async () => {
    const { fs } = memFs();
    const data = sample();
    const extra = { boxes: [{ x: 1, y: 2, w: 3, h: 4, doc }], ink: [[{ x: 0, y: 0 }, { x: 1, y: 1 }]] };
    data.pages.p1 = page("p1", extra);
    await saveNotes(fs, data);
    const { data: loaded } = await loadNotebook(fs);
    expect(loaded.pages.p1.boxes).toEqual(extra.boxes);
    expect(loaded.pages.p1.ink).toEqual(extra.ink);
  });
});

describe("saving", () => {
  it("writes notes as version 3 and annotations as version 2 with the documented shape", async () => {
    const { fs, files } = memFs();
    await saveNotes(fs, sample());
    await saveAnnotations(fs, sample());
    const notes = JSON.parse(files.get("notes.json")!);
    expect(notes.version).toBe(3);
    expect(Object.keys(notes).sort()).toEqual(["books", "order", "pages", "removedFiles", "version"]);
    const ann = JSON.parse(files.get("annotations.json")!);
    expect(ann).toEqual({ version: 2, highlights: [hl] });
  });

  it("leaves the previous file intact when the write cannot finish", async () => {
    const old = JSON.stringify({ version: 3, books: [], order: ["p1"], pages: { p1: page("p1") }, removedFiles: [] });
    const { fs, files } = memFs({ "notes.json": old }, { failRename: true });
    await expect(saveNotes(fs, emptyNotebook())).rejects.toThrow();
    expect(files.get("notes.json")).toBe(old);
  });
});

describe("sub-notes from older files", () => {
  it("loads flat: no parentId, same order, titles and docs, and no repair warning", async () => {
    const { fs } = memFs();
    const old = sample();
    old.pages.p2 = page("p2", { parentId: "p1" });
    await saveNotes(fs, old);
    const { data, warnings } = await loadNotebook(fs);
    expect(data.order).toEqual(["p1", "p2"]);
    expect(Object.values(data.pages).map((p) => "parentId" in p)).toEqual([false, false]);
    expect(data.pages.p2).toMatchObject({ title: "Page p2", doc });
    expect(warnings).toEqual([]);
  });
});

describe("version 2 migration", () => {
  const v2 = JSON.stringify({
    version: 2, books: [], sections: [{ id: "s1", title: "Lectures", pageIds: ["p1"] }], pages: { p1: page("p1") },
  });
  it("loads a version 2 file, migrates it, returns migrated: true, and writes the original text to notes.v2.json.bak", async () => {
    const { fs, files } = memFs({ "notes.json": v2 });
    const { data, warnings, migrated } = await loadNotebook(fs);
    expect(migrated).toBe(true);
    expect(data.order).toEqual(["s1", "p1"]);
    expect(data.pages.s1.title).toBe("Lectures");
    expect(data.pages.p1.parentId).toBeUndefined(); // sub-notes are gone: the section note and its page sit side by side
    expect(data.removedFiles).toEqual([]);
    expect(files.get("notes.v2.json.bak")).toBe(v2);
    expect(warnings).toEqual(["Your notes were updated to the new format. The old file was kept as notes.v2.json.bak."]);
  });
  it("a second migration with notes.v2.json.bak already present writes notes.v2.json.bak.1 and leaves the first untouched", async () => {
    const { fs, files } = memFs({ "notes.json": v2, "notes.v2.json.bak": "first" });
    await loadNotebook(fs);
    expect(files.get("notes.v2.json.bak")).toBe("first");
    expect(files.get("notes.v2.json.bak.1")).toBe(v2);
  });
  it("reports repairs and dropped pages from a version 2 file", async () => {
    const bad = JSON.stringify({ version: 2, books: [], sections: [{ id: "s1", title: "L", pageIds: ["ghost"] }], pages: {} });
    const { fs } = memFs({ "notes.json": bad });
    const { warnings } = await loadNotebook(fs);
    expect(warnings).toHaveLength(2);
    expect(warnings[1]).toMatch(/1 page/);
  });
  it("a version 3 file does not migrate", async () => {
    const { fs, files } = memFs();
    await saveNotes(fs, sample());
    expect((await loadNotebook(fs)).migrated).toBe(false);
    expect(files.has("notes.v2.json.bak")).toBe(false);
  });
});

describe("textbookPath", () => {
  it("places textbooks in the textbooks folder", () => {
    expect(textbookPath(book)).toBe("textbooks/cell.pdf");
  });
});

describe("loading files with missing fields", () => {
  const file = (o: object) => JSON.stringify({ version: 3, order: [], ...o });
  it("treats a book without manualEntries as an empty list", async () => {
    const { fs } = memFs({
      "notes.json": file({
        books: [{ id: "b1", file: "c.pdf", title: "C", pageOffset: null }],
        pages: {},
      }),
    });
    const { data, warnings } = await loadNotebook(fs);
    expect(data.books[0].manualEntries).toEqual([]);
    expect(warnings).toEqual([]);
  });
  it("keeps valid bookmarks, drops malformed ones, and defaults to none", async () => {
    const { fs } = memFs({
      "notes.json": file({
        books: [
          { id: "b1", file: "c.pdf", title: "C", pageOffset: null, bookmarks: [{ id: "m1", page: 3, title: "T" }, { id: 5 }, "x"] },
          { id: "b2", file: "d.pdf", title: "D", pageOffset: null },
        ],
        pages: {},
      }),
    });
    const { data } = await loadNotebook(fs);
    expect(data.books[0].bookmarks).toEqual([{ id: "m1", page: 3, title: "T" }]);
    expect(data.books[1].bookmarks).toEqual([]);
  });
  it("gives a page with no document an empty one and says so", async () => {
    const { fs } = memFs({ "notes.json": file({ books: [], order: ["p1"], pages: { p1: { id: "p1", title: "T", created: 1 } } }) });
    const { data, warnings } = await loadNotebook(fs);
    expect(data.pages.p1.doc).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
    expect(warnings).toHaveLength(1);
  });
  it("drops highlights that are not objects with a book id, page and text, and says so", async () => {
    const { fs } = memFs({ "annotations.json": JSON.stringify({ version: 2, highlights: [{ id: "h1", bookId: "b1", page: 1, text: "ok", rects: [], created: 1 }, { id: "bad" }, 5] }) });
    const { data, warnings } = await loadNotebook(fs);
    expect(data.highlights.map((h) => h.id)).toEqual(["h1"]);
    expect(warnings).toHaveLength(1);
  });
});

describe("tags", () => {
  it("a notes file with no tags loads with none and saves without adding any", async () => {
    const { fs, files } = memFs();
    await saveNotes(fs, sample());
    expect(files.get("notes.json")).not.toContain('"tags"');
    expect((await loadNotebook(fs)).data.tags).toBeUndefined();
  });
  it("notebook tags and note tags round-trip", async () => {
    const { fs } = memFs();
    const data = sample();
    data.tags = ["Major"];
    data.pages.p1 = page("p1", { tags: ["Test 1"] });
    await saveNotes(fs, data);
    const loaded = (await loadNotebook(fs)).data;
    expect(loaded.tags).toEqual(["Major"]);
    expect(loaded.pages.p1.tags).toEqual(["Test 1"]);
  });
  it("ignores a tags value that is not a list of strings", async () => {
    const { fs, files } = memFs();
    await saveNotes(fs, sample());
    files.set("notes.json", files.get("notes.json")!.replace('"removedFiles"', '"tags": [1, 2], "removedFiles"'));
    expect((await loadNotebook(fs)).data.tags).toBeUndefined();
  });
});

describe("noteTags", () => {
  it("round-trips the note tag list in order", async () => {
    const { fs } = memFs();
    const data = sample();
    data.noteTags = ["Test 1", "Midterm"];
    await saveNotes(fs, data);
    expect((await loadNotebook(fs)).data.noteTags).toEqual(["Test 1", "Midterm"]);
  });
  it("ignores a noteTags value that is not a list of strings", async () => {
    const { fs, files } = memFs();
    await saveNotes(fs, sample());
    files.set("notes.json", files.get("notes.json")!.replace('"removedFiles"', '"noteTags": [1, 2], "removedFiles"'));
    expect((await loadNotebook(fs)).data.noteTags).toBeUndefined();
  });
  it("an old file with tagged notes and no list loads with the tags in the list, so they outlive their notes", async () => {
    const { fs } = memFs();
    const data = sample();
    data.pages.p1 = page("p1", { tags: ["Final"] });
    await saveNotes(fs, data);
    expect((await loadNotebook(fs)).data.noteTags).toEqual(["Final"]);
  });
  it("does not write an empty list", async () => {
    const { fs, files } = memFs();
    const data = sample();
    data.noteTags = [];
    await saveNotes(fs, data);
    expect(files.get("notes.json")).not.toContain("noteTags");
  });
});
