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
const book: Textbook = { id: "b1", file: "cell.pdf", title: "Cell Signalling", pageOffset: 12, manualEntries: [{ title: "Intro", page: 1 }] };
const page = (id: string, extra: Record<string, unknown> = {}): NotePage => ({ id, title: "Page " + id, created: 5, doc, ...extra });

function sample(): NotebookData {
  return {
    books: [book],
    sections: [{ id: "s1", title: "Lectures", pageIds: ["p1", "p2"] }],
    pages: { p1: page("p1"), p2: page("p2") },
    highlights: [hl],
  };
}

describe("loadNotebook", () => {
  it("returns an empty notebook with no warnings when files are missing", async () => {
    const { fs } = memFs();
    expect(await loadNotebook(fs)).toEqual({ data: emptyNotebook(), warnings: [] });
  });

  it("round-trips books, sections, pages and highlights (with bookId)", async () => {
    const { fs } = memFs();
    const data = sample();
    await saveNotes(fs, data);
    await saveAnnotations(fs, data);
    const loaded = await loadNotebook(fs);
    expect(loaded.warnings).toEqual([]);
    expect(loaded.data).toEqual(data);
    expect(loaded.data.highlights[0].bookId).toBe("b1");
  });

  it("keeps a highlight's colour and loads highlights saved without one", async () => {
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

  it("leaves a version 3 file untouched, warns, and saveNotes rejects", async () => {
    const newer = JSON.stringify({ version: 3, books: [] });
    const { fs, files } = memFs({ "notes.json": newer });
    const { warnings } = await loadNotebook(fs);
    expect(warnings.some((w) => /newer/i.test(w))).toBe(true);
    await expect(saveNotes(fs, emptyNotebook())).rejects.toThrow(/newer/i);
    expect(files.get("notes.json")).toBe(newer);
  });

  it("drops a page id that a section lists but pages lacks, with a warning", async () => {
    const { fs } = memFs();
    const data = sample();
    delete data.pages.p2;
    await saveNotes(fs, data);
    const { data: loaded, warnings } = await loadNotebook(fs);
    expect(loaded.sections[0].pageIds).toEqual(["p1"]);
    expect(warnings).toHaveLength(1);
  });

  it("keeps a page that no section lists", async () => {
    const { fs } = memFs();
    const data = sample();
    data.pages.loose = page("loose");
    await saveNotes(fs, data);
    const { data: loaded, warnings } = await loadNotebook(fs);
    expect(loaded.pages.loose).toEqual(data.pages.loose);
    expect(warnings).toEqual([]);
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
  it("writes version 2 files with the documented shape", async () => {
    const { fs, files } = memFs();
    await saveNotes(fs, sample());
    await saveAnnotations(fs, sample());
    const notes = JSON.parse(files.get("notes.json")!);
    expect(notes.version).toBe(2);
    expect(Object.keys(notes).sort()).toEqual(["books", "pages", "sections", "version"]);
    const ann = JSON.parse(files.get("annotations.json")!);
    expect(ann).toEqual({ version: 2, highlights: [hl] });
  });

  it("leaves the previous file intact when the write cannot finish", async () => {
    const old = JSON.stringify({ version: 2, books: [], sections: [], pages: { p1: page("p1") } });
    const { fs, files } = memFs({ "notes.json": old }, { failRename: true });
    await expect(saveNotes(fs, emptyNotebook())).rejects.toThrow();
    expect(files.get("notes.json")).toBe(old);
  });
});

describe("textbookPath", () => {
  it("places textbooks in the textbooks folder", () => {
    expect(textbookPath(book)).toBe("textbooks/cell.pdf");
  });
});

describe("loading files with missing fields", () => {
  const file = (o: object) => JSON.stringify({ version: 2, ...o });
  it("treats a section without pageIds and a book without manualEntries as empty lists", async () => {
    const { fs } = memFs({
      "notes.json": file({
        books: [{ id: "b1", file: "c.pdf", title: "C", pageOffset: null }],
        sections: [{ id: "s1", title: "Lectures" }],
        pages: {},
      }),
    });
    const { data, warnings } = await loadNotebook(fs);
    expect(data.sections[0].pageIds).toEqual([]);
    expect(data.books[0].manualEntries).toEqual([]);
    expect(warnings).toEqual([]);
  });
  it("gives a page with no document an empty one and says so", async () => {
    const { fs } = memFs({ "notes.json": file({ books: [], sections: [], pages: { p1: { id: "p1", title: "T", created: 1 } } }) });
    const { data, warnings } = await loadNotebook(fs);
    expect(data.pages.p1.doc).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
    expect(warnings).toHaveLength(1);
  });
  it("drops highlights that are not objects with a book id, page and text, and says so", async () => {
    const { fs } = memFs({ "annotations.json": file({ highlights: [{ id: "h1", bookId: "b1", page: 1, text: "ok", rects: [], created: 1 }, { id: "bad" }, 5] }) });
    const { data, warnings } = await loadNotebook(fs);
    expect(data.highlights.map((h) => h.id)).toEqual(["h1"]);
    expect(warnings).toHaveLength(1);
  });
});
