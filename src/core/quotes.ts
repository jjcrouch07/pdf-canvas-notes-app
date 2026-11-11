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
