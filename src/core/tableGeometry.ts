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

/** The cell covering `x` (table-relative px) in `target` row, as its owner's row and index; spans from above count. */
function coverAt(rows: CellSpec[][], target: number, x: number): { row: number; index: number } | null {
  if (target < 0 || target >= rows.length) return null;
  const tableW = rows[0].reduce((s, c) => s + c.w, 0); // row 0 has nothing spanned in, so it is the table width
  const placed = layoutRows(rows, tableW);
  const px = Math.min(Math.max(x, 0), tableW - 1);
  const hit = placed.find((p) => p.row <= target && target < p.row + p.rowspan && p.x <= px && px < p.x + p.w);
  return hit ? { row: hit.row, index: hit.index } : null;
}

/** The cell above `row`/`index` that covers `x`, or null at the top edge. A tall cell above counts once, as its owner. */
export function cellAbove(rows: CellSpec[][], row: number, index: number, x: number): { row: number; index: number } | null {
  void index;
  return coverAt(rows, row - 1, x);
}

/** The cell below `row`/`index` that covers `x`, skipping the rows this cell itself spans; null at the bottom edge. */
export function cellBelow(rows: CellSpec[][], row: number, index: number, x: number): { row: number; index: number } | null {
  return coverAt(rows, row + (rows[row]?.[index]?.rowspan ?? 1), x);
}

const tableWidth = (rows: CellSpec[][]): number => rows[0].reduce((s, c) => s + c.w, 0);
const covers = (p: PlacedCell, row: number): boolean => p.row <= row && row < p.row + p.rowspan;
/** Cells with an edge at x (interior) that cover `row`. */
const edgeCells = (placed: PlacedCell[], row: number, x: number): PlacedCell[] => placed.filter((p) => covers(p, row) && (p.x === x || p.x + p.w === x));

/** Rows adjacent through `row` that have a boundary at x. Rows covered by a spanning cell with that edge are included. */
export function boundaryRun(rows: CellSpec[][], row: number, x: number): number[] {
  if (!validTable(rows, tableWidth(rows))) return [];
  const placed = layoutRows(rows, tableWidth(rows));
  const has = (r: number): boolean => r >= 0 && r < rows.length && x > 0 && x < tableWidth(rows) && edgeCells(placed, r, x).length > 0;
  if (!has(row)) return [];
  let top = row;
  let bottom = row;
  while (has(top - 1)) top--;
  while (has(bottom + 1)) bottom++;
  return Array.from({ length: bottom - top + 1 }, (_, i) => top + i);
}

/** True when the boundary at x in `row` is an edge of a spanning cell (one that is taller than one row, or spanned in from above). */
export function isSpanEdge(rows: CellSpec[][], row: number, x: number): boolean {
  if (!validTable(rows, tableWidth(rows))) return false;
  return edgeCells(layoutRows(rows, tableWidth(rows)), row, x).some((p) => p.rowspan > 1);
}

/** Moves the boundary at x by dx, the right neighbour giving the opposite, clamped so every touched cell stays >= TABLE_MIN_CELL_W. A span edge always moves every covered row. Null when x is not a boundary in `row`. */
export function dragBoundary(rows: CellSpec[][], row: number, x: number, dx: number, scope: 'row' | 'run', tableW: number): CellSpec[][] | null {
  if (!validTable(rows, tableW) || row < 0 || row >= rows.length) return null;
  const placed = layoutRows(rows, tableW);
  if (!(x > 0 && x < tableW) || edgeCells(placed, row, x).length === 0) return null;
  const run = scope === 'run' || isSpanEdge(rows, row, x) ? boundaryRun(rows, row, x) : [row];
  const touched = placed.filter((p) => run.some((r) => covers(p, r)) && (p.x === x || p.x + p.w === x));
  const lefts = touched.filter((p) => p.x + p.w === x);
  const rights = touched.filter((p) => p.x === x);
  const lo = Math.max(...lefts.map((p) => TABLE_MIN_CELL_W - p.w));
  const hi = Math.min(...rights.map((p) => p.w - TABLE_MIN_CELL_W));
  const move = Math.min(Math.max(Math.round(dx), lo), hi);
  const out = rows.map((r) => r.map((c) => ({ ...c })));
  lefts.forEach((p) => { out[p.row][p.index].w += move; });
  rights.forEach((p) => { out[p.row][p.index].w -= move; });
  return validTable(out, tableW) ? out : null;
}

/** Distinct sorted interior x boundaries of the rows directly above and below `row`. */
export function snapTargets(rows: CellSpec[][], row: number): number[] {
  const tableW = tableWidth(rows);
  if (!validTable(rows, tableW)) return [];
  const placed = layoutRows(rows, tableW);
  const xs = new Set<number>();
  for (const r of [row - 1, row + 1]) {
    for (const p of placed) {
      if (!covers(p, r)) continue;
      for (const e of [p.x, p.x + p.w]) if (e > 0 && e < tableW) xs.add(e);
    }
  }
  return [...xs].sort((a, b) => a - b);
}

/** The nearest target within `dist` px of x, else x unchanged. */
export function snap(x: number, targets: number[], dist = 6): number {
  let best = x;
  let bestD = dist + 1;
  for (const t of targets) {
    const d = Math.abs(t - x);
    if (d <= dist && d < bestD) { best = t; bestD = d; }
  }
  return best;
}

/**
 * The cells of a rectangular selection between an anchor and a focus cell (each given as its owner's row and index).
 * The x-range is the union of the two cells' x-ranges and the row bounds are the union of the rows the two cells cover (a tall
 * anchor or focus counts all its rows). Every cell whose x-range overlaps the x-range and whose rows overlap the row bounds is
 * included, whole; the bounds are not widened by the cells found, so a spanning cell that reaches past them is still included
 * but pulls in no further cells. Result in reading order (row, then index).
 */
export function cellsInRange(rows: CellSpec[][], a: { row: number; index: number }, b: { row: number; index: number }): { row: number; index: number }[] {
  const placed = layoutRows(rows, tableWidth(rows));
  const find = (k: { row: number; index: number }): PlacedCell => {
    const p = placed.find((x) => x.row === k.row && x.index === k.index);
    if (!p) throw new Error("no such cell");
    return p;
  };
  const pa = find(a);
  const pb = find(b);
  const x0 = Math.min(pa.x, pb.x);
  const x1 = Math.max(pa.x + pa.w, pb.x + pb.w);
  const r0 = Math.min(pa.row, pb.row);
  const r1 = Math.max(pa.row + pa.rowspan - 1, pb.row + pb.rowspan - 1);
  return placed
    .filter((p) => p.x < x1 && x0 < p.x + p.w && p.row <= r1 && r0 < p.row + p.rowspan)
    .map((p) => ({ row: p.row, index: p.index }));
}
