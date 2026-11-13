import type { JSONContent } from "@tiptap/core";

/** Rect as fractions of the page, 0-1, so it survives zoom and resize. */
export interface HlRect { x: number; y: number; w: number; h: number }

/** The swatch a highlight was made with. Highlights saved before colours existed have none and read as yellow. */
export type HlColor = "yellow" | "teal" | "pink";

/** `page` is the 1-based file page. */
export interface Highlight { id: string; bookId: string; page: number; text: string; rects: HlRect[]; created: number; color?: HlColor }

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
