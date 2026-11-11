import type { JSONContent } from "@tiptap/core";

/** Rect as fractions of the page, 0-1, so it survives zoom and resize. */
export interface HlRect { x: number; y: number; w: number; h: number }

/** `page` is the 1-based file page. */
export interface Highlight { id: string; page: number; text: string; rects: HlRect[]; created: number }

/** `key` is the start page, as a file page. */
export interface Chapter { key: number; title: string; startPage: number; endPage: number }

export interface Settings {
  pageOffset: number | null;
  tocLevel: number | null;
  manualChapters: { title: string; page: number }[];
}

export interface NotebookData {
  settings: Settings;
  notes: Record<string, JSONContent>;
  highlights: Highlight[];
}
