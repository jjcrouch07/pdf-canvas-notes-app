import { describe, expect, it } from "vitest";
import { displayName, renameNotebook, forgetNotebook, loadNotebooksFolder, loadOpenState, loadRecent, saveNotebooksFolder, rememberOpenState, touchRecent, updateCounts, updateTags, type KeyValueStore } from "../../src/core/recent";

const mem = (): KeyValueStore & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
};

describe("recent notebooks", () => {
  it("puts the most recently opened first, de-duplicates by folder, and caps the list", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "A", books: 1, notes: 2 }, 1, 3);
    touchRecent(s, { folder: "/b", name: "B", books: 0, notes: 0 }, 2, 3);
    touchRecent(s, { folder: "/a", name: "A", books: 2, notes: 5 }, 3, 3);
    expect(loadRecent(s).map((r) => [r.folder, r.books, r.notes])).toEqual([["/a", 2, 5], ["/b", 0, 0]]);
    touchRecent(s, { folder: "/c", name: "C", books: 0, notes: 0 }, 4, 3);
    touchRecent(s, { folder: "/d", name: "D", books: 0, notes: 0 }, 5, 3);
    expect(loadRecent(s).map((r) => r.folder)).toEqual(["/d", "/c", "/a"]);
  });
  it("returns [] for missing or corrupt storage instead of throwing", () => {
    const s = mem();
    expect(loadRecent(s)).toEqual([]);
    s.setItem("pdfnotes.recent", "{ nope");
    expect(loadRecent(s)).toEqual([]);
    s.setItem("pdfnotes.recent", JSON.stringify({ not: "a list" }));
    expect(loadRecent(s)).toEqual([]);
  });
  it("forgets a notebook", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "A", books: 0, notes: 0 }, 1);
    forgetNotebook(s, "/a");
    expect(loadRecent(s)).toEqual([]);
  });
});

describe("open state per notebook", () => {
  it("remembers what was open for each notebook separately", () => {
    const s = mem();
    rememberOpenState(s, "/a", { bookId: "b1", pageIds: ["p1", "p2"], activePageId: "p2" });
    rememberOpenState(s, "/b", { bookId: null, pageIds: [], activePageId: null });
    expect(loadOpenState(s, "/a")).toEqual({ bookId: "b1", pageIds: ["p1", "p2"], activePageId: "p2" });
    expect(loadOpenState(s, "/b")?.bookId).toBeNull();
    expect(loadOpenState(s, "/c")).toBeNull();
  });
  it("ignores a malformed saved state", () => {
    const s = mem();
    s.setItem("pdfnotes.open", JSON.stringify({ "/a": { bookId: 5 } }));
    expect(loadOpenState(s, "/a")).toBeNull();
  });
  it("renames the display name only, trims, clears on empty, ignores unknown folders", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "Sample Notebook", books: 1, notes: 2 }, 1);
    renameNotebook(s, "/a", "  Renamed  ");
    expect(loadRecent(s)[0]).toMatchObject({ folder: "/a", name: "Sample Notebook", customName: "Renamed" });
    renameNotebook(s, "/nope", "X");
    expect(loadRecent(s)).toHaveLength(1);
    renameNotebook(s, "/a", "   ");
    expect(loadRecent(s)[0].customName).toBeUndefined();
  });
  it("keeps the custom name when touchRecent refreshes counts", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "Sample Notebook", books: 1, notes: 2 }, 1);
    renameNotebook(s, "/a", "Renamed");
    touchRecent(s, { folder: "/a", name: "Sample Notebook", books: 3, notes: 9 }, 2);
    expect(loadRecent(s)[0]).toMatchObject({ customName: "Renamed", books: 3, notes: 9, openedAt: 2 });
  });
  it("displayName falls back to name", () => {
    expect(displayName({ folder: "/a", name: "N", books: 0, notes: 0, openedAt: 0 })).toBe("N");
    expect(displayName({ folder: "/a", name: "N", customName: "C", books: 0, notes: 0, openedAt: 0 })).toBe("C");
  });
});

describe("notebooks folder", () => {
  it("is null until saved, then returns what was saved", () => {
    const s = mem();
    expect(loadNotebooksFolder(s)).toBeNull();
    saveNotebooksFolder(s, "/Users/x/Notebooks");
    expect(loadNotebooksFolder(s)).toBe("/Users/x/Notebooks");
  });
  it("treats an empty stored value as unset and survives a throwing store", () => {
    const s = mem();
    s.setItem("pdfnotes.notebooksFolder", "  ");
    expect(loadNotebooksFolder(s)).toBeNull();
    const bad: KeyValueStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(loadNotebooksFolder(bad)).toBeNull();
    expect(() => saveNotebooksFolder(bad, "/a")).not.toThrow();
  });
});

describe("updateCounts", () => {
  it("changes only the counts: openedAt, customName and list order stay", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "A", books: 1, notes: 2 }, 1);
    touchRecent(s, { folder: "/b", name: "B", books: 0, notes: 0 }, 2);
    renameNotebook(s, "/a", "Biology");
    updateCounts(s, "/a", { books: 3, notes: 9 });
    const list = loadRecent(s);
    expect(list.map((r) => r.folder)).toEqual(["/b", "/a"]);
    expect(list[1]).toMatchObject({ folder: "/a", books: 3, notes: 9, openedAt: 1, customName: "Biology" });
  });
  it("leaves storage untouched for a folder that is not in the list", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "A", books: 1, notes: 2 }, 1);
    const before = s.getItem("pdfnotes.recent");
    updateCounts(s, "/nope", { books: 5, notes: 5 });
    expect(s.getItem("pdfnotes.recent")).toBe(before);
  });
});

describe("cached notebook tags", () => {
  it("updateTags stores tags on the entry and loadRecent returns them", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "A", books: 0, notes: 0 }, 1);
    updateTags(s, "/a", ["Major"]);
    expect(loadRecent(s)[0].tags).toEqual(["Major"]);
    updateTags(s, "/a", []);
    expect(loadRecent(s)[0].tags).toBeUndefined();
  });
  it("touchRecent keeps the cached tags when a notebook is reopened", () => {
    const s = mem();
    touchRecent(s, { folder: "/a", name: "A", books: 0, notes: 0 }, 1);
    updateTags(s, "/a", ["Gen-Ed"]);
    touchRecent(s, { folder: "/a", name: "A", books: 1, notes: 1 }, 2);
    expect(loadRecent(s)[0].tags).toEqual(["Gen-Ed"]);
  });
});
