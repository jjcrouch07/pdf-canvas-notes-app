import { colorOf } from "./highlight";
import type { Highlight, HlColor, Textbook } from "./types";

export type HlTab = "all" | "page" | "unused";

export interface HlFilter {
  tab: HlTab;
  color: HlColor | null;
  query: string;
  /** Open textbook and its current file page, for the "This page" tab. */
  openBookId: string | null;
  currentPage: number;
  quotedIds: ReadonlySet<string>;
}

type CountScope = Pick<HlFilter, "openBookId" | "currentPage" | "quotedIds">;

const onPage = (h: Highlight, f: CountScope): boolean => h.bookId === f.openBookId && h.page === f.currentPage;

/** Highlights for the dock, sorted by page then creation time. */
export function filterHighlights(all: Highlight[], f: HlFilter): Highlight[] {
  const needle = f.query.trim().toLowerCase();
  return all
    .filter((h) => (f.tab === "page" ? onPage(h, f) : f.tab === "unused" ? !f.quotedIds.has(h.id) : true))
    .filter((h) => !f.color || colorOf(h) === f.color)
    .filter((h) => !needle || h.text.toLowerCase().includes(needle))
    .sort((a, b) => a.page - b.page || a.created - b.created);
}

/** Tab badges; search and colour do not change them. */
export function tabCounts(all: Highlight[], f: CountScope): { all: number; page: number; unused: number } {
  return {
    all: all.length,
    page: all.filter((h) => onPage(h, f)).length,
    unused: all.filter((h) => !f.quotedIds.has(h.id)).length,
  };
}

/** Items grouped per textbook in notebook order; textbooks with no items are left out. */
export function groupByBook(items: Highlight[], books: Textbook[]): { book: Textbook; items: Highlight[] }[] {
  return books
    .map((book) => ({ book, items: items.filter((h) => h.bookId === book.id) }))
    .filter((g) => g.items.length > 0);
}
