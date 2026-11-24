import type { JSONContent } from "@tiptap/core";
import { newId } from "./highlight";
import { noteTree } from "./noteTree";
import { unlinkHighlight } from "./quotes";
import type { Bookmark, HlColor, ManualEntry, NotebookData, NotePage, Textbook } from "./types";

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
  return { data: { ...data, books: [...data.books, book], removedFiles: data.removedFiles.filter((f) => f !== book.file) }, book };
}

/**
 * PDFs dropped into the textbooks folder in Finder are on disk but not in notes.json. Lists each
 * one the notebook doesn't know yet (by file name) so opening the notebook can pick them up.
 */
export function registerUnlistedTextbooks(data: NotebookData, filesInTextbooksFolder: string[]): { data: NotebookData; added: Textbook[] } {
  const known = new Set([...data.books.map((b) => b.file), ...data.removedFiles]);
  const added: Textbook[] = [];
  for (const file of [...filesInTextbooksFolder].sort((a, b) => a.localeCompare(b))) {
    if (!/\.pdf$/i.test(file) || file.startsWith(".") || known.has(file)) continue;
    added.push({ id: newId(), file, title: file.replace(/\.pdf$/i, ""), pageOffset: null, manualEntries: [] });
  }
  return added.length ? { data: { ...data, books: [...data.books, ...added] }, added } : { data, added };
}

/**
 * Adds an empty, auto-titled note. With a top-level `parentId` it becomes a sub-note, placed right
 * after that parent's last child; any other `parentId` (null, unknown, or a sub-note) makes it top-level, last.
 */
export function addNote(data: NotebookData, parentId: string | null, title = "Untitled", now = Date.now()): { data: NotebookData; page: NotePage } {
  const parent = parentId === null ? undefined : data.pages[parentId];
  const isChild = !!parent && !parent.parentId;
  const page: NotePage = { id: newId(), title, created: now, doc: EMPTY_DOC(), autoTitle: true, ...(isChild ? { parentId: parent.id } : {}) };
  let order = [...data.order, page.id];
  if (isChild) {
    let at = data.order.indexOf(parent.id);
    data.order.forEach((id, i) => { if (data.pages[id]?.parentId === parent.id) at = Math.max(at, i); });
    order = [...data.order.slice(0, at + 1), page.id, ...data.order.slice(at + 1)];
  }
  return { data: { ...data, order, pages: { ...data.pages, [page.id]: page } }, page };
}

