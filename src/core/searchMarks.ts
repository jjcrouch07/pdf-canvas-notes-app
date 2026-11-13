import { findAll, pageText } from "./pdfSearch";

/** A stretch of one text-layer span, as offsets into that span's string. */
export interface MarkPiece { span: number; from: number; to: number }

/**
 * Where each match of `query` sits among a page's text-layer strings. The page text is the strings joined by one space
 * (the same text `searchPdf` searches), so a match can run across spans; it comes back as one piece per span it touches.
 * The joining spaces belong to no span and are never part of a piece.
 */
export function locateMatches(strs: readonly string[], query: string): MarkPiece[][] {
  const len = query.trim().length;
  if (len === 0) return [];
  return findAll(pageText(strs), query).map((start) => {
    const end = start + len;
    const pieces: MarkPiece[] = [];
    let offset = 0;
    strs.forEach((s, span) => {
      const from = Math.max(start, offset) - offset;
      const to = Math.min(end, offset + s.length) - offset;
      if (to > from) pieces.push({ span, from, to });
      offset += s.length + 1;
    });
    return pieces;
  });
}
