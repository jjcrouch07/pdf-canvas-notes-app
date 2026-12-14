/** Pure table geometry. Widths are pixels; a cell with rowspan > 1 also occupies its x-range in the rows below, and those rows leave that range out of their own cells. */
export interface CellSpec { w: number; rowspan: number }
export interface PlacedCell { row: number; index: number; x: number; w: number; rowspan: number }

export const TABLE_MIN_CELL_W = 24;

interface Span { x: number; w: number; until: number }

/** Walks the rows left to right, skipping ranges spanned in from above. Returns null when a row (own cells plus spanned-in) does not sum to tableW. */
function walk(rows: CellSpec[][], tableW: number): PlacedCell[] | null {
  const placed: PlacedCell[] = [];
  const spans: Span[] = [];
  for (let row = 0; row < rows.length; row++) {
    let x = 0;
    let bad = false;
    const skip = (): void => {
      for (let hit = spans.find((s) => s.until > row && s.x === x); hit; hit = spans.find((s) => s.until > row && s.x === x)) x += hit.w;
    };
    rows[row].forEach((c, index) => {
      skip();
      if (spans.some((s) => s.until > row && s.x < x + c.w && x < s.x + s.w)) bad = true;
      placed.push({ row, index, x, w: c.w, rowspan: c.rowspan });
      if (c.rowspan > 1) spans.push({ x, w: c.w, until: row + c.rowspan });
      x += c.w;
    });
    skip();
    if (bad || x !== tableW) return null;
  }
  return placed;
}

/** The x of every cell, counting cells spanned in from above. Throws when a row does not sum to tableW. */
export function layoutRows(rows: CellSpec[][], tableW: number): PlacedCell[] {
  const placed = walk(rows, tableW);
  if (!placed) throw new Error("row width mismatch");
  return placed;
}

/** n integer widths that sum exactly to w; the remainder goes one px each to the last cells. */
export function splitEven(w: number, n: number): number[] {
  const base = Math.floor(w / n);
  const extra = w - base * n;
  return Array.from({ length: n }, (_, i) => base + (i >= n - extra ? 1 : 0));
}

/** Every row sums to tableW, every cell is at least TABLE_MIN_CELL_W wide, and no span runs past the last row. */
export function validTable(rows: CellSpec[][], tableW: number): boolean {
  const ok = rows.every((r, i) => r.every((c) => Number.isFinite(c.w) && c.w >= TABLE_MIN_CELL_W && Number.isInteger(c.rowspan) && c.rowspan >= 1 && i + c.rowspan <= rows.length));
  return ok && walk(rows, tableW) !== null;
}
