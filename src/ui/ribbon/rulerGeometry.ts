import { INDENT_PX, MAX_INDENT } from "../../editor/indent";
import { TAB_SNAP_PX } from "../../editor/tabStops";

/** The notes work area pads the page by this much on each side (`.notes-work`), in screen px. */
export const WORK_PAD_X = 20;
/** The note page is a fixed US Letter sheet (8.5 in at 96 dpi) with 1 in side margins and a 1 px border, in unzoomed px. */
export const PAGE_W_PX = 818;
export const PAGE_MARGIN_X = 96;
export const PAGE_BORDER_PX = 1;
/** The text column: 6.5 in. */
export const TEXT_W_PX = PAGE_W_PX - 2 * (PAGE_MARGIN_X + PAGE_BORDER_PX);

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
 * Where the note page's text sits inside the work area, so the ruler can line up with it. The page is a fixed-size
 * sheet centred in the work area (left-aligned and scrollable when the pane is narrower), and CSS `zoom` scales it
 * whole. `viewPx` is the work area's client width, `scrollLeft` how far it is scrolled sideways.
 */
export function rulerLayout(viewPx: number, zoom: number, scrollLeft = 0): { left: number; widthPx: number; contentPx: number } {
  const pageLeft = WORK_PAD_X + Math.max(0, (viewPx - 2 * WORK_PAD_X - PAGE_W_PX * zoom) / 2) - scrollLeft;
  return { left: pageLeft + (PAGE_BORDER_PX + PAGE_MARGIN_X) * zoom, widthPx: TEXT_W_PX * zoom, contentPx: TEXT_W_PX };
}
