import { INDENT_PX, MAX_INDENT } from "../../editor/indent";
import { TAB_SNAP_PX } from "../../editor/tabStops";

/** The notes work area pads the page by this much on each side (`.notes-work`), in screen px. */
export const WORK_PAD_X = 20;
/** The note page's own border plus left padding (`.notes-page`), in unzoomed px. */
export const PAGE_INSET_PX = 31;

export interface RulerTick { x: number; major: boolean; label?: number }

/** Ticks every eighth of an inch up to `widthPx`; a major tick (with its inch number) on every inch. */
export function inchTicks(widthPx: number, pxPerInch: number): RulerTick[] {
  if (widthPx <= 0 || pxPerInch <= 0) return [];
  const out: RulerTick[] = [];
  for (let i = 0; i * (pxPerInch / 8) <= widthPx; i++) {
    const x = (i * pxPerInch) / 8;
    const major = i % 8 === 0;
    out.push(major && i > 0 ? { x, major, label: i / 8 } : { x, major: false });
  }
  return out;
}

export const indentToX = (level: number, zoom: number): number => level * INDENT_PX * zoom;
export const xToIndent = (x: number, zoom: number): number => Math.max(0, Math.min(MAX_INDENT, Math.round(x / (INDENT_PX * zoom))));

/** A tab stop at `px` (unzoomed) snapped to the grid, or null when it is too near the left edge, negative or past the text. */
export function snapTabStop(px: number, contentPx: number): number | null {
  if (!Number.isFinite(px)) return null;
  const g = Math.round(px / TAB_SNAP_PX) * TAB_SNAP_PX;
  return g >= TAB_SNAP_PX && g <= contentPx ? g : null;
}

/**
 * Where the note page's text sits inside the work area, so the ruler can line up with it. The page always fills the
 * work area (CSS `zoom` reflows it), so only its fixed padding scales: `viewPx` is the work area's client width.
 */
export function rulerLayout(viewPx: number, zoom: number): { left: number; widthPx: number; contentPx: number } {
  const widthPx = Math.max(0, viewPx - 2 * WORK_PAD_X - 2 * PAGE_INSET_PX * zoom);
  return { left: WORK_PAD_X + PAGE_INSET_PX * zoom, widthPx, contentPx: widthPx / zoom };
}
