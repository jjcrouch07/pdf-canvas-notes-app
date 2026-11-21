import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  addManualEntry, addNote, applyAutoTitle, addTextbook, deleteHighlight, pageTitleFromDoc, pagesInOrder,
  applyLiveDocs, registerUnlistedTextbooks, setBookOffset, uniqueFileName, updatePageDoc,
  toggleBookmark, removeBookmark, renameBookmark, sortedBookmarks, defaultBookmarkTitle,
  renameNote, duplicateNote, moveNote, deleteNote, renameTextbook, removeTextbook, setHighlightColor, nextHlColor,
} from "../../src/core/notebookOps";
import { emptyNotebook } from "../../src/core/notebook";
import type { Highlight, NotebookData } from "../../src/core/types";

const quote = (id: string | null): JSONContent => ({ type: "highlightQuote", attrs: { highlightId: id, page: 3, text: "kept", bookId: "b1" } });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const hl = (id: string): Highlight => ({ id, bookId: "b1", page: 3, text: "kept", rects: [], created: 1 });

describe("uniqueFileName", () => {
  it("keeps a free name and numbers a taken one before the extension", () => {
    expect(uniqueFileName([], "cell.pdf")).toBe("cell.pdf");
    expect(uniqueFileName(["cell.pdf"], "cell.pdf")).toBe("cell-2.pdf");
    expect(uniqueFileName(["cell.pdf", "cell-2.pdf"], "cell.pdf")).toBe("cell-3.pdf");
  });
});

describe("addTextbook", () => {
  it("adds a book with a unique id and file name, no offset and no manual entries", () => {
    let d = emptyNotebook();
    const a = addTextbook(d, { file: "cell.pdf", title: "Cell" });
    const b = addTextbook(a.data, { file: "cell.pdf", title: "Cell again" });
    expect(b.data.books.map((x) => x.file)).toEqual(["cell.pdf", "cell-2.pdf"]);
    expect(new Set(b.data.books.map((x) => x.id)).size).toBe(2);
    expect(a.book).toMatchObject({ pageOffset: null, manualEntries: [] });
    expect(d.books).toEqual([]); // input not modified
  });
});

describe("addNote", () => {
  it("appends a top-level auto-titled note with an empty doc", () => {
    const { data, page } = addNote(emptyNotebook(), null, "A", 5);
    expect(data.order).toEqual([page.id]);
    expect(page).toMatchObject({ title: "A", created: 5, autoTitle: true, doc: { type: "doc", content: [{ type: "paragraph" }] } });
    expect(page.parentId).toBeUndefined();
    expect(addNote(emptyNotebook(), null).page.title).toBe("Untitled");
  });
  it("inserts a sub-note right after the parent's last child", () => {
    const a = addNote(emptyNotebook(), null, "A");
    const b = addNote(a.data, null, "B");
    const c1 = addNote(b.data, a.page.id, "C1");
    const c2 = addNote(c1.data, a.page.id, "C2");
    expect(c2.data.order).toEqual([a.page.id, c1.page.id, c2.page.id, b.page.id]);
    expect(c2.page.parentId).toBe(a.page.id);
  });
  it("makes a top-level note when the parent is itself a child or unknown", () => {
    const a = addNote(emptyNotebook(), null, "A");
    const c = addNote(a.data, a.page.id, "C");
    const underChild = addNote(c.data, c.page.id, "X");
    expect(underChild.page.parentId).toBeUndefined();
    expect(underChild.data.order[underChild.data.order.length - 1]).toBe(underChild.page.id);
    expect(addNote(a.data, "nope", "Y").page.parentId).toBeUndefined();
  });
});

describe("pagesInOrder", () => {
  it("is depth-first: parent, its children, next parent", () => {
    const a = addNote(emptyNotebook(), null, "A");
    const b = addNote(a.data, null, "B");
    const a1 = addNote(b.data, a.page.id, "A1");
    expect(pagesInOrder(a1.data).map((p) => p.title)).toEqual(["A", "A1", "B"]);
  });
});

