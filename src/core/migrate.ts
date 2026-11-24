import type { NotePage } from "./types";

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Version 2 had sections holding pages. Each section becomes a parent note (reusing the section id
 * unless a page has it) and its pages become sub-notes. Pages no section lists follow as top-level
 * notes. A page listed twice stays under the first section; ids with no page are counted in `dropped`.
 */
export function migrateSectionsToNotes(
  sections: unknown[],
  pages: Record<string, NotePage>,
  now: number,
  newId: () => string,
): { pages: Record<string, NotePage>; order: string[]; dropped: number } {
  const out: Record<string, NotePage> = { ...pages };
  const order: string[] = [];
  const placed = new Set<string>();
  let dropped = 0;
  for (const raw of sections) {
    if (!isObject(raw)) continue;
    const { pageIds, id: sectionId, title, ...extra } = raw;
    let id = typeof sectionId === "string" && !(sectionId in pages) && !(sectionId in out) ? sectionId : newId();
    while (id in out) id = newId();
    out[id] = {
      ...extra,
      id,
      title: typeof title === "string" ? title : "Untitled",
      created: now,
      doc: { type: "doc", content: [{ type: "paragraph" }] },
      autoTitle: false,
    };
    order.push(id);
    for (const pid of Array.isArray(pageIds) ? pageIds : []) {
      if (typeof pid !== "string" || !(pid in pages)) { dropped++; continue; }
      if (placed.has(pid)) continue;
      placed.add(pid);
      out[pid] = { ...pages[pid], parentId: id };
      order.push(pid);
    }
  }
  for (const pid of Object.keys(pages)) if (!placed.has(pid)) order.push(pid);
  return { pages: out, order, dropped };
}
