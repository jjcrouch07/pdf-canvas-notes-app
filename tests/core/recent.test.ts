import { describe, expect, it } from "vitest";
import { forgetNotebook, loadOpenState, loadRecent, rememberOpenState, touchRecent, type KeyValueStore } from "../../src/core/recent";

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
});
