import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { insertNote, moveNote, stripLinks } from "../../src/core/moveNote";
import type { NotebookData, NotePage } from "../../src/core/types";

const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (t: string): JSONContent => ({ type: "text", text: t });
const page = (id: string, title: string, ...blocks: JSONContent[]): NotePage => ({ id, title, created: 1, doc: { type: "doc", content: blocks } });
const nb = (...pages: NotePage[]): NotebookData => ({
  books: [], order: pages.map((p) => p.id), pages: Object.fromEntries(pages.map((p) => [p.id, p])), highlights: [], removedFiles: [],
});

describe("stripLinks", () => {
  it("turns a chapter tag into its title as plain text", () => {
    const d: JSONContent = { type: "doc", content: [para(text("see "), { type: "chapterTag", attrs: { bookId: "b", entryId: "e", title: "Water", page: 4 } })] };
    expect(stripLinks(d)).toEqual({ type: "doc", content: [para(text("see "), text("Water"))] });
  });
  it("turns a highlight quote into a plain quote with the same text", () => {
    const d: JSONContent = { type: "doc", content: [{ type: "highlightQuote", attrs: { highlightId: "h1", text: "kept words", page: 3, bookId: "b" } }] };
    expect(stripLinks(d)).toEqual({ type: "doc", content: [{ type: "blockquote", content: [para(text("kept words"))] }] });
  });
  it("leaves other content alone and does not change its input", () => {
    const d: JSONContent = { type: "doc", content: [para(text("plain"))] };
    const copy = structuredClone(d);
    expect(stripLinks(d)).toEqual(copy);
    expect(d).toEqual(copy);
  });
  it("drops a chapter tag with no title", () => {
    const d: JSONContent = { type: "doc", content: [para(text("a"), { type: "chapterTag", attrs: { title: "" } })] };
    expect(stripLinks(d)).toEqual({ type: "doc", content: [para(text("a"))] });
  });
});

describe("insertNote", () => {
  it("appends the page to the end of the target order", () => {
    const t = insertNote(nb(page("x", "X")), page("n", "Moved"));
    expect(t.order).toEqual(["x", "n"]);
    expect(t.pages.n.title).toBe("Moved");
  });
  it("gives the page a new id when the target already has that id", () => {
    const t = insertNote(nb(page("n", "Existing")), page("n", "Moved"));
    expect(t.order).toHaveLength(2);
    expect(Object.keys(t.pages)).toHaveLength(2);
    expect(t.pages.n.title).toBe("Existing");
    const newId = t.order[1];
    expect(newId).not.toBe("n");
    expect(t.pages[newId].id).toBe(newId);
    expect(t.pages[newId].title).toBe("Moved");
  });
});

describe("moveNote", () => {
  it("moves the note: gone from the source, last in the target, links stripped", () => {
    const src = nb(page("a", "A"), page("n", "N", { type: "highlightQuote", attrs: { highlightId: "h", text: "q", page: 1, bookId: "b" } }));
    const r = moveNote(src, nb(page("x", "X")), "n")!;
    expect(r.source.order).toEqual(["a"]);
    expect(r.source.pages.n).toBeUndefined();
    expect(r.target.order[r.target.order.length - 1]).toBe(r.page.id);
    expect(JSON.stringify(r.target.pages[r.page.id].doc)).not.toContain("highlightQuote");
  });
  it("returns null for an unknown id", () => {
    expect(moveNote(nb(page("a", "A")), nb(), "nope")).toBeNull();
  });
});
