/**
 * Remembered notebooks and what was open in each, kept in localStorage (the only scan is the one-level look inside the notebooks folder, in notebookFolder.ts).
 * Storage is passed in, so this stays free of the DOM and can be tested with a Map.
 */

export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void }

export interface RecentNotebook { folder: string; name: string; /** Shown instead of name when set; never touches the folder. */ customName?: string; books: number; notes: number; /** Cached copy of the notebook's own tags so the switcher can filter without opening each one. */ tags?: string[]; openedAt: number; /** The semester folder it sits in (from the folder scan; never stored). */ section?: string | null; /** Set only on list entries found in the notebooks folder that were never opened here (no counts yet); never stored. */ fresh?: boolean }
export interface OpenState { bookId: string | null; pageIds: string[]; activePageId: string | null }

export const RECENT = "pdfnotes.recent";
const OPEN = "pdfnotes.open";
export const NB_FOLDER = "pdfnotes.notebooksFolder";

function readJson(store: KeyValueStore, key: string): unknown {
  try {
    const raw = store.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function loadRecent(store: KeyValueStore): RecentNotebook[] {
  const v = readJson(store, RECENT);
  if (!Array.isArray(v)) return [];
  return v.filter((r): r is RecentNotebook => !!r && typeof r.folder === "string" && typeof r.name === "string");
}

const writeRecent = (store: KeyValueStore, list: RecentNotebook[]) => {
  try { store.setItem(RECENT, JSON.stringify(list)); } catch { /* storage full or blocked: recents are a convenience */ }
};

/** Most recent first, one entry per folder. Counts are cached here at last open (designer's call). */
export function touchRecent(store: KeyValueStore, entry: Omit<RecentNotebook, "openedAt">, now = Date.now(), max = 20): void {
  const all = loadRecent(store);
  const old = all.find((r) => r.folder === entry.folder);
  const customName = old?.customName;
  const tags = entry.tags ?? old?.tags;
  const rest = all.filter((r) => r.folder !== entry.folder);
  writeRecent(store, [{ ...entry, ...(customName ? { customName } : {}), ...(tags?.length ? { tags } : {}), openedAt: now }, ...rest].slice(0, max));
}

/** Refreshes a notebook's cached counts as it changes. Nothing else about the entry moves (not its order, time or name). */
export function updateCounts(store: KeyValueStore, folder: string, counts: { books: number; notes: number }): void {
  const list = loadRecent(store);
  const at = list.findIndex((r) => r.folder === folder);
  if (at === -1 || (list[at].books === counts.books && list[at].notes === counts.notes)) return;
  writeRecent(store, list.map((r, i) => (i === at ? { ...r, books: counts.books, notes: counts.notes } : r)));
}

/** Refreshes a notebook's cached tags (an empty list clears them). */
export function updateTags(store: KeyValueStore, folder: string, tags: string[]): void {
  const list = loadRecent(store);
  if (!list.some((r) => r.folder === folder)) return;
  writeRecent(store, list.map((r) => {
    if (r.folder !== folder) return r;
    const { tags: _old, ...rest } = r;
    void _old;
    return tags.length ? { ...rest, tags } : rest;
  }));
}

export const displayName = (r: RecentNotebook): string => r.customName ?? r.name;

/** Sets the name shown for a notebook (display only). An empty name goes back to the folder's own name. */
export function renameNotebook(store: KeyValueStore, folder: string, name: string): void {
  const list = loadRecent(store);
  if (!list.some((r) => r.folder === folder)) return;
  const n = name.trim();
  writeRecent(store, list.map((r) => {
    if (r.folder !== folder) return r;
    const { customName: _old, ...rest } = r;
    return n ? { ...rest, customName: n } : rest;
  }));
}

export function forgetNotebook(store: KeyValueStore, folder: string): void {
  writeRecent(store, loadRecent(store).filter((r) => r.folder !== folder));
}

const validOpen = (s: unknown): s is OpenState => {
  const o = s as OpenState | null;
  return !!o && (o.bookId === null || typeof o.bookId === "string") && Array.isArray(o.pageIds) && o.pageIds.every((x) => typeof x === "string")
    && (o.activePageId === null || typeof o.activePageId === "string");
};

export function loadOpenState(store: KeyValueStore, folder: string): OpenState | null {
  const all = readJson(store, OPEN);
  if (!all || typeof all !== "object") return null;
  const s = (all as Record<string, unknown>)[folder];
  return validOpen(s) ? s : null;
}

export function rememberOpenState(store: KeyValueStore, folder: string, state: OpenState): void {
  const all = readJson(store, OPEN);
  const base = all && typeof all === "object" && !Array.isArray(all) ? (all as Record<string, unknown>) : {};
  try { store.setItem(OPEN, JSON.stringify({ ...base, [folder]: state })); } catch { /* convenience only */ }
}

/** The folder new notebooks go in and the Open dialog starts in; null until the owner sets one. */
export function loadNotebooksFolder(store: KeyValueStore): string | null {
  try {
    const v = store.getItem(NB_FOLDER);
    return v && v.trim() ? v : null;
  } catch {
    return null;
  }
}

export function saveNotebooksFolder(store: KeyValueStore, folder: string): void {
  try { store.setItem(NB_FOLDER, folder); } catch { /* storage blocked: the folder just gets asked again */ }
}
