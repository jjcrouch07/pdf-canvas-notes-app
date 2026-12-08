import type { JSONContent } from "@tiptap/core";

/** Rect as fractions of the page, 0-1, so it survives zoom and resize. */
export interface HlRect { x: number; y: number; w: number; h: number }

/** The swatch a highlight was made with. Highlights saved before colors existed have none and read as yellow. */
export type HlColor = "yellow" | "teal" | "pink";

/** `page` is the 1-based file page. */
/** `box` marks a text box typed onto the page: `rects[0]` is its place and `text` what was typed. Absent on ordinary highlights. */
export interface Highlight { id: string; bookId: string; page: number; text: string; rects: HlRect[]; created: number; color?: HlColor; box?: true }

export interface ManualEntry { title: string; page: number }

/** A page the reader returns to often. `page` is the 1-based file page. */
export interface Bookmark { id: string; page: number; title: string }

export interface Textbook {
  id: string; file: string; title: string; pageOffset: number | null; manualEntries: ManualEntry[];
  /** Absent in notebooks saved before bookmarks existed; read it as []. */
  bookmarks?: Bookmark[];
}

/** Extra keys (future text boxes, ink) must round-trip untouched. */
export interface NotePage {
  id: string;
  title: string;
  created: number;
  doc: JSONContent;
  /** Legacy: sub-notes were removed. Older files may still carry it; loading strips it (see flattenNotes). */
  parentId?: string;
  /** Free-form tags (for example the test this note covers). Absent when none. */
  tags?: string[];
  [extra: string]: unknown;
}

export interface NotebookData {
  books: Textbook[];
  /** Every page id once, in display order. A child sits among its siblings in this order. */
  order: string[];
  pages: Record<string, NotePage>;
  highlights: Highlight[];
  /** Textbook files the user removed from the notebook, so a rescan does not bring them back. */
  removedFiles: string[];
  /** The notebook's list of tags notes may use (for example Test 1). Absent when none. */
  noteTags?: string[];
  /** Free-form tags on the notebook (for example Gen-Ed, Major). Absent when none. */
  tags?: string[];
}
