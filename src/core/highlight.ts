import type { Highlight, HlColor, HlRect } from "./types";

export const HL_COLORS: readonly HlColor[] = ["yellow", "teal", "pink"];

/** A highlight's colour; anything missing or unrecognised reads as yellow. */
export function colorOf(h: { color?: unknown }): HlColor {
  return HL_COLORS.find((c) => c === h.color) ?? "yellow";
}

const VARS: Record<HlColor, string> = { yellow: "var(--hl)", teal: "var(--hl-teal)", pink: "var(--hl-pink)" };
/** The CSS token for a colour. */
export const colorVar = (c: HlColor): string => VARS[c];

/**
 * Highlight geometry. Rect merging and ids are ported from the Obsidian plugin's
 * highlight-store.ts; everything DOM- or Obsidian-specific is left behind.
 */

export interface RectLike { left: number; top: number; width: number; height: number }

const round = (n: number): number => Math.round(n * 10000) / 10000;

export function newId(): string {
  return `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
}

/** Merges same-line neighbours that touch, so one highlighted line is one rect. */
export function mergeRects(rects: HlRect[]): HlRect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: HlRect[] = [];
  for (const r of sorted) {
    const prev = out[out.length - 1];
    const sameLine = prev && Math.abs(prev.y - r.y) < r.h * 0.5 && Math.abs(prev.h - r.h) < r.h * 0.5;
    const touching = prev && r.x <= prev.x + prev.w + 0.01;
    if (prev && sameLine && touching) {
      const right = Math.max(prev.x + prev.w, r.x + r.w);
      prev.x = Math.min(prev.x, r.x);
      prev.w = round(right - prev.x);
      prev.y = Math.min(prev.y, r.y);
      prev.h = round(Math.max(prev.h, r.h));
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

const centerIn = (r: RectLike, b: RectLike): boolean => {
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  return cx >= b.left && cx <= b.left + b.width && cy >= b.top && cy <= b.top + b.height;
};

/** Single-page rule: the page holding the first rect wins; rects on other pages are dropped. */
export function pageOfRects(
  rects: RectLike[],
  pages: { page: number; box: RectLike }[],
): { page: number; box: RectLike; rects: RectLike[] } | null {
  if (rects.length === 0) return null;
  const home = pages.find((p) => centerIn(rects[0], p.box));
  if (!home) return null;
  return { page: home.page, box: home.box, rects: rects.filter((r) => centerIn(r, home.box)) };
}

export function rectsFromClientRects(rects: RectLike[], box: RectLike): HlRect[] {
  if (box.width === 0 || box.height === 0) return [];
  const out: HlRect[] = [];
  for (const r of rects) {
    if (r.width < 0.5 || r.height < 0.5) continue;
    out.push({
      x: round((r.left - box.left) / box.width),
      y: round((r.top - box.top) / box.height),
      w: round(r.width / box.width),
      h: round(r.height / box.height),
    });
  }
  return mergeRects(out);
}

/** Fractional point to the most recently created highlight under it on that page. */
export function hitTest(highlights: Highlight[], page: number, p: { x: number; y: number }): Highlight | null {
  let best: Highlight | null = null;
  for (const h of highlights) {
    if (h.page !== page) continue;
    const hit = h.rects.some((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    if (hit && (!best || h.created >= best.created)) best = h;
  }
  return best;
}
