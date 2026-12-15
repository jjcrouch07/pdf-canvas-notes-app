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
  const placed = walk(rows, tableW);
  if (!placed) return null; // rows that do not line up have no cell under any x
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

/** Makes a new cell from the neighbour it is sized from, so extra fields (a caller's attrs) are inherited. */
export type Spawn<T extends CellSpec> = (src: T, w: number, rowspan: number) => T;
const cloneSpawn = <T extends CellSpec>(src: T, w: number, rowspan: number): T => ({ ...src, w, rowspan });

interface Item<T extends CellSpec> { row: number; x: number; w: number; rowspan: number; spec: T }
interface Parsed<T extends CellSpec> { items: Item<T>[]; n: number; tableW: number }

/** The cells with their layout, or null when the table is not valid (or has a row with no cells). Structure ops all go through this and `build`. */
function parse<T extends CellSpec>(rows: T[][]): Parsed<T> | null {
  if (rows.length === 0 || rows.some((r) => r.length === 0)) return null;
  const tableW = tableWidth(rows);
  if (!validTable(rows, tableW)) return null;
  return { items: layoutRows(rows, tableW).map((p) => ({ row: p.row, x: p.x, w: p.w, rowspan: p.rowspan, spec: rows[p.row][p.index] })), n: rows.length, tableW };
}

/** Rows rebuilt from items (each row left to right), or null when the result is not a valid table or a row has no cell of its own. */
function build<T extends CellSpec>(items: Item<T>[], n: number, tableW: number): T[][] | null {
  const out: T[][] = Array.from({ length: n }, () => []);
  for (const it of [...items].sort((a, b) => a.row - b.row || a.x - b.x)) out[it.row].push({ ...it.spec, w: it.w, rowspan: it.rowspan });
  return out.every((r) => r.length > 0) && validTable(out, tableW) ? out : null;
}

const find = <T extends CellSpec>(p: Parsed<T>, row: number, index: number): Item<T> | null => {
  const inRow = p.items.filter((i) => i.row === row).sort((a, b) => a.x - b.x);
  return inRow[index] ?? null;
};

/**
 * Inserts a cell beside the one at row/index. The new cell takes the floor of half the neighbour's width (the neighbour keeps the rest);
 * null when either would be under TABLE_MIN_CELL_W. A neighbour that spans rows gets a sibling with the same rowspan, so the lower rows
 * stay as they are. The new cell inherits the neighbour's attributes through `spawn`.
 */
export function insertCell<T extends CellSpec>(rows: T[][], row: number, index: number, side: 'left' | 'right', spawn: Spawn<T> = cloneSpawn): T[][] | null {
  const p = parse(rows);
  const nb = p && find(p, row, index);
  if (!p || !nb) return null;
  const half = Math.floor(nb.w / 2);
  const rest = nb.w - half;
  if (half < TABLE_MIN_CELL_W || rest < TABLE_MIN_CELL_W) return null;
  const fresh: Item<T> = { row: nb.row, rowspan: nb.rowspan, w: half, x: side === 'left' ? nb.x : nb.x + rest, spec: spawn(nb.spec, half, nb.rowspan) };
  if (side === 'left') nb.x += half;
  nb.w = rest;
  return build([...p.items, fresh], p.n, p.tableW);
}

/**
 * Deletes the cell at row/index (a spanning cell leaves every row it covered). The cells beside it on the right take its width, or on the
 * left when the right side does not line up; null when neither side is made only of cells that lie inside the deleted cell's rows
 * (so a cell beside a taller one cannot be deleted), or when a row would be left with no cells.
 */
export function deleteCell<T extends CellSpec>(rows: T[][], row: number, index: number): T[][] | null {
  const p = parse(rows);
  const gone = p && find(p, row, index);
  if (!p || !gone) return null;
  const lo = gone.row;
  const hi = gone.row + gone.rowspan;
  const beside = (edge: (i: Item<T>) => boolean): Item<T>[] | null => {
    const hits = p.items.filter((i) => i !== gone && i.row < hi && lo < i.row + i.rowspan && edge(i));
    return hits.length > 0 && hits.every((i) => i.row >= lo && i.row + i.rowspan <= hi) ? hits : null;
  };
  const right = beside((i) => i.x === gone.x + gone.w);
  const left = right ? null : beside((i) => i.x + i.w === gone.x);
  const takers = right ?? left;
  if (!takers) return null;
  for (const t of takers) {
    if (right) t.x = gone.x;
    t.w += gone.w;
  }
  return build(p.items.filter((i) => i !== gone), p.n, p.tableW);
}

/** Replaces the cell at row/index with n cells of splitEven widths (null for n < 2 or a piece under TABLE_MIN_CELL_W). The first piece is the original cell; a spanning cell becomes n spanning cells. */
export function splitRowEven<T extends CellSpec>(rows: T[][], row: number, index: number, n: number, spawn: Spawn<T> = cloneSpawn): T[][] | null {
  const p = parse(rows);
  const it = p && find(p, row, index);
  if (!p || !it || !Number.isInteger(n) || n < 2) return null;
  const widths = splitEven(it.w, n);
  if (widths.some((w) => w < TABLE_MIN_CELL_W)) return null;
  const src = it.spec;
  const x0 = it.x;
  it.w = widths[0];
  let x = x0 + widths[0];
  for (let k = 1; k < n; k++) {
    p.items.push({ row: it.row, rowspan: it.rowspan, w: widths[k], x, spec: spawn(src, widths[k], it.rowspan) });
    x += widths[k];
  }
  return build(p.items, p.n, p.tableW);
}

