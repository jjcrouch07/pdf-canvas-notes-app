import { newId } from "./highlight";
import { migrateSectionsToNotes } from "./migrate";
import { normalizeNotes } from "./noteTree";
import { noteTagList } from "./noteTags";
import type { Highlight, NotebookData, NotePage, Textbook } from "./types";

/**
 * Notebook folder storage: notes.json (version 3) {version, books, order, pages, removedFiles} and
 * annotations.json (version 2) {version, highlights}. Textbook PDFs live in textbooks/.
 * Saves are atomic (write a temp file, then rename). A bad file is never silently overwritten:
 * corrupt files and files from the old spike format (version 1) are moved aside, and files from a
 * newer app version are left alone and saving over them is refused.
 */

export interface NotebookFs {
  /** Path is relative to the notebook folder. Resolves null when the file does not exist. */
  readText(rel: string): Promise<string | null>;
  writeText(rel: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
}

const NOTES_VERSION = 3;
const ANNOTATIONS_VERSION = 2;
const NOTES = "notes.json";
const ANNOTATIONS = "annotations.json";

export const emptyNotebook = (): NotebookData => ({ books: [], order: [], pages: {}, highlights: [], removedFiles: [] });

export const textbookPath = (book: Textbook): string => `textbooks/${book.file}`;

type Read =
  | { state: "missing" }
  | { state: "newer" }
  | { state: "older" }
  | { state: "migrate"; text: string; value: Record<string, unknown> }
  | { state: "corrupt" }
  | { state: "ok"; value: Record<string, unknown> };

async function readJson(fs: NotebookFs, name: string, version: number, migrateFrom?: number): Promise<Read> {
  const text = await fs.readText(name);
  if (text === null) return { state: "missing" };
  try {
    const value = JSON.parse(text) as unknown;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return { state: "corrupt" };
    const v = (value as Record<string, unknown>).version;
    if (typeof v !== "number") return { state: "corrupt" };
    if (v > version) return { state: "newer" };
    if (v === migrateFrom) return { state: "migrate", text, value: value as Record<string, unknown> };
    if (v < version) return { state: "older" };
    return { state: "ok", value: value as Record<string, unknown> };
  } catch {
    return { state: "corrupt" };
  }
}

async function quarantine(fs: NotebookFs, name: string): Promise<string> {
  const aside = `${name}.corrupt-${Date.now()}`;
  await fs.rename(name, aside);
  return `${name} could not be read. It was kept as ${aside} and this notebook started that file empty.`;
}

async function setAsideOld(fs: NotebookFs, name: string): Promise<string> {
  const aside = `${name}.v1-${Date.now()}`;
  await fs.rename(name, aside);
  return `${name} was made by an earlier version of this app and can't be opened. It was kept as ${aside} and this notebook started that file empty.`;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** First free of notes.v2.json.bak, .bak.1, .bak.2; never overwrites an earlier backup. */
async function backupV2(fs: NotebookFs, text: string): Promise<string> {
  for (const name of ["notes.v2.json.bak", "notes.v2.json.bak.1", "notes.v2.json.bak.2"]) {
    if ((await fs.readText(name)) === null) { await fs.writeText(name, text); return name; }
  }
  const name = `notes.v2.json.bak.${Date.now()}`;
  await fs.writeText(name, text);
  return name;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export async function loadNotebook(fs: NotebookFs): Promise<{ data: NotebookData; warnings: string[]; migrated: boolean }> {
  const data = emptyNotebook();
  const warnings: string[] = [];
  let migrated = false;

  const notes = await readJson(fs, NOTES, NOTES_VERSION, 2);
  if (notes.state === "corrupt") warnings.push(await quarantine(fs, NOTES));
  else if (notes.state === "older") warnings.push(await setAsideOld(fs, NOTES));
  else if (notes.state === "newer") warnings.push(`${NOTES} is from a newer version of this app, so it was not loaded and will not be changed.`);
  else if (notes.state === "ok" || notes.state === "migrate") {
    const isV2 = notes.state === "migrate";
    const { books, sections, order, pages } = notes.value;
    if (!Array.isArray(books) || (isV2 && !Array.isArray(sections)) || !isObject(pages)) warnings.push(await quarantine(fs, NOTES));
    else {
      data.books = (books as Partial<Textbook>[]).filter(isObject).map((b) => ({
        ...b,
        manualEntries: Array.isArray(b.manualEntries) ? b.manualEntries : [],
        bookmarks: Array.isArray(b.bookmarks)
          ? b.bookmarks.filter((m) => isObject(m) && typeof m.id === "string" && typeof m.page === "number" && typeof m.title === "string")
          : [],
        pageOffset: typeof b.pageOffset === "number" ? b.pageOffset : null,
      })) as Textbook[];
      const removed = notes.value.removedFiles;
      data.removedFiles = Array.isArray(removed) && removed.every((x) => typeof x === "string") ? (removed as string[]) : [];
      const tags = notes.value.tags;
      if (Array.isArray(tags) && tags.length > 0 && tags.every((x) => typeof x === "string")) data.tags = tags as string[];
      const noteTags = notes.value.noteTags;
      if (Array.isArray(noteTags) && noteTags.length > 0 && noteTags.every((x) => typeof x === "string")) data.noteTags = noteTags as string[];
      let noDoc = 0;
      let loadedPages = Object.fromEntries(
        Object.entries(pages as Record<string, NotePage>).map(([id, page]) => {
          if (isObject(page) && isObject(page.doc)) return [id, page];
          noDoc++;
          return [id, { ...(isObject(page) ? page : { id, title: "Untitled", created: 0 }), doc: { type: "doc", content: [{ type: "paragraph" }] } }];
        }),
      ) as Record<string, NotePage>;
      if (noDoc > 0) warnings.push(`${noDoc} note${noDoc === 1 ? " had" : "s had"} no readable content and ${noDoc === 1 ? "was" : "were"} opened empty.`);
      let rawOrder: unknown = order;
      let dropped = 0;
      if (isV2) {
        const m = migrateSectionsToNotes(sections as unknown[], loadedPages, Date.now(), newId);
        loadedPages = m.pages;
        rawOrder = m.order;
        dropped = m.dropped;
        const backup = await backupV2(fs, notes.text);
        warnings.push(`Your notes were updated to the new format. The old file was kept as ${backup}.`);
        migrated = true;
      }
      const fixedNotes = normalizeNotes(loadedPages, rawOrder);
      data.pages = fixedNotes.pages;
      data.order = fixedNotes.order;
      if (fixedNotes.fixed > 0 || dropped > 0) {
        const n = fixedNotes.fixed + dropped;
        warnings.push(`${n} ${plural(n, "problem", "problems")} in the notes list ${plural(n, "was", "were")} repaired${dropped > 0 ? `; ${dropped} ${plural(dropped, "page", "pages")} listed in a section could not be found and ${plural(dropped, "was", "were")} left out` : ""}.`);
      }
    }
  }

  const ann = await readJson(fs, ANNOTATIONS, ANNOTATIONS_VERSION);
  if (ann.state === "corrupt") warnings.push(await quarantine(fs, ANNOTATIONS));
  else if (ann.state === "older") warnings.push(await setAsideOld(fs, ANNOTATIONS));
  else if (ann.state === "newer") warnings.push(`${ANNOTATIONS} is from a newer version of this app, so it was not loaded and will not be changed.`);
  else if (ann.state === "ok") {
    if (!Array.isArray(ann.value.highlights)) warnings.push(await quarantine(fs, ANNOTATIONS));
    else {
      const all = ann.value.highlights as unknown[];
      const good = all.filter((h): h is Highlight => isObject(h) && typeof h.id === "string" && typeof h.bookId === "string" && typeof h.page === "number" && typeof h.text === "string" && Array.isArray(h.rects));
      data.highlights = good;
      if (good.length < all.length) warnings.push(`${all.length - good.length} highlight${all.length - good.length === 1 ? "" : "s"} in ${ANNOTATIONS} could not be read and ${all.length - good.length === 1 ? "was" : "were"} left out.`);
    }
  }

  // Tags only used on notes join the list now, so they stay when their last note goes.
  const list = noteTagList(data);
  if (list.length > 0) data.noteTags = list;
  return { data, warnings, migrated };
}

async function atomicSave(fs: NotebookFs, name: string, version: number, payload: unknown): Promise<void> {
  const existing = await readJson(fs, name, version);
  if (existing.state === "newer") throw new Error(`${name} is from a newer version of this app; refusing to overwrite it`);
  await fs.writeText(`${name}.tmp`, JSON.stringify(payload, null, 2));
  await fs.rename(`${name}.tmp`, name);
}

export const saveNotes = (fs: NotebookFs, data: NotebookData): Promise<void> =>
  atomicSave(fs, NOTES, NOTES_VERSION, { version: NOTES_VERSION, books: data.books, order: data.order, pages: data.pages, removedFiles: data.removedFiles, ...(data.tags?.length ? { tags: data.tags } : {}), ...(data.noteTags?.length ? { noteTags: data.noteTags } : {}) });

export const saveAnnotations = (fs: NotebookFs, data: NotebookData): Promise<void> =>
  atomicSave(fs, ANNOTATIONS, ANNOTATIONS_VERSION, { version: ANNOTATIONS_VERSION, highlights: data.highlights });