describe("updatePageDoc and pageTitleFromDoc", () => {
  it("replaces the doc and keeps other keys on the page", () => {
    const { data, page } = addNote(emptyNotebook(), null, "A");
    const withExtra: NotebookData = { ...data, pages: { [page.id]: { ...page, boxes: [1] } } };
    const next = updatePageDoc(withExtra, page.id, doc({ type: "paragraph", content: [{ type: "text", text: "hi" }] }));
    expect(next.pages[page.id].boxes).toEqual([1]);
    expect(JSON.stringify(next.pages[page.id].doc)).toContain("hi");
  });
  it("ignores an unknown page id", () => {
    expect(updatePageDoc(emptyNotebook(), "nope", doc())).toEqual(emptyNotebook());
  });
  it("takes a title from the first line of text, trimmed, and null when empty", () => {
    expect(pageTitleFromDoc(doc({ type: "heading", content: [{ type: "text", text: "  Receptor kinases  " }] }))).toBe("Receptor kinases");
    expect(pageTitleFromDoc(doc({ type: "paragraph" }))).toBeNull();
    expect(pageTitleFromDoc(doc({ type: "paragraph", content: [{ type: "text", text: "x".repeat(80) }] }))?.length).toBe(60);
  });
});

describe("deleteHighlight", () => {
  it("removes the highlight and unlinks its quotes on every page, keeping text and page", () => {
    const d: NotebookData = {
      ...emptyNotebook(),
      highlights: [hl("a"), hl("b")],
      pages: {
        p1: { id: "p1", title: "1", created: 1, doc: doc(quote("a")) },
        p2: { id: "p2", title: "2", created: 1, doc: doc(quote("b"), quote("a")), boxes: ["keep"] },
      },
    };
    const out = deleteHighlight(d, "a");
    expect(out.highlights.map((h) => h.id)).toEqual(["b"]);
    expect(out.pages.p1.doc.content?.[0].attrs).toMatchObject({ highlightId: null, text: "kept", page: 3 });
    expect(out.pages.p2.doc.content?.[0].attrs?.highlightId).toBe("b");
    expect(out.pages.p2.doc.content?.[1].attrs?.highlightId).toBeNull();
    expect(out.pages.p2.boxes).toEqual(["keep"]);
  });
});

describe("book settings", () => {
  const { data, book } = addTextbook(emptyNotebook(), { file: "c.pdf", title: "C" });
  it("sets and clears the page offset for one book", () => {
    expect(setBookOffset(data, book.id, 12).books[0].pageOffset).toBe(12);
    expect(setBookOffset(setBookOffset(data, book.id, 12), book.id, null).books[0].pageOffset).toBeNull();
  });
  it("adds a manual contents entry to one book", () => {
    const out = addManualEntry(data, book.id, { title: "Intro", page: 1 });
    expect(out.books[0].manualEntries).toEqual([{ title: "Intro", page: 1 }]);
  });
});

describe("auto titles", () => {
  it("marks a new page as auto-titled", () => {
    expect(addNote(emptyNotebook(), null).page.autoTitle).toBe(true);
  });
  it("keeps following the first line while the page is auto-titled", () => {
    const { page } = addNote(emptyNotebook(), null);
    const hel = applyAutoTitle(page, doc({ type: "paragraph", content: [{ type: "text", text: "Hel" }] }));
    expect(hel.title).toBe("Hel");
    const full = applyAutoTitle(hel, doc({ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }));
    expect(full.title).toBe("Hello world");
  });
  it("keeps Untitled for an empty page and leaves a page that is not auto-titled alone", () => {
    const { page } = addNote(emptyNotebook(), null);
    expect(applyAutoTitle(page, doc({ type: "paragraph" })).title).toBe("Untitled");
    expect(applyAutoTitle({ ...page, autoTitle: false, title: "Mine" }, doc({ type: "paragraph", content: [{ type: "text", text: "x" }] })).title).toBe("Mine");
  });
});

