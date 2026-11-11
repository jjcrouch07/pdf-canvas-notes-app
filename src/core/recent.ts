/**
 * Remembered notebooks and what was open in each, kept in localStorage (the app never scans the disk).
 * Storage is passed in, so this stays free of the DOM and can be tested with a Map.
 */

export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void }

export interface RecentNotebook { folder: string; name: string; books: number; notes: number; openedAt: number }
export interface OpenState { bookId: string | null; pageIds: string[]; activePageId: string | null }

const RECENT = "pdfnotes.recent";
const OPEN = "pdfnotes.open";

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
  const rest = loadRecent(store).filter((r) => r.folder !== entry.folder);
  writeRecent(store, [{ ...entry, openedAt: now }, ...rest].slice(0, max));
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
