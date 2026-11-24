import type { KeyValueStore } from "../core/recent";
import {
  GAP, HL_DEFAULT, HL_MAX, MIN_OPEN, NOTES_ZOOM_MAX, NOTES_ZOOM_MIN, PDF_ZOOM_MAX,
  PDF_ZOOM_MIN, RAIL, TREE_DEFAULT, TREE_MAX, WINDOW_PAD, WORKSPACE_MIN,
} from "./constants";

export interface BarLayout { pinned: boolean; width: number }
export interface PaneLayout {
  tree: BarLayout;
  hl: BarLayout;
  /** 1 = 100%. 0 means "fit the pane once, on first display". */
  zoomPdf: number;
  zoomNotes: number;
}

export const LAYOUT_KEY = "pdfnotes.layout";

export const DEFAULT_LAYOUT: PaneLayout = {
  tree: { pinned: true, width: TREE_DEFAULT },
  hl: { pinned: true, width: HL_DEFAULT },
  zoomPdf: 0,
  zoomNotes: 1,
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function parseBar(raw: unknown, fallback: BarLayout): BarLayout {
  if (!isObject(raw)) return { ...fallback };
  return {
    pinned: typeof raw.pinned === "boolean" ? raw.pinned : fallback.pinned,
    width: positive(raw.width) ? raw.width : fallback.width,
  };
}

/** Turns whatever was stored into a valid layout, field by field. Never throws. */
export function parseLayout(raw: unknown): PaneLayout {
  if (!isObject(raw)) return structuredClone(DEFAULT_LAYOUT);
  return {
    tree: parseBar(raw.tree, DEFAULT_LAYOUT.tree),
    hl: parseBar(raw.hl, DEFAULT_LAYOUT.hl),
    zoomPdf: raw.zoomPdf === 0 || inRange(raw.zoomPdf, PDF_ZOOM_MIN, PDF_ZOOM_MAX) ? (raw.zoomPdf as number) : DEFAULT_LAYOUT.zoomPdf,
    zoomNotes: inRange(raw.zoomNotes, NOTES_ZOOM_MIN, NOTES_ZOOM_MAX) ? raw.zoomNotes : DEFAULT_LAYOUT.zoomNotes,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slot = (bar: BarLayout) => (bar.pinned ? bar.width : RAIL);

/**
 * Widest a side bar can be while the workspace keeps WORKSPACE_MIN, given the other bar's slot
 * width. Never below MIN_OPEN, never above `max`; `max` when the container width is unusable.
 */
export function maxBarWidth(containerWidth: number, otherSlot: number, max: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return max;
  return clamp(containerWidth - 2 * WINDOW_PAD - otherSlot - 3 * GAP - WORKSPACE_MIN, MIN_OPEN, max);
}

/** Brings a layout inside the limits for a window `containerWidth` wide: each bar between MIN_OPEN and its maximum. */
export function clampLayout(l: PaneLayout, containerWidth: number): PaneLayout {
  const wide = { ...l.tree, width: clamp(l.tree.width, MIN_OPEN, TREE_MAX) };
  const hl = { ...l.hl, width: clamp(l.hl.width, MIN_OPEN, maxBarWidth(containerWidth, slot(wide), HL_MAX)) };
  const tree = { ...wide, width: clamp(wide.width, MIN_OPEN, maxBarWidth(containerWidth, slot(hl), TREE_MAX)) };
  return { ...l, tree, hl };
}

export function loadLayout(store: KeyValueStore): PaneLayout {
  try {
    const raw = store.getItem(LAYOUT_KEY);
    return parseLayout(raw === null ? null : (JSON.parse(raw) as unknown));
  } catch {
    return parseLayout(null);
  }
}

export function saveLayout(store: KeyValueStore, l: PaneLayout): void {
  try { store.setItem(LAYOUT_KEY, JSON.stringify(l)); } catch { /* storage full or blocked: the layout is a convenience */ }
}