describe("registerUnlistedTextbooks", () => {
  it("adds each PDF in the textbooks folder that the notebook does not list yet", () => {
    const listed = addTextbook(emptyNotebook(), { file: "a.pdf", title: "A" }).data;
    const { data, added } = registerUnlistedTextbooks(listed, ["b.pdf", "a.pdf", "notes.txt", "C.PDF", ".DS_Store"]);
    expect(added.map((b) => b.file)).toEqual(["b.pdf", "C.PDF"]);
    expect(added.map((b) => b.title)).toEqual(["b", "C"]);
    expect(data.books.map((b) => b.file)).toEqual(["a.pdf", "b.pdf", "C.PDF"]);
    expect(added.every((b) => b.pageOffset === null && b.manualEntries.length === 0)).toBe(true);
  });
  it("changes nothing when every PDF is already listed", () => {
    const listed = addTextbook(emptyNotebook(), { file: "a.pdf", title: "A" }).data;
    const r = registerUnlistedTextbooks(listed, ["a.pdf"]);
    expect(r.added).toEqual([]);
    expect(r.data).toBe(listed);
  });
});

describe("applyLiveDocs", () => {
  const text = (t: string): JSONContent => doc({ type: "paragraph", content: [{ type: "text", text: t }] });
  const twoPages = () => {
    const first = addNote(emptyNotebook(), null, "Untitled");
    const second = addNote(first.data, null, "Untitled");
    return { data: second.data, a: first.page.id, b: second.page.id };
  };
  it("applies each live doc to its own page so several open notes are all saved", () => {
    const { data, a, b } = twoPages();
    const next = applyLiveDocs(data, new Map([[a, text("Review Focus 1")], [b, text("Lab notes for Monday")]]));
    expect(JSON.stringify(next.pages[a].doc)).toContain("Review Focus 1");
    expect(JSON.stringify(next.pages[b].doc)).toContain("Lab notes for Monday");
    expect(JSON.stringify(next.pages[a].doc)).not.toContain("Lab notes");
  });
  it("derives each page's auto title from its own doc", () => {
    const { data, a, b } = twoPages();
    const next = applyLiveDocs(data, new Map([[a, text("Cell cycle")], [b, text("Enzyme rates")]]));
    expect(next.pages[a].title).toBe("Cell cycle");
    expect(next.pages[b].title).toBe("Enzyme rates");
  });
  it("ignores a page id that no longer exists and still applies the rest", () => {
    const { data, a } = twoPages();
    const next = applyLiveDocs(data, new Map([["gone", text("Orphan")], [a, text("Kept")]]));
    expect(next.pages["gone"]).toBeUndefined();
    expect(next.pages[a].title).toBe("Kept");
  });
  it("returns the same object for an empty map", () => {
    const { data } = twoPages();
    expect(applyLiveDocs(data, new Map())).toBe(data);
  });
  it("does not modify its input", () => {
    const { data, a } = twoPages();
    const before = JSON.stringify(data);
    applyLiveDocs(data, new Map([[a, text("Changed")]]));
    expect(JSON.stringify(data)).toBe(before);
  });
});

const mkPage = (id: string, parentId?: string, d: JSONContent = doc({ type: "paragraph" })) =>
  ({ id, title: id, created: 1, doc: d, ...(parentId ? { parentId } : {}) });
/** Order: A, A1, A2, B, C. */
const tree = (): NotebookData => ({
  ...emptyNotebook(),
  order: ["A", "A1", "A2", "B", "C"],
  pages: { A: mkPage("A"), A1: mkPage("A1", "A", doc(quote("h1"))), A2: mkPage("A2", "A"), B: mkPage("B"), C: mkPage("C") },
  highlights: [hl("h1")],
});

describe("renameNote", () => {
  it("trims, turns off auto-title, and ignores a blank title", () => {
    const d = tree();
    const r = renameNote(d, "B", "  New  ");
    expect(r.pages.B).toMatchObject({ title: "New", autoTitle: false });
    expect(renameNote(d, "B", "   ")).toBe(d);
    expect(d.pages.B.title).toBe("B");
  });
});

