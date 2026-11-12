import type { KeyValueStore } from "../core/recent";
import {
  GAP, HL_DEFAULT, HL_MAX, MIN_OPEN, NOTES_MIN, NOTES_ZOOM_MAX, NOTES_ZOOM_MIN, PDF_DEFAULT, PDF_MIN, PDF_ZOOM_MAX,
  PDF_ZOOM_MIN, RAIL, TREE_DEFAULT, TREE_MAX, WINDOW_PAD,
} from "./constants";

export interface BarLayout { pinned: boolean; width: number }
export interface PaneLayout {
  tree: BarLayout;
  hl: BarLayout;
  pdfWidth: number;
  /** 1 = 100%. 0 means "fit the pane once, on first display". */
  zoomPdf: number;
  zoomNotes: number;
}

export const LAYOUT_KEY = "pdfnotes.layout";

export const DEFAULT_LAYOUT: PaneLayout = {
  tree: { pinned: true, width: TREE_DEFAULT },
  hl: { pinned: true, width: HL_DEFAULT },
  pdfWidth: PDF_DEFAULT,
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
    pdfWidth: positive(raw.pdfWidth) ? raw.pdfWidth : DEFAULT_LAYOUT.pdfWidth,
    zoomPdf: raw.zoomPdf === 0 || inRange(raw.zoomPdf, PDF_ZOOM_MIN, PDF_ZOOM_MAX) ? (raw.zoomPdf as number) : DEFAULT_LAYOUT.zoomPdf,
    zoomNotes: inRange(raw.zoomNotes, NOTES_ZOOM_MIN, NOTES_ZOOM_MAX) ? raw.zoomNotes : DEFAULT_LAYOUT.zoomNotes,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slot = (bar: BarLayout) => (bar.pinned ? bar.width : RAIL);

/** Widest the PDF pane can be while notes keep NOTES_MIN, given the width of each side bar's slot. */
export function maxPdfWidth(containerWidth: number, treeSlot: number, hlSlot: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(PDF_MIN, containerWidth - 2 * WINDOW_PAD - treeSlot - hlSlot - 3 * GAP - NOTES_MIN);
}

/**
 * Widest a side bar can be while the PDF keeps PDF_MIN and notes keep NOTES_MIN, given the other bar's slot
 * width. Never below MIN_OPEN, never above `max`; `max` when the container width is unusable.
 */
export function maxBarWidth(containerWidth: number, otherSlot: number, max: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return max;
  return clamp(containerWidth - 2 * WINDOW_PAD - otherSlot - 3 * GAP - PDF_MIN - NOTES_MIN, MIN_OPEN, max);
}

/**
 * Brings a layout inside the limits for a window `containerWidth` wide. The notes pane absorbs the rest;
 * the PDF shrinks only when notes would fall under NOTES_MIN, and never under PDF_MIN.
 */
export function clampLayout(l: PaneLayout, containerWidth: number): PaneLayout {
  const tree = { ...l.tree, width: clamp(l.tree.width, MIN_OPEN, TREE_MAX) };
  const hl = { ...l.hl, width: clamp(l.hl.width, MIN_OPEN, HL_MAX) };
  return { ...l, tree, hl, pdfWidth: clamp(l.pdfWidth, PDF_MIN, maxPdfWidth(containerWidth, slot(tree), slot(hl))) };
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
