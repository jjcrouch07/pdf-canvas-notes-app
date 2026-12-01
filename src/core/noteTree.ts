import type { NotePage } from "./types";

/**
 * Notes used to nest (a `parentId` on a sub-note). They no longer do: every note is top-level, in `order`.
 * Strips any `parentId` an older file still carries; `fixed` counts how many it removed. Nothing else changes.
 */
export function flattenNotes(pages: Record<string, NotePage>): { pages: Record<string, NotePage>; fixed: number } {
  let fixed = 0;
  const next: Record<string, NotePage> = {};
  for (const [id, page] of Object.entries(pages)) {
    if (page.parentId === undefined) { next[id] = page; continue; }
    const { parentId: _drop, ...rest } = page;
    void _drop;
    next[id] = rest as NotePage;
    fixed++;
  }
  return fixed === 0 ? { pages, fixed } : { pages: next, fixed };
}

/**
 * Repairs a hand-edited or damaged notes file: every page is in `order` exactly once and ids with no page
 * are dropped. `fixed` counts those repairs. Old sub-notes are flattened quietly (not counted: nothing was wrong).
 */
export function normalizeNotes(pages: Record<string, NotePage>, order: unknown): { pages: Record<string, NotePage>; order: string[]; fixed: number } {
  let fixed = 0;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of Array.isArray(order) ? order : []) {
    if (typeof id !== "string" || !(id in pages) || seen.has(id)) { fixed++; continue; }
    seen.add(id);
    out.push(id);
  }
  for (const id of Object.keys(pages)) if (!seen.has(id)) { seen.add(id); out.push(id); fixed++; }
  return { pages: flattenNotes(pages).pages, order: out, fixed };
}