describe("duplicateNote", () => {
  it("copies a parent and its children after the group with fresh ids and deep-copied docs", () => {
    const d = tree();
    const { data, ids } = duplicateNote(d, "A");
    expect(ids).toHaveLength(3);
    expect(data.order.slice(0, 3)).toEqual(["A", "A1", "A2"]);
    expect(data.order.slice(3, 6)).toEqual(ids);
    expect(data.order.slice(6)).toEqual(["B", "C"]);
    expect(new Set(data.order).size).toBe(8);
    expect(data.pages[ids[0]].title).toBe("A copy");
    expect(data.pages[ids[0]].parentId).toBeUndefined();
    expect(data.pages[ids[1]]).toMatchObject({ title: "A1", parentId: ids[0] });
    expect(data.pages[ids[2]]).toMatchObject({ title: "A2", parentId: ids[0] });
    expect(data.pages[ids[1]].doc.content?.[0].attrs?.highlightId).toBe("h1");
    (data.pages[ids[1]].doc.content as JSONContent[]).push({ type: "paragraph" });
    expect(d.pages.A1.doc.content).toHaveLength(1);
  });
  it("keeps an auto-titled original's copy from being retitled by its first line", () => {
    const d = tree();
    d.pages.A = { ...d.pages.A, autoTitle: true };
    const { data, ids } = duplicateNote(d, "A");
    expect(data.pages[ids[0]].autoTitle).toBe(false);
    expect(data.pages[ids[1]].autoTitle).toBe(d.pages.A1.autoTitle);
  });
  it("puts a copy of a sub-note right after it under the same parent", () => {
    const { data, ids } = duplicateNote(tree(), "A1");
    expect(ids).toHaveLength(1);
    expect(data.order).toEqual(["A", "A1", ids[0], "A2", "B", "C"]);
    expect(data.pages[ids[0]]).toMatchObject({ title: "A1 copy", parentId: "A" });
  });
  it("returns no ids for an unknown note", () => {
    const d = tree();
    expect(duplicateNote(d, "zzz")).toEqual({ data: d, ids: [] });
  });
});

describe("moveNote", () => {
  it("moves a top-level note under another, after its last child", () => {
    const r = moveNote(tree(), "B", "A");
    expect(r.order).toEqual(["A", "A1", "A2", "B", "C"]);
    expect(r.pages.B.parentId).toBe("A");
    const r2 = moveNote(tree(), "C", "A");
    expect(r2.order).toEqual(["A", "A1", "A2", "C", "B"]);
    expect(r2.pages.C.parentId).toBe("A");
  });
  it("moves a sub-note to the top level, at the end", () => {
    const r = moveNote(tree(), "A1", null);
    expect(r.order).toEqual(["A", "A2", "B", "C", "A1"]);
    expect(r.pages.A1.parentId).toBeUndefined();
    expect("parentId" in r.pages.A1).toBe(false);
  });
  it("moves a sub-note to another parent", () => {
    const r = moveNote(tree(), "A1", "B");
    expect(r.order).toEqual(["A", "A2", "B", "A1", "C"]);
    expect(r.pages.A1.parentId).toBe("B");
  });
  it("refuses: self, own child, a child as target, a parent with children going under a note", () => {
    const d = tree();
    expect(moveNote(d, "A", "A")).toBe(d);
    expect(moveNote(d, "A", "A1")).toBe(d);
    expect(moveNote(d, "B", "A1")).toBe(d);
    expect(moveNote(d, "A", "B")).toBe(d);
    expect(moveNote(d, "zzz", null)).toBe(d);
  });
});

describe("deleteNote", () => {
  it("removes a parent with its children and reports their ids", () => {
    const d = tree();
    const { data, removed } = deleteNote(d, "A");
    expect(removed).toEqual(["A", "A1", "A2"]);
    expect(data.order).toEqual(["B", "C"]);
    expect(Object.keys(data.pages).sort()).toEqual(["B", "C"]);
    expect(data.highlights).toBe(d.highlights);
  });
  it("removes a sub-note and leaves its parent", () => {
    const { data, removed } = deleteNote(tree(), "A1");
    expect(removed).toEqual(["A1"]);
    expect(data.order).toEqual(["A", "A2", "B", "C"]);
    expect(data.pages.A).toBeDefined();
  });
});

