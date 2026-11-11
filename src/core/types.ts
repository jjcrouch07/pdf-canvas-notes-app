import type { JSONContent } from "@tiptap/core";

/** Rect as fractions of the page, 0-1, so it survives zoom and resize. */
export interface HlRect { x: number; y: number; w: number; h: number }

/** `page` is the 1-based file page. */
export interface Highlight { id: string; bookId: string; page: number; text: string; rects: HlRect[]; created: number }

export interface ManualEntry { title: string; page: number }

export interface Textbook { id: string; file: string; title: string; pageOffset: number | null; manualEntries: ManualEntry[] }

export interface NoteSection { id: string; title: string; pageIds: string[] }

/** Extra keys (future text boxes, ink) must round-trip untouched. */
export interface NotePage {
  id: string;
  title: string;
  created: number;
  doc: JSONContent;
  [extra: string]: unknown;
}

export interface NotebookData {
  books: Textbook[];
  sections: NoteSection[];
  pages: Record<string, NotePage>;
  highlights: Highlight[];
}

/** Removed in Task R2 together with the chapter-building code in toc.ts. */
export interface Chapter { key: number; title: string; startPage: number; endPage: number }
