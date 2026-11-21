/**
 * Notebooks that live in the saved notebooks folder. Pure: the file system is passed in, so this has no Tauri in it.
 * The folder is scanned one level deep only, never recursively.
 */
import type { KeyValueStore, RecentNotebook } from "./recent";

export interface ScanFs {
  /** Names and kinds of what is directly inside a folder. */
  readDir(path: string): Promise<{ name: string; isDirectory: boolean }[]>;
  exists(path: string): Promise<boolean>;
}

const join = (parent: string, name: string) => `${parent.replace(/\/+$/, "")}/${name}`;

/** Subfolders that look like notebooks (they have textbooks/ or notes.json), sorted by name. Never throws. */
export async function scanNotebooks(fs: ScanFs, parent: string): Promise<{ folder: string; name: string }[]> {
  let entries: { name: string; isDirectory: boolean }[];
  try { entries = await fs.readDir(parent); } catch { return []; }
  const found: { folder: string; name: string }[] = [];
  for (const e of entries) {
    if (!e.isDirectory || e.name.startsWith(".")) continue;
    const folder = join(parent, e.name);
    try {
      if ((await fs.exists(join(folder, "textbooks"))) || (await fs.exists(join(folder, "notes.json")))) found.push({ folder, name: e.name });
    } catch { /* unreadable subfolder: not a notebook as far as we can tell */ }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What the switcher lists. With no notebooks folder set, the remembered notebooks as they are. With one set, only the
 * notebooks inside it (hidden ones left out): opened ones first by recency with their saved name and counts, then new ones by name.
 */
export function listNotebooks(recent: RecentNotebook[], scanned: { folder: string; name: string }[], notebooksFolder: string | null, hidden: string[]): RecentNotebook[] {
  if (!notebooksFolder) return recent;
  const skip = new Set(hidden);
  const known = new Map(recent.map((r) => [r.folder, r]));
  const out: RecentNotebook[] = scanned.filter((s) => !skip.has(s.folder)).map((s) => known.get(s.folder) ?? { folder: s.folder, name: s.name, books: 0, notes: 0, openedAt: 0, fresh: true });
  return out.sort((a, b) => (b.openedAt - a.openedAt) || a.name.localeCompare(b.name));
}

const HIDDEN = "pdfnotes.hiddenNotebooks";

export function loadHidden(store: KeyValueStore): string[] {
  try {
    const v: unknown = JSON.parse(store.getItem(HIDDEN) ?? "null");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

const saveHidden = (store: KeyValueStore, list: string[]) => { try { store.setItem(HIDDEN, JSON.stringify(list)); } catch { /* convenience only */ } };

export function hideNotebook(store: KeyValueStore, folder: string): void {
  const list = loadHidden(store);
  if (!list.includes(folder)) saveHidden(store, [...list, folder]);
}

/** Opening or creating a notebook on purpose brings it back into the list. */
export function unhideNotebook(store: KeyValueStore, folder: string): void {
  const list = loadHidden(store);
  if (list.includes(folder)) saveHidden(store, list.filter((f) => f !== folder));
}
