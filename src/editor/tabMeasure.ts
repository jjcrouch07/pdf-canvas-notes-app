/** Measuring the text that follows a tab, for center, right and decimal stops. Only text inside the tab's own paragraph or heading counts. */

const BLOCK = "p, h1, h2, h3, h4, h5, h6";
const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING

/**
 * The width of the text after `el` (an inline tab) up to the next tab or the end of its line's paragraph, and how much
 * of that comes before its first "." (null when there is none). `measure` gives a Range's width in unzoomed px; the
 * caller supplies it so this stays testable without a layout engine.
 */
export function measureAfterTab(el: HTMLElement, measure: (range: Range) => number): { width: number; beforeDecimal: number | null } {
  const block = el.closest(BLOCK) ?? el.parentElement;
  if (!block) return { width: 0, beforeDecimal: null };
  const nextTab = Array.from(block.querySelectorAll(".tab-char")).find((t) => t !== el && el.compareDocumentPosition(t) & FOLLOWING) ?? null;

  const whole = document.createRange();
  whole.setStartAfter(el);
  if (nextTab) whole.setEndBefore(nextTab); else whole.setEnd(block, block.childNodes.length);

  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(el.compareDocumentPosition(n) & FOLLOWING)) continue;
    if (nextTab && nextTab.compareDocumentPosition(n) & FOLLOWING) break;
    const i = (n.nodeValue ?? "").indexOf(".");
    if (i < 0) continue;
    const before = document.createRange();
    before.setStartAfter(el);
    before.setEnd(n, i);
    return { width: measure(whole), beforeDecimal: measure(before) };
  }
  return { width: measure(whole), beforeDecimal: null };
}

interface Box { left: number; right: number; top: number; bottom: number }

/**
 * The horizontal span of the first line of a Range's rects. A Range reports a box for every element it fully covers
 * as well as for the text inside, so widths must not be summed (formatted text would count twice). The first line is
 * every rect that overlaps the first rect vertically; a larger run on the same line sits higher but still overlaps.
 */
export function lineExtent(rects: readonly Box[]): number {
  if (!rects.length) return 0;
  const first = rects[0];
  const line = rects.filter((r) => r.top < first.bottom && r.bottom > first.top);
  return Math.max(...line.map((r) => r.right)) - Math.min(...line.map((r) => r.left));
}

/** A Range's width on its first line, in layout px (`scale` undoes CSS zoom). A wrapped line only counts up to the wrap. */
export function rangeWidth(range: Range, scale: number): number {
  if (typeof range.getClientRects !== "function" || !scale) return 0;
  return lineExtent(Array.from(range.getClientRects())) / scale;
}

/**
 * A tab's distance from the editor's left edge, in unzoomed px. Measured from client rects rather than offsetLeft, which is
 * relative to the nearest positioned ancestor (a list item would shift it). Rects are zoomed, tab stops are not.
 */
export function offsetFromRoot(el: { left: number }, root: { left: number }, scale: number): number {
  return (el.left - root.left) / scale;
}