/** The cell directly below the one at row/index that has exactly the same x-range (as its owner's row and index), or null. */
export function sameRangeBelow<T extends CellSpec>(rows: T[][], row: number, index: number): { row: number; index: number } | null {
  const p = parse(rows);
  const it = p && find(p, row, index);
  if (!p || !it) return null;
  const low = p.items.find((i) => i.row === it.row + it.rowspan && i.x === it.x && i.w === it.w);
  if (!low) return null;
  return { row: low.row, index: p.items.filter((i) => i.row === low.row && i.x < low.x).length };
}

/** Joins the cell at row/index with the one directly below that has the same x-range: the upper cell's rowspan grows by the lower's and the lower is removed. Null when the ranges differ or the lower row would be left empty. */
export function mergeDown<T extends CellSpec>(rows: T[][], row: number, index: number): T[][] | null {
  const below = sameRangeBelow(rows, row, index);
  const p = parse(rows);
  const it = p && find(p, row, index);
  const low = p && below && find(p, below.row, below.index);
  if (!p || !it || !low) return null;
  it.rowspan += low.rowspan;
  return build(p.items.filter((i) => i !== low), p.n, p.tableW);
}

/** Turns a cell with rowspan n into rowspan 1 and gives each lower row it covered a new cell of the same x-range and width. Null when the cell does not span. */
export function splitSpan<T extends CellSpec>(rows: T[][], row: number, index: number, spawn: Spawn<T> = cloneSpawn): T[][] | null {
  const p = parse(rows);
  const it = p && find(p, row, index);
  if (!p || !it || it.rowspan < 2) return null;
  for (let r = it.row + 1; r < it.row + it.rowspan; r++) p.items.push({ row: r, rowspan: 1, w: it.w, x: it.x, spec: spawn(it.spec, it.w, 1) });
  it.rowspan = 1;
  return build(p.items, p.n, p.tableW);
}

/**
 * Inserts a row above or below `row`. The new row has a rowspan-1 cell for every cell covering `row` (same x-range and width, attributes
 * inherited through `spawn`), except where a spanning cell runs across the new row: that cell's rowspan grows by one and the new row
 * leaves its range out. Null when the new row would have no cell of its own.
 */
export function insertRow<T extends CellSpec>(rows: T[][], row: number, side: 'above' | 'below', spawn: Spawn<T> = cloneSpawn): T[][] | null {
  const p = parse(rows);
  if (!p || row < 0 || row >= p.n) return null;
  const at = side === 'above' ? row : row + 1;
  const crossing = (i: Item<T>): boolean => i.row < at && at < i.row + i.rowspan;
  const added: Item<T>[] = p.items
    .filter((i) => i.row <= row && row < i.row + i.rowspan && !crossing(i))
    .map((i) => ({ row: at, rowspan: 1, w: i.w, x: i.x, spec: spawn(i.spec, i.w, 1) }));
  for (const i of p.items) {
    if (crossing(i)) i.rowspan++;
    else if (i.row >= at) i.row++;
  }
  return build([...p.items, ...added], p.n + 1, p.tableW);
}

/** Deletes a row. Spanning cells that cover it shorten by one; a spanning cell owned by it moves to the next row with one row less, and a cell of rowspan 1 owned by it is removed. Null for the last row. */
export function deleteRow<T extends CellSpec>(rows: T[][], row: number): T[][] | null {
  const p = parse(rows);
  if (!p || row < 0 || row >= p.n || p.n < 2) return null;
  const kept: Item<T>[] = [];
  for (const i of p.items) {
    if (i.row === row) {
      if (i.rowspan > 1) { i.rowspan--; kept.push(i); }
    } else if (i.row < row) {
      if (row < i.row + i.rowspan) i.rowspan--;
      kept.push(i);
    } else {
      i.row--;
      kept.push(i);
    }
  }
  return build(kept, p.n - 1, p.tableW);
}

/** Plain text of a table range: cells joined by tabs, rows by newlines. A tab or line break inside a cell becomes a space. */
export function cellsToText(rows: string[][]): string {
  return rows.map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
}

/** The reverse for pasted text: lines are rows, tabs split cells; one trailing newline is ignored. */
export function textToCells(text: string): string[][] {
  const lines = text.split(/\r\n?|\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.map((l) => l.split('\t'));
}

/** The same table stretched or shrunk to `tableW` (each column edge scaled, so rows still line up). Null when the rows do not form a table of one width, or a cell would be narrower than TABLE_MIN_CELL_W. */
export function scaleToWidth(rows: CellSpec[][], tableW: number): CellSpec[][] | null {
  if (rows.length === 0 || rows[0].length === 0) return null;
  const from = rows[0].reduce((s, c) => s + c.w, 0);
  if (!(from > 0)) return null;
  const placed = walk(rows, from);
  if (!placed) return null;
  const k = tableW / from;
  const out = rows.map((r) => r.map((c) => ({ ...c })));
  for (const p of placed) out[p.row][p.index].w = Math.round((p.x + p.w) * k) - Math.round(p.x * k);
  return validTable(out, tableW) ? out : null;
}
