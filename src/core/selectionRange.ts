/**
 * A drag-select that runs from one page into the next must stay a single-page highlight. Clip
 * the range at the end of the page it started on so neither its text nor its client rects
 * (which would otherwise include the next page's overlay boxes) leak across the break.
 */
export function clipRangeToPage(range: Range, pageEl: HTMLElement): Range {
  if (pageEl.contains(range.endContainer)) return range;
  const clipped = range.cloneRange();
  const layer = pageEl.querySelector<HTMLElement>(".textLayer") ?? pageEl;
  clipped.setEnd(layer, layer.childNodes.length);
  return clipped;
}
