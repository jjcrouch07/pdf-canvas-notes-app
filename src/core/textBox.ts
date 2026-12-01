import { newId } from "./highlight";
import type { Highlight, HlColor, HlRect, NotebookData } from "./types";

/** Text boxes on the PDF are highlights with `box: true`: `rects[0]` is where the box sits (fractions of the page) and `text` what was typed. */

export const DEFAULT_BOX = { w: 0.25, h: 0.08 } as const;
export const MIN_BOX = 0.04;

export const isBox = (h: Highlight): boolean => h.box === true;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Keeps a box on the page and at least MIN_BOX wide and tall. */
export function clampRect(r: HlRect): HlRect {
  const w = clamp(r.w, MIN_BOX, 1);
  const h = clamp(r.h, MIN_BOX, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}

export function newTextBox(input: { bookId: string; page: number; rect: HlRect; color: HlColor; now?: number }): Highlight {
  return { id: newId(), bookId: input.bookId, page: input.page, text: "", rects: [clampRect(input.rect)], created: input.now ?? Date.now(), color: input.color, box: true };
}

/** The box a click or drag from `a` to `b` makes: a click is a default-size box at the point, a drag spans the two corners. */
export function rectFromDrag(a: { x: number; y: number }, b: { x: number; y: number }): HlRect {
  if (Math.abs(b.x - a.x) < 0.01 && Math.abs(b.y - a.y) < 0.01) return clampRect({ x: a.x, y: a.y, ...DEFAULT_BOX });
  return clampRect({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
}

/** The box after dragging it by (dx, dy) page fractions: "move" shifts it, "resize" pulls its bottom right corner. */
export function dragRect(start: HlRect, dx: number, dy: number, mode: "move" | "resize"): HlRect {
  return clampRect(mode === "move" ? { ...start, x: start.x + dx, y: start.y + dy } : { ...start, w: start.w + dx, h: start.h + dy });
}

const mapBox = (data: NotebookData, id: string, fn: (h: Highlight) => Highlight): NotebookData => {
  const at = data.highlights.findIndex((h) => h.id === id && isBox(h));
  if (at === -1) return data;
  return { ...data, highlights: data.highlights.map((h, i) => (i === at ? fn(h) : h)) };
};

export const setBoxText = (data: NotebookData, id: string, text: string): NotebookData => mapBox(data, id, (h) => ({ ...h, text }));

export const moveBox = (data: NotebookData, id: string, rect: HlRect): NotebookData => mapBox(data, id, (h) => ({ ...h, rects: [clampRect(rect)] }));

/** Drops boxes with blank text, except `keepId` (the one being typed into). Plain highlights are never touched. */
export const dropEmptyBoxes = (highlights: Highlight[], keepId: string | null): Highlight[] =>
  highlights.filter((h) => !isBox(h) || h.id === keepId || h.text.trim() !== "");
