import { addTag, allTags, normalizeTag, removeTag } from "./labels";
import { setNoteTags } from "./notebookOps";
import type { NotebookData } from "./types";

/**
 * The notebook's list of note tags (Test 1, Midterm). Notes may only use tags from it. (`tags` on the notebook
 * itself is a different thing: Gen-Ed, Major.) The list is the stored `noteTags` plus any tag already on a note,
 * so old files and notes moved in from another notebook need no migration; every change below stores it back.
 */

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function noteTagList(data: NotebookData): string[] {
  const stored = data.noteTags ?? [];
  const used = allTags(Object.values(data.pages).map((p) => p.tags));
  return used.reduce((list, t) => addTag(list, t), stored.reduce((list, t) => addTag(list, t), [] as string[]));
}

export function noteTagCount(data: NotebookData, tag: string): number {
  return Object.values(data.pages).filter((p) => (p.tags ?? []).some((t) => same(t, tag))).length;
}

/** Stores the list back (the key is removed when empty). */
function withList(data: NotebookData, list: string[]): NotebookData {
  const { noteTags: _old, ...rest } = data;
  void _old;
  return list.length ? { ...rest, noteTags: list } : rest;
}

export function createNoteTag(data: NotebookData, raw: string): NotebookData {
  if (!normalizeTag(raw)) return data;
  return withList(data, addTag(noteTagList(data), raw));
}

export function toggleNoteTag(data: NotebookData, pageId: string, tag: string): NotebookData {
  const page = data.pages[pageId];
  const list = noteTagList(data);
  const listed = list.find((t) => same(t, tag));
  if (!page || !listed) return data;
  const has = (page.tags ?? []).some((t) => same(t, listed));
  const next = has ? removeTag(page.tags, listed) : addTag(page.tags, listed);
  return withList(setNoteTags(data, pageId, next), list);
}

export function renameNoteTag(data: NotebookData, from: string, to: string): NotebookData {
  const name = normalizeTag(to);
  const list = noteTagList(data);
  const old = list.find((t) => same(t, from));
  if (!name || !old) return data;
  if (list.some((t) => same(t, name) && !same(t, old))) return data;
  let next = data;
  for (const [id, p] of Object.entries(data.pages)) {
    if (!(p.tags ?? []).some((t) => same(t, old))) continue;
    next = setNoteTags(next, id, addTag(removeTag(p.tags, old), name));
  }
  return withList(next, list.map((t) => (t === old ? name : t)));
}

export function deleteNoteTag(data: NotebookData, tag: string): NotebookData {
  let next = data;
  for (const [id, p] of Object.entries(data.pages)) {
    if ((p.tags ?? []).some((t) => same(t, tag))) next = setNoteTags(next, id, removeTag(p.tags, tag));
  }
  return withList(next, removeTag(noteTagList(data), tag));
}
