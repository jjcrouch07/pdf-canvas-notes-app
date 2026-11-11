import type { Highlight, NotebookData, Settings } from "./types";

/**
 * Notebook folder storage: notes.json {version, settings, chapters} and
 * annotations.json {version, highlights}. Saves are atomic (write a temp file, then rename).
 * A bad file is never silently overwritten: corrupt files are moved aside, files from a
 * newer app version are left alone and saving over them is refused.
 */

export interface NotebookFs {
  /** Path is relative to the notebook folder. Resolves null when the file does not exist. */
  readText(rel: string): Promise<string | null>;
  writeText(rel: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
}

const VERSION = 1;
const NOTES = "notes.json";
const ANNOTATIONS = "annotations.json";

const defaultSettings = (): Settings => ({ pageOffset: null, tocLevel: null, manualChapters: [] });

export const emptyNotebook = (): NotebookData => ({ settings: defaultSettings(), notes: {}, highlights: [] });

type Read =
  | { state: "missing" }
  | { state: "newer" }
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

export async function loadNotebook(fs: NotebookFs): Promise<{ data: NotebookData; warnings: string[] }> {
  const data = emptyNotebook();
  const warnings: string[] = [];

  const notes = await readJson(fs, NOTES);
  if (notes.state === "corrupt") warnings.push(await quarantine(fs, NOTES));
  else if (notes.state === "newer") warnings.push(`${NOTES} is from a newer version of this app, so it was not loaded and will not be changed.`);
  else if (notes.state === "ok") {
    const chapters = notes.value.chapters;
    if (typeof chapters !== "object" || chapters === null || Array.isArray(chapters)) warnings.push(await quarantine(fs, NOTES));
    else {
      data.notes = chapters as NotebookData["notes"];
      data.settings = { ...defaultSettings(), ...((notes.value.settings as Partial<Settings>) ?? {}) };
    }
  }

  const ann = await readJson(fs, ANNOTATIONS);
  if (ann.state === "corrupt") warnings.push(await quarantine(fs, ANNOTATIONS));
  else if (ann.state === "newer") warnings.push(`${ANNOTATIONS} is from a newer version of this app, so it was not loaded and will not be changed.`);
  else if (ann.state === "ok") {
    if (!Array.isArray(ann.value.highlights)) warnings.push(await quarantine(fs, ANNOTATIONS));
    else data.highlights = ann.value.highlights as Highlight[];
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
  atomicSave(fs, NOTES, { version: VERSION, settings: data.settings, chapters: data.notes });

export const saveAnnotations = (fs: NotebookFs, data: NotebookData): Promise<void> =>
  atomicSave(fs, ANNOTATIONS, { version: VERSION, highlights: data.highlights });
