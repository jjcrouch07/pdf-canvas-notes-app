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

/** Finds where a highlight is quoted: the preferred chapter first, then any other. */
export function locateQuotes(
  notes: Record<string, JSONContent>,
  id: string,
  preferredKey?: number,
): { key: number; indices: number[] } | null {
  const keys = Object.keys(notes).sort((a, b) => (Number(a) === preferredKey ? -1 : Number(b) === preferredKey ? 1 : Number(a) - Number(b)));
  for (const k of keys) {
    const indices = findQuotes(notes[k], id);
    if (indices.length) return { key: Number(k), indices };
  }
  return null;
}
