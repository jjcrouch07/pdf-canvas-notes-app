import { describe, expect, it } from "vitest";
import { hideNotebook, listNotebooks, loadHidden, scanNotebooks, unhideNotebook, type ScanFs } from "../../src/core/notebookFolder";
import type { KeyValueStore, RecentNotebook } from "../../src/core/recent";

const mem = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const fakeFs = (dirs: Record<string, string[]>, files: string[]): ScanFs => ({
  readDir: async (p) => { if (!(p in dirs)) throw new Error("denied"); return dirs[p].map((n) => ({ name: n, isDirectory: !n.includes(".") })); },
  exists: async (p) => files.includes(p),
});

describe("scanNotebooks", () => {
  it("lists subfolders with textbooks/ or notes.json, skipping plain folders, files and dot folders", async () => {
    const fs = fakeFs({ "/nb": ["Zed", "Alpha", "Plain", "loose.pdf", ".hidden"] }, ["/nb/Zed/textbooks", "/nb/Alpha/notes.json", "/nb/.hidden/notes.json"]);
    expect(await scanNotebooks(fs, "/nb")).toEqual([{ folder: "/nb/Alpha", name: "Alpha" }, { folder: "/nb/Zed", name: "Zed" }]);
  });
  it("returns [] when the folder cannot be read", async () => {
    expect(await scanNotebooks(fakeFs({}, []), "/gone")).toEqual([]);
  });
});

describe("listNotebooks", () => {
  const rec = (folder: string, openedAt: number, extra: Partial<RecentNotebook> = {}): RecentNotebook => ({ folder, name: folder.split("/").pop()!, books: 2, notes: 3, openedAt, ...extra });
  const scanned = [{ folder: "/nb/A", name: "A" }, { folder: "/nb/B", name: "B" }, { folder: "/nb/C", name: "C" }];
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
