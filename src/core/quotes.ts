import type { JSONContent } from "@tiptap/core";

/** Helpers over TipTap JSON for highlight quotes. Quote indices count every quote node in document order. */

export const QUOTE_NODE = "highlightQuote";

function walk(node: JSONContent, visit: (n: JSONContent) => void): void {
  visit(node);
  node.content?.forEach((child) => walk(child, visit));
}

function quotes(doc: JSONContent): JSONContent[] {
  const out: JSONContent[] = [];
  walk(doc, (n) => { if (n.type === QUOTE_NODE) out.push(n); });
  return out;
}

export function findQuotes(doc: JSONContent, id: string): number[] {
  const hits: number[] = [];
  quotes(doc).forEach((q, i) => { if (q.attrs?.highlightId === id) hits.push(i); });
  return hits;
}

export function quotesOnPage(doc: JSONContent, page: number): { id: string; index: number }[] {
  const hits: { id: string; index: number }[] = [];
  quotes(doc).forEach((q, index) => {
    if (q.attrs?.page === page && typeof q.attrs.highlightId === "string") hits.push({ id: q.attrs.highlightId, index });
  });
  return hits;
}

/** Quotes of a deleted highlight keep their text and page but lose the link. Pure: returns a copy. */
export function unlinkHighlight(doc: JSONContent, id: string): JSONContent {
  const copy = (n: JSONContent): JSONContent => {
    const out: JSONContent = { ...n };
    if (n.attrs) out.attrs = { ...n.attrs };
    if (n.content) out.content = n.content.map(copy);
    if (out.type === QUOTE_NODE && out.attrs?.highlightId === id) out.attrs = { ...out.attrs, highlightId: null };
    return out;
  };
  return copy(doc);
}

/** Cycles through `count` matches: null starts at 0, then +1 modulo count; -1 when there are none. */
export function nextQuoteIndex(count: number, last: number | null): number {
  if (count <= 0) return -1;
  return last === null ? 0 : (last + 1) % count;
}

export interface QuoteSpot { pageId: string; index: number }

type NotePageDoc = { id: string; doc: JSONContent };

/** Where a highlight is quoted across note pages: the current page first, then page order. `index` is the quote's order within its page. */
export function findQuotesAcross(pages: NotePageDoc[], id: string, currentPageId: string | null): QuoteSpot[] {
  const ordered = [...pages.filter((p) => p.id === currentPageId), ...pages.filter((p) => p.id !== currentPageId)];
  return ordered.flatMap((p) => findQuotes(p.doc, id).map((index) => ({ pageId: p.id, index })));
}

/**
 * Linked quotes for one textbook page, in page then document order. A quote made without a book
 * (older quotes) counts only when `allowUnknownBook` is set, which the caller does for a notebook with one textbook.
 */
export function quotesOnFilePage(pages: NotePageDoc[], bookId: string, filePage: number, allowUnknownBook = false): QuoteSpot[] {
  const spots: QuoteSpot[] = [];
  for (const p of pages) {
    quotes(p.doc).forEach((q, index) => {
      const book = (q.attrs?.bookId as string | null | undefined) ?? null;
      const rightBook = book === bookId || (book === null && allowUnknownBook);
      if (rightBook && q.attrs?.page === filePage && typeof q.attrs.highlightId === "string") spots.push({ pageId: p.id, index });
    });
  }
  return spots;
}

/**
 * Where to start cycling through `spots` (from findQuotesAcross with no current page, so the order stays
 * the same on every click): the first spot on the current page, else the first spot. -1 when there are none.
 */
export function firstSpotOnPage(spots: QuoteSpot[], currentPageId: string | null): number {
  if (spots.length === 0) return -1;
  const at = currentPageId === null ? -1 : spots.findIndex((s) => s.pageId === currentPageId);
  return at >= 0 ? at : 0;
}
