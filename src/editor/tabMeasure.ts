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

/** A Range's width on its first line, in layout px (`scale` undoes CSS zoom). A wrapped line only counts up to the wrap. */
export function rangeWidth(range: Range, scale: number): number {
  if (typeof range.getClientRects !== "function") return 0;
  const rects = Array.from(range.getClientRects());
  if (!rects.length || !scale) return 0;
  const top = rects[0].top;
  return rects.filter((r) => Math.abs(r.top - top) < 2).reduce((sum, r) => sum + r.width, 0) / scale;
}
