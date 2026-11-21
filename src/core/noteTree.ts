import type { NotebookData, NotePage } from "./types";

export interface NoteNode { page: NotePage; children: NotePage[] }

/** Top-level notes in `order`, each with its sub-notes in `order`. */
export function noteTree(data: NotebookData): NoteNode[] {
  const nodes = new Map<string, NoteNode>();
  const out: NoteNode[] = [];
  for (const id of data.order) {
    const page = data.pages[id];
    if (page && !page.parentId) {
      const node = { page, children: [] };
      nodes.set(id, node);
      out.push(node);
    }
  }
  for (const id of data.order) {
    const page = data.pages[id];
    if (page?.parentId) nodes.get(page.parentId)?.children.push(page);
  }
  return out;
}

/**
 * Repairs a hand-edited or damaged notes file: every page is in `order` exactly once, ids with no page
 * are dropped, and a `parentId` must point at an existing top-level page. `fixed` counts repairs.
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
  const next: Record<string, NotePage> = {};
  for (const [id, page] of Object.entries(pages)) {
    const parent = page.parentId === undefined ? undefined : pages[page.parentId];
    if (page.parentId !== undefined && (!parent || parent.parentId !== undefined)) {
      const { parentId: _drop, ...rest } = page;
      void _drop;
      next[id] = rest as NotePage;
      fixed++;
    } else next[id] = page;
  }
  return { pages: next, order: out, fixed };
}
