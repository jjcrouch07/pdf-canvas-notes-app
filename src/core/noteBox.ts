/** A free-floating text box on the note page. Pixels at 100% zoom, measured from the text area's top left corner (so x can be negative: boxes may use the side margins). */
export interface NoteBoxRect { x: number; y: number; w: number; h: number }
export interface NoteBoxBounds { minX: number; maxX: number }

export const BOX_MIN_W = 80;
export const BOX_MIN_H = 40;
export const BOX_DEFAULT_W = 200;
export const BOX_DEFAULT_H = 80;

const fin = (n: number, fallback: number): number => (Number.isFinite(n) ? n : fallback);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Keeps a box inside the page's side bounds, below the page top, and at least the minimum size. Bad numbers become defaults. */
export function clampBox(r: NoteBoxRect, b: NoteBoxBounds): NoteBoxRect {
  const w = clamp(fin(r.w, BOX_DEFAULT_W), BOX_MIN_W, b.maxX - b.minX);
  const h = Math.max(BOX_MIN_H, fin(r.h, BOX_DEFAULT_H));
  return { x: clamp(fin(r.x, 0), b.minX, b.maxX - w), y: Math.max(0, fin(r.y, 0)), w, h };
}

export const moveBox = (r: NoteBoxRect, dx: number, dy: number, b: NoteBoxBounds): NoteBoxRect => clampBox({ ...r, x: r.x + dx, y: r.y + dy }, b);

/** Pulls the bottom right corner; the top left stays put, so the width stops at the right bound instead of sliding the box left. */
export function resizeBox(r: NoteBoxRect, dx: number, dy: number, b: NoteBoxBounds): NoteBoxRect {
  const w = clamp(r.w + dx, BOX_MIN_W, Math.max(BOX_MIN_W, b.maxX - r.x));
  return clampBox({ ...r, w, h: r.h + dy }, b);
}

/** Screen pixels moved by the pointer, as page pixels at the page's current zoom. A zero or bad zoom counts as 1. */
export function toPageDelta(dx: number, dy: number, zoom: number): { dx: number; dy: number } {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return { dx: dx / z, dy: dy / z };
}
