/**
 * Free-form tags on notebooks (the class: Gen-Ed, Major) and on notes (the test material it covers).
 * Tags match case-insensitively and keep the spelling they were first typed with. (`tags.ts` is chapter tags.)
 */

/** Trimmed, single-spaced; null when nothing is left. */
export function normalizeTag(raw: string): string | null {
  const t = raw.trim().replace(/\s+/g, " ");
  return t === "" ? null : t;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function addTag(tags: readonly string[] | undefined, raw: string): string[] {
  const list = [...(tags ?? [])];
  const t = normalizeTag(raw);
  if (!t || list.some((x) => same(x, t))) return list;
  return [...list, t];
}

export const removeTag = (tags: readonly string[] | undefined, tag: string): string[] => (tags ?? []).filter((x) => !same(x, tag));

/** Every distinct tag across the lists, first spelling kept, sorted. */
export function allTags(lists: ReadonlyArray<readonly string[] | undefined>): string[] {
  const out: string[] = [];
  for (const list of lists) for (const t of list ?? []) if (!out.some((x) => same(x, t))) out.push(t);
  return out.sort((a, b) => a.localeCompare(b));
}

/** One group per tag (an item sits under each of its tags), sorted by tag; untagged items last under `tag: null`. */
export function groupByTag<T>(items: readonly T[], tagsOf: (item: T) => readonly string[] | undefined): { tag: string | null; items: T[] }[] {
  const names = allTags(items.map(tagsOf));
  const groups = names.map((tag) => ({ tag: tag as string | null, items: items.filter((i) => (tagsOf(i) ?? []).some((t) => same(t, tag))) }));
  const none = items.filter((i) => (tagsOf(i) ?? []).length === 0);
  return none.length ? [...groups, { tag: null, items: none }] : groups;
}
