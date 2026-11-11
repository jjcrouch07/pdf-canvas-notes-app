import type { Chapter, Settings } from "./types";

/**
 * Table of contents to chapters. resolveOutline/tocLevels are ported from the Obsidian
 * plugin's toc-sections.ts; the chapter rules come from the design spec.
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

type Placed = TocEntry & { page: number };
const placed = (entries: TocEntry[]): Placed[] => entries.filter((x): x is Placed => x.page !== null);

export function tocLevels(entries: TocEntry[]): number[] {
  return Array.from(new Set(placed(entries).map((x) => x.level))).sort((a, b) => a - b);
}

/** Level 0, unless every top-level entry is a "Part" wrapper, then level 1. */
export function defaultChapterLevel(entries: TocEntry[]): number {
  const all = placed(entries);
  const top = all.filter((x) => x.level === 0);
  return top.length > 0 && top.every((x) => x.hasChildren) && all.some((x) => x.level === 1) ? 1 : 0;
}

function starts(entries: TocEntry[], level: number, pageCount: number): { title: string; page: number }[] {
  return placed(entries)
    .filter((x) => x.level === level && x.page >= 1 && x.page <= pageCount)
    .sort((a, b) => a.page - b.page)
    .map((x) => ({ title: x.title, page: x.page }));
}

export function buildChapters(i: {
  entries: TocEntry[];
  level: number | null;
  manual: Settings["manualChapters"];
  pageCount: number;
}): Chapter[] {
  const wanted = i.level ?? defaultChapterLevel(i.entries);
  let picks = starts(i.entries, wanted, i.pageCount);
  if (picks.length === 0) picks = starts(i.entries, defaultChapterLevel(i.entries), i.pageCount);
  if (picks.length === 0) {
    picks = i.manual
      .filter((m) => m.page >= 1 && m.page <= i.pageCount)
      .sort((a, b) => a.page - b.page);
  }
  const seen = new Set<number>();
  picks = picks.filter((p) => (seen.has(p.page) ? false : (seen.add(p.page), true)));
  if (picks.length === 0) picks = [{ title: "Notes", page: 1 }];
  else if (picks[0].page > 1) picks = [{ title: "Front matter", page: 1 }, ...picks];
  return picks.map((p, n) => ({
    key: p.page,
    title: p.title,
    startPage: p.page,
    endPage: n + 1 < picks.length ? picks[n + 1].page - 1 : i.pageCount,
  }));
}

export function chapterForPage(chapters: Chapter[], filePage: number): Chapter {
  const hit = chapters.find((c) => filePage >= c.startPage && filePage <= c.endPage);
  if (hit) return hit;
  return filePage < chapters[0].startPage ? chapters[0] : chapters[chapters.length - 1];
}

const hasContent = (doc: import("@tiptap/core").JSONContent): boolean =>
  (doc.content ?? []).some((n) => (n.type !== "paragraph" ? true : (n.content?.length ?? 0) > 0));

/** Note keys that no longer match any chapter (after a TOC level change) but still hold content. */
export function orphanNoteKeys(chapters: Chapter[], notes: Record<string, import("@tiptap/core").JSONContent>): number[] {
  const live = new Set(chapters.map((c) => String(c.key)));
  return Object.entries(notes)
    .filter(([k, doc]) => !live.has(k) && hasContent(doc))
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);
}
