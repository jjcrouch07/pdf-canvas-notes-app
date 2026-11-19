import { describe, expect, it } from "vitest";
import { addPage, addTextbook } from "../../src/core/notebookOps";
import { emptyNotebook } from "../../src/core/notebook";
import type { BookTab, NoteTab } from "../../src/workspace/model";
import { tabTitle } from "../../src/ui/workspace/tabTitle";

const bookTab = (bookId: string, copy: number): BookTab => ({ kind: "book", id: `t${copy}`, bookId, page: 1, zoom: 1, rail: "off", copy, search: "" });
const noteTab = (pageId: string): NoteTab => ({ kind: "note", id: "n1", pageId, zoom: 1 });

describe("tabTitle", () => {
  const { data: withBook, book } = addTextbook(emptyNotebook(), { file: "algebra.pdf", title: "Algebra Basics" });
  const { data, page } = addPage(withBook, null, "Practice Set", 1);

  it("names a book tab by its title and numbers copies after the first", () => {
    expect(tabTitle(bookTab(book.id, 1), data)).toBe("Algebra Basics");
    expect(tabTitle(bookTab(book.id, 2), data)).toBe("Algebra Basics (2)");
  });

  it("names a note tab by its page title, read from the current data so a rename shows at once", () => {
    expect(tabTitle(noteTab(page.id), data)).toBe("Practice Set");
    const renamed = { ...data, pages: { ...data.pages, [page.id]: { ...data.pages[page.id], title: "Review Set" } } };
    expect(tabTitle(noteTab(page.id), renamed)).toBe("Review Set");
  });

  it("falls back to a plain name when the item is gone", () => {
    expect(tabTitle(bookTab("missing", 1), data)).toBe("Textbook");
    expect(tabTitle(noteTab("missing"), data)).toBe("Untitled");
  });
});
