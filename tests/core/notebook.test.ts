import { describe, expect, it } from "vitest";
import { emptyNotebook, loadNotebook, saveAnnotations, saveNotes, type NotebookFs } from "../../src/core/notebook";
import type { Highlight } from "../../src/core/types";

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

const hl: Highlight = { id: "h1", page: 3, text: "cristae", created: 1, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }] };
const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }] };

describe("loadNotebook", () => {
  it("returns an empty notebook with no warnings when files are missing", async () => {
    const { fs } = memFs();
    expect(await loadNotebook(fs)).toEqual({ data: emptyNotebook(), warnings: [] });
  });

  it("round-trips highlights, settings and chapter docs", async () => {
    const { fs } = memFs();
    const data = emptyNotebook();
    data.highlights = [hl];
    data.notes = { "10": doc };
    data.settings = { pageOffset: 12, tocLevel: 1, manualChapters: [{ title: "A", page: 1 }] };
    await saveNotes(fs, data);
    await saveAnnotations(fs, data);
    expect((await loadNotebook(fs)).data).toEqual(data);
  });

  it("moves a corrupt notes.json aside, warns, and still loads the other file", async () => {
    const { fs, files } = memFs({
      "notes.json": "{ not json",
      "annotations.json": JSON.stringify({ version: 1, highlights: [hl] }),
    });
    const { data, warnings } = await loadNotebook(fs);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/notes\.json/);
    expect(data.notes).toEqual({});
    expect(data.highlights).toEqual([hl]);
    expect(files.has("notes.json")).toBe(false);
    expect([...files.keys()].some((k) => k.startsWith("notes.json.corrupt-"))).toBe(true);
  });

  it("warns about a file from a newer version and refuses to overwrite it", async () => {
    const newer = JSON.stringify({ version: 2, chapters: {} });
    const { fs, files } = memFs({ "notes.json": newer });
    const { warnings } = await loadNotebook(fs);
    expect(warnings.some((w) => /newer/i.test(w))).toBe(true);
    await expect(saveNotes(fs, emptyNotebook())).rejects.toThrow(/newer/i);
    expect(files.get("notes.json")).toBe(newer);
  });
});

describe("saving", () => {
  it("leaves the previous file intact when the write cannot finish", async () => {
    const old = JSON.stringify({ version: 1, settings: emptyNotebook().settings, chapters: { "1": doc } });
    const { fs, files } = memFs({ "notes.json": old }, { failRename: true });
    await expect(saveNotes(fs, emptyNotebook())).rejects.toThrow();
    expect(files.get("notes.json")).toBe(old);
  });

  it("keeps notes under chapter keys that no longer match any chapter", async () => {
    const { fs } = memFs();
    const data = emptyNotebook();
    data.notes = { "40": doc };
    await saveNotes(fs, data);
    const loaded = (await loadNotebook(fs)).data;
    loaded.settings.tocLevel = 1;
    await saveNotes(fs, loaded);
    expect((await loadNotebook(fs)).data.notes["40"]).toEqual(doc);
  });
});
