import type { JSONContent } from "@tiptap/core";
import { newId } from "./highlight";
import { unlinkHighlight } from "./quotes";
import type { ManualEntry, NotebookData, NotePage, NoteSection, Textbook } from "./types";

/** Pure edits on NotebookData. Every function returns a new object and leaves its input alone. */

const EMPTY_DOC = (): JSONContent => ({ type: "doc", content: [{ type: "paragraph" }] });

/** "cell.pdf" taken: "cell-2.pdf", then "cell-3.pdf". */
export function uniqueFileName(existing: string[], name: string): string {
  if (!existing.includes(name)) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${n}${ext}`;
    if (!existing.includes(candidate)) return candidate;
  }
}

export function addTextbook(data: NotebookData, input: { file: string; title: string }): { data: NotebookData; book: Textbook } {
  const book: Textbook = {
    id: newId(),
    file: uniqueFileName(data.books.map((b) => b.file), input.file),
    title: input.title,
    pageOffset: null,
    manualEntries: [],
  };
  return { data: { ...data, books: [...data.books, book] }, book };
}

/**
 * PDFs dropped into the textbooks folder in Finder are on disk but not in notes.json. Lists each
 * one the notebook doesn't know yet (by file name) so opening the notebook can pick them up.
 */
export function registerUnlistedTextbooks(data: NotebookData, filesInTextbooksFolder: string[]): { data: NotebookData; added: Textbook[] } {
  const known = new Set(data.books.map((b) => b.file));
  const added: Textbook[] = [];
  for (const file of [...filesInTextbooksFolder].sort((a, b) => a.localeCompare(b))) {
    if (!/\.pdf$/i.test(file) || file.startsWith(".") || known.has(file)) continue;
    added.push({ id: newId(), file, title: file.replace(/\.pdf$/i, ""), pageOffset: null, manualEntries: [] });
  }
  return added.length ? { data: { ...data, books: [...data.books, ...added] }, added } : { data, added };
}

export function addSection(data: NotebookData, title: string): { data: NotebookData; section: NoteSection } {
  const section: NoteSection = { id: newId(), title, pageIds: [] };
  return { data: { ...data, sections: [...data.sections, section] }, section };
}

/** A page with no chosen section goes in the first one; with no sections at all, a section called "Notes" is made. */
export function addPage(data: NotebookData, sectionId: string | null, title = "Untitled", now = Date.now()): { data: NotebookData; page: NotePage } {
  let next = data;
  if (next.sections.length === 0) next = addSection(next, "Notes").data;
  const target = next.sections.find((s) => s.id === sectionId) ?? next.sections[0];
  const page: NotePage = { id: newId(), title, created: now, doc: EMPTY_DOC(), autoTitle: true };
  return {
    data: {
      ...next,
      sections: next.sections.map((s) => (s.id === target.id ? { ...s, pageIds: [...s.pageIds, page.id] } : s)),
      pages: { ...next.pages, [page.id]: page },
    },
    page,
  };
}

/** Section order first, then any page no section lists. */
export function pagesInOrder(data: NotebookData): NotePage[] {
  const listed = new Set<string>();
  const out: NotePage[] = [];
  for (const s of data.sections) for (const id of s.pageIds) if (data.pages[id] && !listed.has(id)) { listed.add(id); out.push(data.pages[id]); }
  for (const p of Object.values(data.pages)) if (!listed.has(p.id)) out.push(p);
  return out;
}

export function updatePageDoc(data: NotebookData, pageId: string, doc: JSONContent): NotebookData {
  const page = data.pages[pageId];
  if (!page) return data;
  return { ...data, pages: { ...data.pages, [pageId]: { ...page, doc } } };
}

/**
 * Folds the live doc of each open note into the notebook, so saving keeps every note that is open,
 * not just the one with focus. Ids that no longer exist are skipped; an empty map returns `data` itself.
 */
export function applyLiveDocs(data: NotebookData, live: ReadonlyMap<string, JSONContent>): NotebookData {
  let next = data;
  for (const [pageId, doc] of live) {
    if (!next.pages[pageId]) continue;
    next = updatePageDoc(next, pageId, doc);
    next = { ...next, pages: { ...next.pages, [pageId]: applyAutoTitle(next.pages[pageId], doc) } };
  }
  return next;
}

const textOf = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(textOf).join(""));

/** First non-empty line of a document, at most 60 characters, or null when it has no text. */
export function pageTitleFromDoc(doc: JSONContent): string | null {
  for (const block of doc.content ?? []) {
    const t = textOf(block).trim();
    if (t) return t.slice(0, 60);
  }
  return null;
}

/** While a page is auto-titled (it has not been renamed), its title follows the first line of text. */
export function applyAutoTitle(page: NotePage, doc: JSONContent): NotePage {
  if (page.autoTitle !== true) return page;
  const title = pageTitleFromDoc(doc);
  return title && title !== page.title ? { ...page, title } : page;
}

/** Removes the highlight and unlinks its quotes on every page; the quotes keep their text and page. */
export function deleteHighlight(data: NotebookData, id: string): NotebookData {
  return {
    ...data,
    highlights: data.highlights.filter((h) => h.id !== id),
    pages: Object.fromEntries(Object.entries(data.pages).map(([k, p]) => [k, { ...p, doc: unlinkHighlight(p.doc, id) }])),
  };
}

const mapBook = (data: NotebookData, bookId: string, fn: (b: Textbook) => Textbook): NotebookData =>
  ({ ...data, books: data.books.map((b) => (b.id === bookId ? fn(b) : b)) });

export const setBookOffset = (data: NotebookData, bookId: string, offset: number | null): NotebookData =>
  mapBook(data, bookId, (b) => ({ ...b, pageOffset: offset }));

export const addManualEntry = (data: NotebookData, bookId: string, entry: ManualEntry): NotebookData =>
  mapBook(data, bookId, (b) => ({ ...b, manualEntries: [...b.manualEntries, entry] }));
