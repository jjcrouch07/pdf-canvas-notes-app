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

export interface ScannedNotebook { folder: string; name: string; /** The semester folder it sits in, or null when it is directly in the notebooks folder. */ section: string | null }

const looksLikeNotebook = async (fs: ScanFs, folder: string): Promise<boolean> => {
  try { return (await fs.exists(join(folder, "textbooks"))) || (await fs.exists(join(folder, "notes.json"))); } catch { return false; }
};

/**
 * Notebooks in the notebooks folder: subfolders with textbooks/ or notes.json (section null), and the same one level
 * further down inside any other subfolder, which then is that notebook's section. Never deeper. A folder that is a
 * notebook is not searched for more. Dot folders and unreadable folders are skipped. Sorted by name. Never throws.
 */
export async function scanNotebooks(fs: ScanFs, parent: string): Promise<ScannedNotebook[]> {
  let entries: { name: string; isDirectory: boolean }[];
  try { entries = await fs.readDir(parent); } catch { return []; }
  const found: ScannedNotebook[] = [];
  for (const e of entries) {
    if (!e.isDirectory || e.name.startsWith(".")) continue;
    const folder = join(parent, e.name);
    if (await looksLikeNotebook(fs, folder)) { found.push({ folder, name: e.name, section: null }); continue; }
    let inner: { name: string; isDirectory: boolean }[];
    try { inner = await fs.readDir(folder); } catch { continue; }
    for (const c of inner) {
      if (!c.isDirectory || c.name.startsWith(".")) continue;
      const child = join(folder, c.name);
      if (await looksLikeNotebook(fs, child)) found.push({ folder: child, name: c.name, section: e.name });
    }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Makes a section (semester) folder inside the notebooks folder and returns its path. A folder that is already there
 * and is not a notebook is reused (one made in Finder, or left by a create that failed half way). Throws a readable Error
 * for a bad name or a name that is already a notebook.
 */
export async function createSection(fs: { exists(path: string): Promise<boolean>; mkdir(path: string): Promise<void> }, parent: string, name: string): Promise<string> {
  const n = name.trim();
  if (!n) throw new Error("Give the section a name.");
  if (/[\\/]/.test(n) || n === "." || n === ".." || n.startsWith(".")) throw new Error("A section name can't contain slashes or start with a dot.");
  const folder = join(parent, n);
  if (await fs.exists(folder)) {
    if ((await fs.exists(join(folder, "textbooks"))) || (await fs.exists(join(folder, "notes.json")))) throw new Error(`${n} is already a notebook, not a section. Use another name.`);
    return folder;
  }
  await fs.mkdir(folder);
  return folder;
}

/**
 * What the switcher lists. With no notebooks folder set, the remembered notebooks as they are. With one set, only the
 * notebooks inside it (hidden ones left out): opened ones first by recency with their saved name and counts, then new ones by name.
 */
export function listNotebooks(recent: RecentNotebook[], scanned: ScannedNotebook[], notebooksFolder: string | null, hidden: string[]): RecentNotebook[] {
  if (!notebooksFolder) return recent;
  const skip = new Set(hidden);
  const known = new Map(recent.map((r) => [r.folder, r]));
  const out: RecentNotebook[] = scanned.filter((s) => !skip.has(s.folder)).map((s) => ({ ...(known.get(s.folder) ?? { folder: s.folder, name: s.name, books: 0, notes: 0, openedAt: 0, fresh: true }), section: s.section }));
  return out.sort((a, b) => (b.openedAt - a.openedAt) || a.name.localeCompare(b.name));
}

export const HIDDEN = "pdfnotes.hiddenNotebooks";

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
