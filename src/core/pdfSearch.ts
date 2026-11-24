/** The text items of a pdf.js page (text items carry `str`; marked-content items do not). */
interface TextItems { items: readonly object[] }

export interface SearchHit {
  /** 1-based file page. */
  page: number;
  /** Position of the hit among the hits on that page, from 0. */
  index: number;
}

/**
 * The strings of a page's text items that have text, in order, empty ones included. This is the same list pdf.js's
 * text layer keeps (`textContentItemsStr`), so offsets found here land on the spans the reader sees.
 */
export const pageStrings = (items: readonly object[]): string[] => items.flatMap((i) => ("str" in i && typeof i.str === "string" ? [i.str] : []));

/** One string for the page: the items joined by a single space. */
export const pageText = (strs: readonly string[]): string => strs.join(" ");

/** Start offsets of every case-insensitive, plain-text, non-overlapping match of `query` in `text`. */
export function findAll(text: string, query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hay = text.toLowerCase();
  const out: number[] = [];
  for (let at = hay.indexOf(q); at !== -1; at = hay.indexOf(q, at + q.length)) out.push(at);
  return out;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Reports every match in the document, page by page. Stops quietly when `signal` aborts, and lets the UI breathe every 10 pages. */
export async function searchPdf(
  pdf: { numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<TextItems> }> },
  query: string,
  opts: { signal: AbortSignal; onHit: (h: SearchHit) => void },
): Promise<void> {
  if (!query.trim()) return;
  for (let n = 1; n <= pdf.numPages; n++) {
    if (opts.signal.aborted) return;
    const content = await (await pdf.getPage(n)).getTextContent();
    if (opts.signal.aborted) return;
    const hits = findAll(pageText(pageStrings(content.items)), query);
    for (let i = 0; i < hits.length; i++) {
      if (opts.signal.aborted) return;
      opts.onHit({ page: n, index: i });
    }
    if (n % 10 === 0) await tick();
  }
}

/**
 * Which hit to show first: the first one on or after the page the reader is on. While the search is still
 * running, -1 means "keep waiting"; once it has finished with nothing ahead, it wraps to the first hit.
 */
export function pickStart(hits: readonly SearchHit[], fromPage: number, finished: boolean): number {
  const i = hits.findIndex((h) => h.page >= fromPage);
  if (i !== -1) return i;
  return finished && hits.length > 0 ? 0 : -1;
}
