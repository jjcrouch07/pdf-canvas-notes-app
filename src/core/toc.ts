import type { ManualEntry } from "./types";

/**
 * Table of contents to contents entries. resolveOutline is ported from the Obsidian
 * plugin's toc-sections.ts. Entries are what `@` chapter tags point at; there are no
 * chapter documents (the owner writes their own note pages).
 */

export interface TocEntry {
  title: string;
  /** 1-based file page, or null when the destination could not be resolved. */
  page: number | null;
  /** 0 for a top-level entry. */
  level: number;
  hasChildren: boolean;
}

interface OutlineNode { title: string; dest?: unknown; items?: OutlineNode[] }

/** The slice of a pdf.js document that resolveOutline needs. */
export interface OutlineSource {
  getOutline(): Promise<OutlineNode[] | null>;
  getDestination(name: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
}

async function resolvePage(doc: OutlineSource, dest: unknown): Promise<number | null> {
  try {
    const explicit = typeof dest === "string" ? await doc.getDestination(dest) : (dest as unknown[] | null | undefined);
    const ref = explicit?.[0];
    if (ref === undefined || ref === null) return null;
    const index = await doc.getPageIndex(ref);
    return typeof index === "number" ? index + 1 : null;
  } catch {
    return null;
  }
}

/** Walks the outline tree. Unresolvable entries keep `page: null` instead of vanishing. */
export async function resolveOutline(doc: OutlineSource): Promise<TocEntry[]> {
  const nodes = (await doc.getOutline()) ?? [];
  const entries: TocEntry[] = [];
  const walk = async (items: OutlineNode[], level: number): Promise<void> => {
    for (const item of items) {
      entries.push({
        title: item.title.trim() || "Untitled",
        page: await resolvePage(doc, item.dest),
        level,
        hasChildren: !!item.items?.length,
      });
      if (item.items?.length) await walk(item.items, level + 1);
    }
  };
  await walk(nodes, 0);
  return entries;
}

/** `page` is the 1-based file page. */
export interface ContentsEntry { id: string; title: string; page: number; level: number }

const slug = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * Outline entries (unresolved ones dropped) merged with manual entries, which sit at level 0
 * in page order. Exact duplicates (same title and page) collapse to the first. Ids are
 * `<page>:<slug>:<n>`, n counting earlier entries with the same page and slug.
 */
export function contentsEntries(entries: TocEntry[], manual: ManualEntry[]): ContentsEntry[] {
  const list: { title: string; page: number; level: number }[] = [];
  for (const x of entries) if (x.page !== null) list.push({ title: x.title, page: x.page, level: x.level });
  for (const m of [...manual].sort((a, b) => a.page - b.page)) {
    const at = list.findIndex((x) => x.page > m.page);
    list.splice(at === -1 ? list.length : at, 0, { title: m.title, page: m.page, level: 0 });
  }
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const out: ContentsEntry[] = [];
  for (const x of list) {
    const dup = `${x.page}\u0000${x.title}`;
    if (seen.has(dup)) continue;
    seen.add(dup);
    const key = `${x.page}:${slug(x.title)}`;
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    out.push({ id: `${key}:${n}`, title: x.title, page: x.page, level: x.level });
  }
  return out;
}

/**
 * The entry the page falls under (the last entry starting at or before it), then its ancestors:
 * deepest first. [] before the first entry.
 */
export function entryChain(entries: ContentsEntry[], filePage: number): ContentsEntry[] {
  let at = -1;
  for (let i = 0; i < entries.length; i++) if (entries[i].page <= filePage) at = i;
  if (at === -1) return [];
  const chain = [entries[at]];
  let level = entries[at].level;
  for (let i = at - 1; i >= 0 && level > 0; i--) {
    if (entries[i].level < level) {
      chain.push(entries[i]);
      level = entries[i].level;
    }
  }
  return chain;
}

/** For the @ menu: titles starting with the query first, then other substring matches. */
export function filterEntries(entries: ContentsEntry[], query: string): ContentsEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  const starts = entries.filter((x) => x.title.toLowerCase().startsWith(q));
  const rest = entries.filter((x) => !x.title.toLowerCase().startsWith(q) && x.title.toLowerCase().includes(q));
  return [...starts, ...rest];
}

/** Ids of the entries that have sub-entries (the next entry sits deeper). */
export function parentIds(entries: ContentsEntry[]): string[] {
  return entries.filter((e, i) => i + 1 < entries.length && entries[i + 1].level > e.level).map((e) => e.id);
}

/** Ids of an entry's ancestors, nearest first. [] for a top-level or unknown entry. */
export function ancestorIds(entries: ContentsEntry[], id: string): string[] {
  const at = entries.findIndex((e) => e.id === id);
  if (at === -1) return [];
  const out: string[] = [];
  let level = entries[at].level;
  for (let i = at - 1; i >= 0 && level > 0; i--) {
    if (entries[i].level < level) { out.push(entries[i].id); level = entries[i].level; }
  }
  return out;
}

/** The entries to list when `folded` parents hide their sub-entries. */
export function visibleEntries(entries: ContentsEntry[], folded: ReadonlySet<string>): ContentsEntry[] {
  const out: ContentsEntry[] = [];
  let hideBelow = Infinity;
  for (const e of entries) {
    if (e.level > hideBelow) continue;
    hideBelow = Infinity;
    out.push(e);
    if (folded.has(e.id)) hideBelow = e.level;
  }
  return out;
}
