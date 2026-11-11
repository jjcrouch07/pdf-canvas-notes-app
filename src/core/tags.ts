import type { JSONContent } from "@tiptap/core";
import { nextQuoteIndex } from "./quotes";
import type { ContentsEntry } from "./toc";

/**
 * Helpers over TipTap JSON for chapter tags (`chapterTag` inline atoms, written with `@`).
 * A tag covers its own top-level block and everything below it on the page until the next tag's block.
 */

export const TAG_NODE = "chapterTag";

export interface TagInfo { bookId: string; entryId: string; title: string; page: number; block: number }
export interface TagRegion { bookId: string; entryId: string; fromBlock: number; toBlock: number }
export interface TagSpot { pageId: string; block: number; entryId: string }

function collect(node: JSONContent, block: number, out: TagInfo[]): void {
  if (node.type === TAG_NODE && node.attrs) {
    out.push({
      bookId: String(node.attrs.bookId),
      entryId: String(node.attrs.entryId),
      title: String(node.attrs.title ?? ""),
      page: Number(node.attrs.page),
      block,
    });
  }
  node.content?.forEach((child) => collect(child, block, out));
}

/** Tags in document order; `block` is the index of the top-level block that holds the tag. */
export function findTags(doc: JSONContent): TagInfo[] {
  const out: TagInfo[] = [];
  (doc.content ?? []).forEach((block, i) => collect(block, i, out));
  return out;
}

/** toBlock is exclusive. Two tags in one block: the earlier one's region is empty. */
export function taggedRegions(doc: JSONContent): TagRegion[] {
  const tags = findTags(doc);
  const blocks = doc.content?.length ?? 0;
  return tags.map((t, i) => ({
    bookId: t.bookId,
    entryId: t.entryId,
    fromBlock: t.block,
    toBlock: i + 1 < tags.length ? tags[i + 1].block : blocks,
  }));
}

/** Where the chain's entries are tagged: deepest entry first, then page order, then block order. */
export function spotsForChain(pages: { id: string; doc: JSONContent }[], bookId: string, chain: ContentsEntry[]): TagSpot[] {
  const perPage = pages.map((p) => ({ id: p.id, tags: findTags(p.doc).filter((t) => t.bookId === bookId) }));
  const spots: TagSpot[] = [];
  for (const entry of chain) {
    for (const p of perPage) {
      for (const t of p.tags) if (t.entryId === entry.id) spots.push({ pageId: p.id, block: t.block, entryId: entry.id });
    }
  }
  return spots;
}

export function taggedEntryIds(pages: { doc: JSONContent }[], bookId: string): Set<string> {
  const ids = new Set<string>();
  for (const p of pages) for (const t of findTags(p.doc)) if (t.bookId === bookId) ids.add(t.entryId);
  return ids;
}

/** Same cycle as quotes: null starts at 0, then +1 modulo count; -1 when there are none. */
export const nextSpotIndex = nextQuoteIndex;