describe("textbook edits", () => {
  const withBooks = (): NotebookData => {
    const d = tree();
    return {
      ...d,
      books: [
        { id: "b1", file: "a.pdf", title: "A", pageOffset: null, manualEntries: [] },
        { id: "b2", file: "a.pdf", title: "A dup", pageOffset: null, manualEntries: [] },
        { id: "b3", file: "c.pdf", title: "C", pageOffset: null, manualEntries: [] },
      ],
      highlights: [hl("h1"), { ...hl("h2"), bookId: "b3" }],
    };
  };
  it("renameTextbook trims, ignores blank, keeps the file", () => {
    const d = withBooks();
    const r = renameTextbook(d, "b3", "  New ");
    expect(r.books[2]).toMatchObject({ title: "New", file: "c.pdf" });
    expect(renameTextbook(d, "b3", " ")).toBe(d);
  });
  it("removeTextbook drops the book and its highlights, keeps quote text, records the file once", () => {
    const d = withBooks();
    const r = removeTextbook(d, "b1");
    expect(r.books.map((b) => b.id)).toEqual(["b2", "b3"]);
    expect(r.highlights.map((h) => h.id)).toEqual(["h2"]);
    const q = r.pages.A1.doc.content?.[0].attrs;
    expect(q?.text).toBe("kept");
    expect(q?.highlightId).toBeFalsy();
    expect(r.removedFiles).toEqual(["a.pdf"]);
    expect(removeTextbook(r, "b2").removedFiles).toEqual(["a.pdf"]);
  });
  it("removeTextbook ignores an unknown id", () => {
    const d = withBooks();
    expect(removeTextbook(d, "zzz")).toBe(d);
  });
  it("registerUnlistedTextbooks skips removed files", () => {
    const d = { ...emptyNotebook(), removedFiles: ["a.pdf"] };
    const r = registerUnlistedTextbooks(d, ["a.pdf", "b.pdf"]);
    expect(r.added.map((b) => b.file)).toEqual(["b.pdf"]);
  });
  it("addTextbook clears its file from removedFiles", () => {
    const d = { ...emptyNotebook(), removedFiles: ["a.pdf", "x.pdf"] };
    expect(addTextbook(d, { file: "a.pdf", title: "A" }).data.removedFiles).toEqual(["x.pdf"]);
  });
});

describe("highlight colour", () => {
  it("setHighlightColor changes only that highlight", () => {
    const d = { ...emptyNotebook(), highlights: [hl("h1"), hl("h2")] };
    const r = setHighlightColor(d, "h2", "pink");
    expect(r.highlights[0]).toBe(d.highlights[0]);
    expect(r.highlights[1].color).toBe("pink");
  });
  it("nextHlColor cycles yellow, teal, pink", () => {
    expect(nextHlColor("yellow")).toBe("teal");
    expect(nextHlColor("teal")).toBe("pink");
    expect(nextHlColor("pink")).toBe("yellow");
  });
});

describe("bookmarks", () => {
  const { data, book } = addTextbook(emptyNotebook(), { file: "c.pdf", title: "C" });
  it("toggles a bookmark on a page, and a second toggle removes it", () => {
    const on = toggleBookmark(data, book.id, 33, "Water");
    expect(on.books[0].bookmarks).toMatchObject([{ page: 33, title: "Water" }]);
    expect(toggleBookmark(on, book.id, 33, "Water").books[0].bookmarks).toEqual([]);
  });
  it("falls back to 'Page N' for a blank title", () => {
    expect(toggleBookmark(data, book.id, 7, "  ").books[0].bookmarks?.[0].title).toBe("Page 7");
  });
  it("lists bookmarks in page order and leaves other books alone", () => {
    const two = addTextbook(data, { file: "d.pdf", title: "D" });
    let d = toggleBookmark(two.data, book.id, 50, "B");
    d = toggleBookmark(d, book.id, 5, "A");
    expect(sortedBookmarks(d.books[0]).map((m) => m.page)).toEqual([5, 50]);
    expect(d.books[1].bookmarks).toBeUndefined();
  });
  it("removes and renames by id, ignoring a blank rename", () => {
    const d = toggleBookmark(data, book.id, 3, "Old");
    const id = d.books[0].bookmarks![0].id;
    expect(renameBookmark(d, book.id, id, " New ").books[0].bookmarks![0].title).toBe("New");
    expect(renameBookmark(d, book.id, id, "  ")).toBe(d);
    expect(removeBookmark(d, book.id, id).books[0].bookmarks).toEqual([]);
  });
  it("builds a default title from the chapter and printed page", () => {
    expect(defaultBookmarkTitle("2.2  Water", "31")).toBe("p. 31 · 2.2  Water");
    expect(defaultBookmarkTitle(undefined, "iv")).toBe("Page iv");
  });
});