/** Depth-first: a note, its sub-notes, the next note. */
export function pagesInOrder(data: NotebookData): NotePage[] {
  return noteTree(data).flatMap((n) => [n.page, ...n.children]);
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

/** A book's bookmarks in page order. */
export const sortedBookmarks = (book: Textbook): Bookmark[] => [...(book.bookmarks ?? [])].sort((a, b) => a.page - b.page);

/** Bookmarks the page when it has none, otherwise removes the bookmark on it. A blank title falls back to "Page N". */
export function toggleBookmark(data: NotebookData, bookId: string, page: number, title: string): NotebookData {
  return mapBook(data, bookId, (b) => {
    const marks = b.bookmarks ?? [];
    if (marks.some((m) => m.page === page)) return { ...b, bookmarks: marks.filter((m) => m.page !== page) };
    return { ...b, bookmarks: [...marks, { id: newId(), page, title: title.trim() || `Page ${page}` }] };
  });
}

export const removeBookmark = (data: NotebookData, bookId: string, id: string): NotebookData =>
  mapBook(data, bookId, (b) => ({ ...b, bookmarks: (b.bookmarks ?? []).filter((m) => m.id !== id) }));

/** A blank title is ignored. */
export function renameBookmark(data: NotebookData, bookId: string, id: string, title: string): NotebookData {
  const t = title.trim();
  if (!t) return data;
  return mapBook(data, bookId, (b) => ({ ...b, bookmarks: (b.bookmarks ?? []).map((m) => (m.id === id ? { ...m, title: t } : m)) }));
}

/** "Water" when the page sits under a chapter, otherwise "Page 33" using the printed label. */
export const defaultBookmarkTitle = (chapterTitle: string | undefined, label: string): string =>
  chapterTitle?.trim() ? `${label ? `p. ${label} · ` : ""}${chapterTitle.trim()}` : `Page ${label}`;

/** Renames a note. A blank title is ignored; a renamed note stops following its first line. */
export function renameNote(data: NotebookData, id: string, title: string): NotebookData {
  const page = data.pages[id];
  const t = title.trim();
  if (!page || !t) return data;
  return { ...data, pages: { ...data.pages, [id]: { ...page, title: t, autoTitle: false } } };
}

/** Ids of a note and its sub-notes, in `order`. */
const groupIds = (data: NotebookData, id: string): string[] =>
  data.order.filter((x) => x === id || data.pages[x]?.parentId === id);

/**
 * Copies a note and its sub-notes (fresh ids, deep-copied docs). The top copy is titled "<title> copy"
 * and sits right after the original group; a copied sub-note sits right after its original.
 * `ids[0]` is the copy of `id`.
 */
export function duplicateNote(data: NotebookData, id: string, now = Date.now()): { data: NotebookData; ids: string[] } {
  const src = data.pages[id];
  if (!src) return { data, ids: [] };
  const members = src.parentId ? [id] : groupIds(data, id);
  const copyId = new Map(members.map((m) => [m, newId()]));
  const pages = { ...data.pages };
  for (const m of members) {
    const p = data.pages[m];
    pages[copyId.get(m)!] = {
      ...p,
      id: copyId.get(m)!,
      title: m === id ? `${p.title} copy` : p.title,
      ...(m === id ? { autoTitle: false } : {}),
      created: now,
      doc: structuredClone(p.doc),
      ...(!src.parentId && p.parentId ? { parentId: copyId.get(p.parentId)! } : {}),
    };
  }
  const ids = members.map((m) => copyId.get(m)!);
  const last = Math.max(...members.map((m) => data.order.indexOf(m)));
  return { data: { ...data, pages, order: [...data.order.slice(0, last + 1), ...ids, ...data.order.slice(last + 1)] }, ids };
}

/**
 * Moves a note under a top-level note (after its last child) or to the top level (end of the list).
 * Unchanged for: unknown ids, itself, its own sub-note, a target that is itself a sub-note, or a note
 * with sub-notes going under another note.
 */
export function moveNote(data: NotebookData, id: string, newParentId: string | null): NotebookData {
  const page = data.pages[id];
  if (!page) return data;
  if (newParentId === null) {
    if (!page.parentId) return data;
    const { parentId: _drop, ...rest } = page;
    void _drop;
    return { ...data, pages: { ...data.pages, [id]: rest as NotePage }, order: [...data.order.filter((x) => x !== id), id] };
  }
  const parent = data.pages[newParentId];
  if (!parent || newParentId === id || parent.parentId || page.parentId === newParentId) return data;
  if (data.order.some((x) => data.pages[x]?.parentId === id)) return data;
  const rest = data.order.filter((x) => x !== id);
  let at = rest.indexOf(newParentId);
  rest.forEach((x, i) => { if (data.pages[x]?.parentId === newParentId) at = i; });
  rest.splice(at + 1, 0, id);
  return { ...data, order: rest, pages: { ...data.pages, [id]: { ...page, parentId: newParentId } } };
}

/** Removes a note and its sub-notes. Highlights are left alone. */
export function deleteNote(data: NotebookData, id: string): { data: NotebookData; removed: string[] } {
  if (!data.pages[id]) return { data, removed: [] };
  const removed = data.pages[id].parentId ? [id] : groupIds(data, id);
  const gone = new Set(removed);
  return {
    data: { ...data, order: data.order.filter((x) => !gone.has(x)), pages: Object.fromEntries(Object.entries(data.pages).filter(([k]) => !gone.has(k))) },
    removed,
  };
}

/** Display name only; the file name is untouched. A blank title is ignored. */
export function renameTextbook(data: NotebookData, id: string, title: string): NotebookData {
  const t = title.trim();
  return t ? mapBook(data, id, (b) => ({ ...b, title: t })) : data;
}

/** Drops a book and its highlights (quotes keep their text, lose the link) and remembers its file so a rescan skips it. */
export function removeTextbook(data: NotebookData, id: string): NotebookData {
  const book = data.books.find((b) => b.id === id);
  if (!book) return data;
  let next = data.highlights.filter((h) => h.bookId === id).reduce((d, h) => deleteHighlight(d, h.id), data);
  next = { ...next, books: next.books.filter((b) => b.id !== id) };
  return next.removedFiles.includes(book.file) ? next : { ...next, removedFiles: [...next.removedFiles, book.file] };
}

export function setHighlightColor(data: NotebookData, id: string, color: HlColor): NotebookData {
  return { ...data, highlights: data.highlights.map((h) => (h.id === id ? { ...h, color } : h)) };
}

const HL_CYCLE: HlColor[] = ["yellow", "teal", "pink"];
export const nextHlColor = (c: HlColor): HlColor => HL_CYCLE[(HL_CYCLE.indexOf(c) + 1) % HL_CYCLE.length];
