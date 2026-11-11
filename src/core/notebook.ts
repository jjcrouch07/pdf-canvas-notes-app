import type { Highlight, NotebookData, NotePage, NoteSection, Textbook } from "./types";

/**
 * Notebook folder storage (version 2): notes.json {version, books, sections, pages} and
 * annotations.json {version, highlights}. Textbook PDFs live in textbooks/.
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

const VERSION = 2;
const NOTES = "notes.json";
const ANNOTATIONS = "annotations.json";

export const emptyNotebook = (): NotebookData => ({ books: [], sections: [], pages: {}, highlights: [] });

export const textbookPath = (book: Textbook): string => `textbooks/${book.file}`;

type Read =
  | { state: "missing" }
  | { state: "newer" }
  | { state: "older" }
  | { state: "corrupt" }
  | { state: "ok"; value: Record<string, unknown> };

async function readJson(fs: NotebookFs, name: string): Promise<Read> {
  const text = await fs.readText(name);
  if (text === null) return { state: "missing" };
  try {
    const value = JSON.parse(text) as unknown;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return { state: "corrupt" };
    const v = (value as Record<string, unknown>).version;
    if (typeof v !== "number") return { state: "corrupt" };
    if (v > VERSION) return { state: "newer" };
    if (v < VERSION) return { state: "older" };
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

export async function loadNotebook(fs: NotebookFs): Promise<{ data: NotebookData; warnings: string[] }> {
  const data = emptyNotebook();
  const warnings: string[] = [];

  const notes = await readJson(fs, NOTES);
  if (notes.state === "corrupt") warnings.push(await quarantine(fs, NOTES));
  else if (notes.state === "older") warnings.push(await setAsideOld(fs, NOTES));
  else if (notes.state === "newer") warnings.push(`${NOTES} is from a newer version of this app, so it was not loaded and will not be changed.`);
  else if (notes.state === "ok") {
    const { books, sections, pages } = notes.value;
    if (!Array.isArray(books) || !Array.isArray(sections) || !isObject(pages)) warnings.push(await quarantine(fs, NOTES));
    else {
      data.books = (books as Partial<Textbook>[]).filter(isObject).map((b) => ({
        ...b,
        manualEntries: Array.isArray(b.manualEntries) ? b.manualEntries : [],
        pageOffset: typeof b.pageOffset === "number" ? b.pageOffset : null,
      })) as Textbook[];
      let noDoc = 0;
      data.pages = Object.fromEntries(
        Object.entries(pages as Record<string, NotePage>).map(([id, page]) => {
          if (isObject(page) && isObject(page.doc)) return [id, page];
          noDoc++;
          return [id, { ...(isObject(page) ? page : { id, title: "Untitled", created: 0 }), doc: { type: "doc", content: [{ type: "paragraph" }] } }];
        }),
      ) as Record<string, NotePage>;
      if (noDoc > 0) warnings.push(`${noDoc} note${noDoc === 1 ? " had" : "s had"} no readable content and ${noDoc === 1 ? "was" : "were"} opened empty.`);
      let dropped = 0;
      data.sections = (sections as Partial<NoteSection>[]).filter(isObject).map((s) => {
        const listed = Array.isArray(s.pageIds) ? s.pageIds : [];
        const pageIds = listed.filter((id) => id in data.pages);
        dropped += listed.length - pageIds.length;
        return { ...s, pageIds } as NoteSection;
      });
      if (dropped > 0) warnings.push(`${dropped} page${dropped === 1 ? "" : "s"} listed in a section could not be found and ${dropped === 1 ? "was" : "were"} left out.`);
    }
  }

  const ann = await readJson(fs, ANNOTATIONS);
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

  return { data, warnings };
}

async function atomicSave(fs: NotebookFs, name: string, payload: unknown): Promise<void> {
  const existing = await readJson(fs, name);
  if (existing.state === "newer") throw new Error(`${name} is from a newer version of this app; refusing to overwrite it`);
  await fs.writeText(`${name}.tmp`, JSON.stringify(payload, null, 2));
  await fs.rename(`${name}.tmp`, name);
}

export const saveNotes = (fs: NotebookFs, data: NotebookData): Promise<void> =>
  atomicSave(fs, NOTES, { version: VERSION, books: data.books, sections: data.sections, pages: data.pages });

export const saveAnnotations = (fs: NotebookFs, data: NotebookData): Promise<void> =>
  atomicSave(fs, ANNOTATIONS, { version: VERSION, highlights: data.highlights });
