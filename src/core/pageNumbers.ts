/**
 * Printed page numbers. Storage and links use 1-based file pages; the offset is applied
 * only where a number is shown. Ported from the Obsidian plugin's page-numbers.ts.
 */

export interface PageLabelSource {
  /** From pdf.js getPageLabels(), or null when the PDF has none. */
  labels: (string | null)[] | null;
  /** Manual "printed = file - offset, i.e. offset is the number of pages before printed page 1" setting; null means unset. Always wins over labels. */
  offset: number | null;
}

const ROMAN: Array<[number, string]> = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
  [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

function roman(value: number): string {
  let n = Math.max(1, Math.floor(value));
  let out = "";
  for (const [amount, numeral] of ROMAN) {
    while (n >= amount) {
      out += numeral;
      n -= amount;
    }
  }
  return out;
}

export function printedPage(filePage: number, offset: number): number {
  return filePage - offset;
}

export function filePageOf(printed: number, offset: number): number {
  return Math.max(1, printed + offset);
}

export function offsetFrom(filePage: number, printed: number): number {
  return Math.round(filePage) - Math.round(printed);
}

export function pageLabel(filePage: number, src: PageLabelSource): string {
  if (src.offset !== null) {
    const printed = printedPage(filePage, src.offset);
    return printed >= 1 ? String(printed) : roman(filePage);
  }
  return src.labels?.[filePage - 1] ?? String(filePage);
}

/**
 * The file page whose printed label is `text` (trimmed, any case), or null when no page of 1..`total` has it.
 * It matches exactly what `pageLabel` shows, so what the page box displays is what it accepts.
 */
export function pageFromLabel(text: string, total: number, src: PageLabelSource): number | null {
  const want = text.trim().toLowerCase();
  if (!want) return null;
  for (let page = 1; page <= total; page++) if (pageLabel(page, src).toLowerCase() === want) return page;
  return null;
}
