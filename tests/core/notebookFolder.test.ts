import { describe, expect, it } from "vitest";
import { createSection, hideNotebook, listNotebooks, loadHidden, scanNotebooks, unhideNotebook, type ScanFs } from "../../src/core/notebookFolder";
import type { KeyValueStore, RecentNotebook } from "../../src/core/recent";

const mem = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const fakeFs = (dirs: Record<string, string[]>, files: string[]): ScanFs => ({
  readDir: async (p) => { if (!(p in dirs)) throw new Error("denied"); return dirs[p].map((n) => ({ name: n, isDirectory: !n.includes(".") })); },
  exists: async (p) => files.includes(p),
});

describe("scanNotebooks", () => {
  it("lists subfolders with textbooks/ or notes.json, skipping plain folders, files and dot folders", async () => {
    const fs = fakeFs({ "/nb": ["Zed", "Alpha", "Plain", "loose.pdf", ".hidden"] }, ["/nb/Zed/textbooks", "/nb/Alpha/notes.json", "/nb/.hidden/notes.json"]);
    expect(await scanNotebooks(fs, "/nb")).toEqual([{ folder: "/nb/Alpha", name: "Alpha", section: null }, { folder: "/nb/Zed", name: "Zed", section: null }]);
  });
  it("looks one section level down: Fall 2026/Bio is in section Fall 2026", async () => {
    const fs = fakeFs(
      { "/nb": ["Spring 2027", "Fall 2026", "Loose", "Empty", ".hidden"], "/nb/Fall 2026": ["Math", "Bio", ".x"], "/nb/Spring 2027": ["Art"], "/nb/Empty": ["Nothing"], "/nb/.hidden": ["X"] },
      ["/nb/Fall 2026/Bio/notes.json", "/nb/Fall 2026/Math/textbooks", "/nb/Fall 2026/.x/notes.json", "/nb/Spring 2027/Art/notes.json", "/nb/Loose/notes.json", "/nb/.hidden/X/notes.json"],
    );
    expect(await scanNotebooks(fs, "/nb")).toEqual([
      { folder: "/nb/Spring 2027/Art", name: "Art", section: "Spring 2027" },
      { folder: "/nb/Fall 2026/Bio", name: "Bio", section: "Fall 2026" },
      { folder: "/nb/Loose", name: "Loose", section: null },
      { folder: "/nb/Fall 2026/Math", name: "Math", section: "Fall 2026" },
    ]);
  });
  it("a folder that is a notebook is listed once, as a notebook, even with notebooks inside it", async () => {
    const fs = fakeFs({ "/nb": ["Both"], "/nb/Both": ["Inner"] }, ["/nb/Both/notes.json", "/nb/Both/Inner/notes.json"]);
    expect(await scanNotebooks(fs, "/nb")).toEqual([{ folder: "/nb/Both", name: "Both", section: null }]);
  });
  it("skips a section it cannot read, and keeps the rest", async () => {
    const fs = fakeFs({ "/nb": ["Locked", "Ok"] }, ["/nb/Ok/notes.json"]);
    expect(await scanNotebooks(fs, "/nb")).toEqual([{ folder: "/nb/Ok", name: "Ok", section: null }]);
  });
  it("returns [] when the folder cannot be read", async () => {
    expect(await scanNotebooks(fakeFs({}, []), "/gone")).toEqual([]);
  });
});

describe("listNotebooks", () => {
  const rec = (folder: string, openedAt: number, extra: Partial<RecentNotebook> = {}): RecentNotebook => ({ folder, name: folder.split("/").pop()!, books: 2, notes: 3, openedAt, ...extra });
  const scanned = [{ folder: "/nb/A", name: "A", section: null }, { folder: "/nb/B", name: "B", section: null }, { folder: "/nb/C", name: "C", section: null }];
  it("with no folder set, returns the remembered list unchanged", () => {
    const r = [rec("/x/Old", 1)];
    expect(listNotebooks(r, scanned, null, [])).toBe(r);
  });
  it("with a folder set, shows only notebooks in it, drops old ones outside, and keeps saved names and counts", () => {
    const out = listNotebooks([rec("/x/Old", 9), rec("/nb/B", 5, { customName: "Bee" })], scanned, "/nb", []);
    expect(out.map((o) => o.folder)).toEqual(["/nb/B", "/nb/A", "/nb/C"]);
    expect(out[0]).toMatchObject({ customName: "Bee", books: 2, notes: 3 });
    expect(out[1]).toMatchObject({ fresh: true, books: 0 });
  });
  it("carries each notebook's section, for opened and not-yet-opened ones", () => {
    const sc = [{ folder: "/nb/Fall/A", name: "A", section: "Fall" }, { folder: "/nb/B", name: "B", section: null }];
    const out = listNotebooks([rec("/nb/Fall/A", 5)], sc, "/nb", []);
    expect(out.map((o) => [o.folder, o.section])).toEqual([["/nb/Fall/A", "Fall"], ["/nb/B", null]]);
  });
  it("leaves out hidden notebooks", () => {
    expect(listNotebooks([], scanned, "/nb", ["/nb/A"]).map((o) => o.folder)).toEqual(["/nb/B", "/nb/C"]);
  });
});

describe("hidden notebooks", () => {
  it("hides once, unhides, and ignores corrupt storage", () => {
    const s = mem();
    hideNotebook(s, "/nb/A"); hideNotebook(s, "/nb/A"); hideNotebook(s, "/nb/B");
    expect(loadHidden(s)).toEqual(["/nb/A", "/nb/B"]);
    unhideNotebook(s, "/nb/A");
    expect(loadHidden(s)).toEqual(["/nb/B"]);
    s.setItem("pdfnotes.hiddenNotebooks", "{ nope");
    expect(loadHidden(s)).toEqual([]);
  });
});

describe("createSection", () => {
  const memFs = (existing: string[] = []) => {
    const made: string[] = [];
    return { made, fs: { exists: async (p: string) => existing.includes(p), mkdir: async (p: string) => void made.push(p) } };
  };
  it("makes the folder and returns its path, trimming the name", async () => {
    const { fs, made } = memFs();
    expect(await createSection(fs, "/nb/", "  Fall 2026 ")).toBe("/nb/Fall 2026");
    expect(made).toEqual(["/nb/Fall 2026"]);
  });
  it.each(["", "   ", "a/b", "..", "a\\b", ".hidden"])("rejects %j without making anything", async (name) => {
    const { fs, made } = memFs();
    await expect(createSection(fs, "/nb", name)).rejects.toThrow();
    expect(made).toEqual([]);
  });
  it("reuses an existing folder that is not a notebook (a section made in Finder, or left by a failed create)", async () => {
    const { fs, made } = memFs(["/nb/Fall 2026"]);
    expect(await createSection(fs, "/nb", "Fall 2026")).toBe("/nb/Fall 2026");
    expect(made).toEqual([]);
  });
  it("rejects a name that is already a notebook", async () => {
    for (const marker of ["notes.json", "textbooks"]) {
      const { fs, made } = memFs(["/nb/Bio", `/nb/Bio/${marker}`]);
      await expect(createSection(fs, "/nb", "Bio")).rejects.toThrow(/notebook/);
      expect(made).toEqual([]);
    }
  });
});
