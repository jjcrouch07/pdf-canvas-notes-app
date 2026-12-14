import { describe, it, expect } from 'vitest';
import { scaleToWidth, cellsToText, textToCells, boundaryRun, cellAbove, cellBelow, cellsInRange, deleteCell, deleteRow, dragBoundary, insertCell, insertRow, isSpanEdge, layoutRows, mergeDown, sameRangeBelow, snap, snapTargets, splitEven, splitRowEven, splitSpan, validTable, type CellSpec } from '../../src/core/tableGeometry';

describe('tableGeometry', () => {
  it("layoutRows places a spanned cell's x in the covered row", () => {
    const placed = layoutRows([[{ w: 100, rowspan: 2 }, { w: 200, rowspan: 1 }], [{ w: 200, rowspan: 1 }]], 300);
    expect(placed.find((c) => c.row === 1)).toEqual({ row: 1, index: 0, x: 100, w: 200, rowspan: 1 });
    expect(placed.filter((c) => c.row === 0).map((c) => c.x)).toEqual([0, 100]);
  });

  it('layoutRows throws when a row does not sum to tableW', () => {
    expect(() => layoutRows([[{ w: 100, rowspan: 1 }, { w: 100, rowspan: 1 }]], 300)).toThrow('row width mismatch');
  });

  it('layoutRows throws when a spanned-in row is short', () => {
    expect(() => layoutRows([[{ w: 100, rowspan: 2 }, { w: 200, rowspan: 1 }], [{ w: 100, rowspan: 1 }]], 300)).toThrow('row width mismatch');
  });

  it('splitEven(100,3) equals [33,33,34]', () => {
    expect(splitEven(100, 3)).toEqual([33, 33, 34]);
    expect(splitEven(10, 5)).toEqual([2, 2, 2, 2, 2]);
  });

  it('validTable accepts a good table', () => {
    expect(validTable([[{ w: 100, rowspan: 2 }, { w: 200, rowspan: 1 }], [{ w: 200, rowspan: 1 }]], 300)).toBe(true);
  });

  it('validTable rejects a cell under 24 px', () => {
    expect(validTable([[{ w: 10, rowspan: 1 }, { w: 290, rowspan: 1 }]], 300)).toBe(false);
  });

  it('validTable rejects a span past the last row', () => {
    expect(validTable([[{ w: 300, rowspan: 2 }]], 300)).toBe(false);
  });

  it('rejects a cell that straddles a spanned range', () => {
    const rows = [[{ w: 100, rowspan: 1 }, { w: 100, rowspan: 2 }, { w: 100, rowspan: 1 }], [{ w: 150, rowspan: 1 }, { w: 50, rowspan: 1 }, { w: 100, rowspan: 1 }]];
    expect(validTable(rows, 300)).toBe(false);
    expect(() => layoutRows(rows, 300)).toThrow('row width mismatch');
  });

  // Row 0: A(w100, spans rows 0-1) | B(w100) | C(w100). Row 1: D(w100) | E(w100). Row 2: F(w150) | G(w150).
  const R = [
    [{ w: 100, rowspan: 2 }, { w: 100, rowspan: 1 }, { w: 100, rowspan: 1 }],
    [{ w: 100, rowspan: 1 }, { w: 100, rowspan: 1 }],
    [{ w: 150, rowspan: 1 }, { w: 150, rowspan: 1 }],
  ];

  it("cellBelow finds the spanning cell's owner row", () => {
    // From row 2 going up at x=50 lands on A (owner row 0), not on a row 1 cell.
    expect(cellAbove(R, 2, 0, 50)).toEqual({ row: 0, index: 0 });
    expect(cellAbove(R, 2, 1, 250)).toEqual({ row: 1, index: 1 });
    // Below B (row 0) is E in row 1; below A skips the rows it spans.
    expect(cellBelow(R, 0, 1, 150)).toEqual({ row: 1, index: 0 });
    expect(cellBelow(R, 0, 0, 50)).toEqual({ row: 2, index: 0 });
  });

  it('cellBelow and cellAbove use the x to pick among cells with different breaks', () => {
    expect(cellBelow(R, 1, 0, 140)).toEqual({ row: 2, index: 0 });
    expect(cellBelow(R, 1, 1, 160)).toEqual({ row: 2, index: 1 });
  });

  it('cellAbove and cellBelow return null at the table edge', () => {
    expect(cellAbove(R, 0, 1, 150)).toBeNull();
    expect(cellBelow(R, 2, 0, 10)).toBeNull();
    expect(cellBelow(R, 1, 0, 10)).toEqual({ row: 2, index: 0 });
  });

  it('an x exactly on a boundary belongs to the cell that starts there', () => {
    // Row 2 breaks at 150; row 1 breaks at 100 and 200.
    expect(cellBelow(R, 1, 0, 150)).toEqual({ row: 2, index: 1 });
    expect(cellBelow(R, 1, 0, 149)).toEqual({ row: 2, index: 0 });
    expect(cellAbove(R, 2, 0, 100)).toEqual({ row: 1, index: 0 }); // D starts at 100 (A covers 0-100)
    expect(cellAbove(R, 2, 0, 99)).toEqual({ row: 0, index: 0 });
  });

  const c = (w: number, rowspan = 1) => ({ w, rowspan });
  const widths = (rows: { w: number }[][]) => rows.map((r) => r.map((x) => x.w));

  it('boundaryRun returns only adjacent rows that line up', () => {
    const rows = [[c(100), c(200)], [c(100), c(200)], [c(150), c(150)], [c(100), c(200)]];
    expect(boundaryRun(rows, 0, 100)).toEqual([0, 1]);
    expect(boundaryRun(rows, 1, 100)).toEqual([0, 1]);
    expect(boundaryRun(rows, 3, 100)).toEqual([3]);
    expect(boundaryRun(rows, 2, 100)).toEqual([]);
  });

  it('boundaryRun includes every row covered by a spanning cell with that edge', () => {
    // Row 0: A(100, rows 0-2) | B(200). Row 1: C(200). Row 2: D(200).
    const rows = [[c(100, 3), c(200)], [c(200)], [c(200)]];
    expect(boundaryRun(rows, 0, 100)).toEqual([0, 1, 2]);
    expect(isSpanEdge(rows, 1, 100)).toBe(true);
    expect(isSpanEdge([[c(100), c(200)]], 0, 100)).toBe(false);
  });

  it('dragBoundary row scope changes one row and keeps the sum', () => {
    const rows = [[c(100), c(200)], [c(100), c(200)]];
    const out = dragBoundary(rows, 0, 100, 30, 'row', 300);
    expect(widths(out!)).toEqual([[130, 170], [100, 200]]);
    expect(rows[0][0].w).toBe(100);
  });

  it('dragBoundary run scope moves the boundary in every row of the run', () => {
    const rows = [[c(100), c(200)], [c(100), c(200)], [c(150), c(150)]];
    const out = dragBoundary(rows, 1, 100, -40, 'run', 300);
    expect(widths(out!)).toEqual([[60, 240], [60, 240], [150, 150]]);
  });

  it('a span edge ignores scope row and moves all covered rows', () => {
    // A(100, rows 0-1) | B(200); row 1: D(200).
    const rows = [[c(100, 2), c(200)], [c(200)]];
    const out = dragBoundary(rows, 1, 100, 50, 'row', 300);
    expect(widths(out!)).toEqual([[150, 150], [150]]);
    expect(validTable(out!, 300)).toBe(true);
  });

  it('dragBoundary on a boundary beside a spanned-in range moves the owner and both neighbours', () => {
    // Row 0: E(100) | A(100, rows 0-1) | F(100). Row 1: G(100) | spanned | H(100).
    const rows = [[c(100), c(100, 2), c(100)], [c(100), c(100)]];
    const out = dragBoundary(rows, 1, 200, -20, 'row', 300);
    expect(widths(out!)).toEqual([[100, 80, 120], [100, 120]]);
    expect(validTable(out!, 300)).toBe(true);
    expect(dragBoundary(rows, 1, 100, 20, 'row', 300)).toEqual(dragBoundary(rows, 0, 100, 20, 'run', 300));
  });

  it('dragBoundary clamps at 24 px, for the whole run', () => {
    const one = [[c(100), c(200)]];
    expect(widths(dragBoundary(one, 0, 100, 500, 'row', 300)!)).toEqual([[276, 24]]);
    expect(widths(dragBoundary(one, 0, 100, -500, 'row', 300)!)).toEqual([[24, 276]]);
    // The second row's right cell is only 50 wide, so it limits dx for both rows.
    const run = [[c(100), c(150), c(50)], [c(100), c(50), c(150)]];
    expect(widths(dragBoundary(run, 0, 100, 100, 'run', 300)!)).toEqual([[126, 124, 50], [126, 24, 150]]);
    expect(widths(dragBoundary(run, 0, 100, -100, 'run', 300)!)).toEqual([[24, 226, 50], [24, 126, 150]]);
  });

  it('dragBoundary returns null when x is not a boundary', () => {
    expect(dragBoundary([[c(100), c(200)]], 0, 120, 10, 'row', 300)).toBeNull();
  });

  it('snapTargets lists boundaries of the rows above and below; snap pulls within 6 px', () => {
    const rows = [[c(100), c(200)], [c(150), c(150)], [c(50), c(100), c(150)]];
    expect(snapTargets(rows, 1)).toEqual([50, 100, 150]);
    expect(snap(104, [100, 200])).toBe(100);
    expect(snap(106, [100, 200])).toBe(100);
    expect(snap(107, [100, 200])).toBe(107);
    expect(snap(150, [])).toBe(150);
  });

  it('cellsInRange includes a touched spanning cell whole', () => {
    // Row 0: a(0-100) S(100-200, 2 rows) b(200-300); row 1: c(0-100) d(200-300)
    const rows = [[c(100), c(100, 2), c(100)], [c(100), c(100)]];
    // Anchor a, focus b: the x-range is the full width over row 0 only; S is in the row, so it is included once, whole.
    expect(cellsInRange(rows, { row: 0, index: 0 }, { row: 0, index: 2 })).toEqual([{ row: 0, index: 0 }, { row: 0, index: 1 }, { row: 0, index: 2 }]);
    // Rows are not expanded to S's extra row: c and d (row 1) stay out of the result above.
    // Anchor c, focus d over row 1: the x-range is the full width, and S covers row 1, so it is included.
    expect(cellsInRange(rows, { row: 1, index: 0 }, { row: 1, index: 1 })).toEqual([{ row: 0, index: 1 }, { row: 1, index: 0 }, { row: 1, index: 1 }]);
    // Anchor S itself: rows 0-1, x-range 100-200; nothing else overlaps.
    expect(cellsInRange(rows, { row: 0, index: 1 }, { row: 0, index: 1 })).toEqual([{ row: 0, index: 1 }]);
    // Anchor a, focus c: rows 0-1, x 0-100.
    expect(cellsInRange(rows, { row: 0, index: 0 }, { row: 1, index: 0 })).toEqual([{ row: 0, index: 0 }, { row: 1, index: 0 }]);
    // Anchor a, focus S: the rows are the union of the rows each covers (0-1), the x-range is 0-200: a, S, c.
    expect(cellsInRange(rows, { row: 0, index: 0 }, { row: 0, index: 1 })).toEqual([{ row: 0, index: 0 }, { row: 0, index: 1 }, { row: 1, index: 0 }]);
  });

  it('cellsInRange with rows that break differently picks overlapping cells', () => {
    const rows = [[c(100), c(200)], [c(200), c(100)]];
    // x 0-100 (row 0, first) to x 0-200 (row 1, first): x-range 0-200 over both rows.
    expect(cellsInRange(rows, { row: 0, index: 0 }, { row: 1, index: 0 })).toEqual([{ row: 0, index: 0 }, { row: 0, index: 1 }, { row: 1, index: 0 }]);
    // Reversed anchor and focus give the same set.
    expect(cellsInRange(rows, { row: 1, index: 0 }, { row: 0, index: 0 })).toEqual([{ row: 0, index: 0 }, { row: 0, index: 1 }, { row: 1, index: 0 }]);
    // Row 0's right cell (100-300) to row 1's right cell (200-300): x 100-300 over both rows.
    expect(cellsInRange(rows, { row: 0, index: 1 }, { row: 1, index: 1 })).toEqual([{ row: 0, index: 1 }, { row: 1, index: 0 }, { row: 1, index: 1 }]);
  });
});

const c = (w: number, rowspan = 1): CellSpec => ({ w, rowspan });
const W = 600;
const ok = (rows: CellSpec[][] | null): CellSpec[][] => {
  expect(rows).not.toBeNull();
  expect(validTable(rows!, W)).toBe(true);
  return rows!;
};
/** Two bit rows under a label that spans both: [label 200 rs2 | 400], [400]. */
const labelled = (): CellSpec[][] => [[c(200, 2), c(400)], [c(400)]];

describe('table structure (pure)', () => {
  it('insertCell halves the neighbour and keeps the sum', () => {
    const out = ok(insertCell([[c(300), c(300)]], 0, 0, 'right'));
    expect(out[0]).toEqual([c(150), c(150), c(300)]);
    const left = ok(insertCell([[c(301), c(299)]], 0, 0, 'left'));
    expect(left[0].map((x) => x.w)).toEqual([150, 151, 299]);
    expect(left[0].reduce((s, x) => s + x.w, 0)).toBe(W);
  });

  it('insertCell is null when either half would be under 24 px', () => {
    expect(insertCell([[c(47), c(553)]], 0, 0, 'left')).toBeNull();
    expect(insertCell([[c(48), c(552)]], 0, 0, 'left')).not.toBeNull();
  });

  it('insertCell next to a spanning cell makes a sibling with the same rowspan', () => {
    const out = ok(insertCell(labelled(), 0, 0, 'right'));
    expect(out[0]).toEqual([c(100, 2), c(100, 2), c(400)]);
    expect(out[1]).toEqual([c(400)]);
  });

  it('deleteCell gives the width to the right neighbour, else the left', () => {
    expect(ok(deleteCell([[c(100), c(200), c(300)]], 0, 1))[0]).toEqual([c(100), c(500)]);
    expect(ok(deleteCell([[c(100), c(200), c(300)]], 0, 2))[0]).toEqual([c(100), c(500)]);
  });

  it('deleteCell refuses the only cell of a row and a cell no neighbour can absorb', () => {
    expect(deleteCell([[c(600)]], 0, 0)).toBeNull();
    // row 1's only own cell sits beside a tall cell: nothing covers exactly its row
    expect(deleteCell(labelled(), 1, 0)).toBeNull();
  });

  it('deleteCell on a spanning cell removes it from every covered row', () => {
    const rows = [[c(200, 2), c(400)], [c(400)]];
    const out = ok(deleteCell(rows, 0, 0));
    expect(out).toEqual([[c(600)], [c(600)]]);
  });

  it('splitRowEven(…,4) gives widths summing to the cell\'s width', () => {
    const out = ok(splitRowEven([[c(301), c(299)]], 0, 0, 4));
    expect(out[0].slice(0, 4).map((x) => x.w)).toEqual(splitEven(301, 4));
    expect(out[0].slice(0, 4).reduce((s, x) => s + x.w, 0)).toBe(301);
  });

  it('splitRowEven is null for n < 2 or a piece under 24 px', () => {
    expect(splitRowEven([[c(300), c(300)]], 0, 0, 1)).toBeNull();
    expect(splitRowEven([[c(100), c(500)]], 0, 0, 5)).toBeNull();
  });

  it('splitRowEven on a spanning cell makes n spanning cells', () => {
    const out = ok(splitRowEven(labelled(), 0, 0, 2));
    expect(out[0]).toEqual([c(100, 2), c(100, 2), c(400)]);
  });

  it('mergeDown joins two cells with the same x-range', () => {
    const rows = [[c(300), c(300)], [c(300), c(150), c(150)]];
    const out = ok(mergeDown(rows, 0, 0));
    expect(out).toEqual([[c(300, 2), c(300)], [c(150), c(150)]]);
  });

  it('mergeDown is null when x-ranges differ', () => {
    expect(mergeDown([[c(300), c(300)], [c(200), c(400)]], 0, 0)).toBeNull();
    expect(sameRangeBelow([[c(300), c(300)], [c(200), c(400)]], 0, 0)).toBeNull();
    expect(mergeDown([[c(600)]], 0, 0)).toBeNull();
  });

  it('mergeDown is null when it would leave the lower row with no cells', () => {
    expect(mergeDown([[c(600)], [c(600)]], 0, 0)).toBeNull();
  });

  it('mergeDown grows by the lower cell\'s rowspan', () => {
    const rows: CellSpec[][] = [[c(300), c(300)], [c(300, 2), c(300)], [c(300)]];
    const out = ok(mergeDown(rows, 0, 0));
    expect(out[0][0].rowspan).toBe(3);
  });

  it('splitSpan gives each covered row a cell of the same x-range and width', () => {
    const rows: CellSpec[][] = [[c(200), c(200, 3), c(200)], [c(200), c(200)], [c(200), c(200)]];
    const out = ok(splitSpan(rows, 0, 1));
    expect(out).toEqual([[c(200), c(200), c(200)], [c(200), c(200), c(200)], [c(200), c(200), c(200)]]);
    expect(splitSpan(rows, 0, 0)).toBeNull();
  });

  it('insertRow copies the row\'s boundaries with rowspan-1 cells', () => {
    const rows = [[c(200), c(400)], [c(300), c(300)]];
    expect(ok(insertRow(rows, 0, 'below'))).toEqual([[c(200), c(400)], [c(200), c(400)], [c(300), c(300)]]);
    expect(ok(insertRow(rows, 1, 'above'))).toEqual([[c(200), c(400)], [c(300), c(300)], [c(300), c(300)]]);
  });

  it('insertRow inside a span grows it and omits its range', () => {
    const out = ok(insertRow(labelled(), 0, 'below'));
    expect(out).toEqual([[c(200, 3), c(400)], [c(400)], [c(400)]]);
    const above = ok(insertRow(labelled(), 1, 'above'));
    expect(above).toEqual([[c(200, 3), c(400)], [c(400)], [c(400)]]);
  });

  it('insertRow above a span-owner row gives the new row a cell for the range', () => {
    expect(ok(insertRow(labelled(), 0, 'above'))).toEqual([[c(200), c(400)], [c(200, 2), c(400)], [c(400)]]);
  });

  it('insertRow below the row where a span ends covers that range too', () => {
    expect(ok(insertRow(labelled(), 1, 'below'))).toEqual([[c(200, 2), c(400)], [c(400)], [c(200), c(400)]]);
  });

  it('deleteRow under a spanning cell shortens the span', () => {
    const out = ok(deleteRow(labelled(), 1));
    expect(out).toEqual([[c(200), c(400)]]);
  });

  it('deleteRow of the span\'s owner row hands the cell to the next row', () => {
    const rows: CellSpec[][] = [[c(200, 3), c(400)], [c(400)], [c(400)]];
    const out = ok(deleteRow(rows, 0));
    expect(out).toEqual([[c(200, 2), c(400)], [c(400)]]);
    // a span of 1 that is owned by the deleted row disappears
    expect(ok(deleteRow([[c(300), c(300)], [c(300), c(300)]], 0))).toEqual([[c(300), c(300)]]);
  });

  it('deleteRow refuses the last row', () => {
    expect(deleteRow([[c(600)]], 0)).toBeNull();
  });

  it('refuses results that would leave a row with no cell of its own (mergeDown)', () => {
    // merging the two full-width cells would leave row 1 with nothing of its own
    expect(mergeDown([[c(600)], [c(600)]], 0, 0)).toBeNull();
    // the same table with a second column is fine, so the refusal is about the empty row
    expect(mergeDown([[c(300), c(300)], [c(300), c(300)]], 0, 0)).not.toBeNull();
    // a row of only spanned-in cells is not a valid input either
    expect(insertCell([[c(300, 2), c(300, 2)], []], 0, 0, 'right')).toBeNull();
  });

  it('ops return null for an invalid input table or an out-of-range cell', () => {
    expect(insertCell([[c(100), c(100)], [c(150)]], 0, 0, 'left')).toBeNull();
    expect(splitSpan([[c(600)]], 4, 0)).toBeNull();
    expect(deleteRow([[c(600)], [c(600)]], 5)).toBeNull();
  });
});

/** Deterministic generator so a failing fuzz run reproduces. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

describe('table structure fuzz', () => {
  it('every op on random valid tables leaves a valid table', () => {
    const rnd = lcg(20261213);
    const pick = (n: number): number => Math.floor(rnd() * n);
    let applied = 0;
    let spanned = 0;
    let merged = 0;
    for (let run = 0; run < 60; run++) {
      let rows: CellSpec[][] = [[c(200), c(200), c(200)], [c(300), c(300)], [c(600)]];
      for (let step = 0; step < 40; step++) {
        const row = pick(rows.length);
        const index = pick(rows[row].length);
        const op = pick(8);
        const next = [
          () => insertCell(rows, row, index, rnd() < 0.5 ? 'left' : 'right'),
          () => deleteCell(rows, row, index),
          () => splitRowEven(rows, row, index, 2 + pick(3)),
          () => mergeDown(rows, row, index),
          () => splitSpan(rows, row, index),
          () => insertRow(rows, row, rnd() < 0.5 ? 'above' : 'below'),
          () => deleteRow(rows, row),
          () => mergeDown(rows, row, index),
        ][op]();
        if (next === null) continue;
        expect(validTable(next, W), `run ${run} step ${step} op ${op}`).toBe(true);
        expect(next.every((r) => r.length > 0)).toBe(true);
        if (op === 3 || op === 7) merged++;
        rows = next;
        applied++;
        if (rows.some((r) => r.some((x) => x.rowspan > 1))) spanned++;
      }
    }
    expect(applied).toBeGreaterThan(500);
    expect(spanned).toBeGreaterThan(0);
    expect(merged).toBeGreaterThan(0);
  });
});

describe('table clipboard text', () => {
  it('cellsToText joins with tabs and newlines', () => {
    expect(cellsToText([['a', 'b'], ['c', 'd']])).toBe('a\tb\nc\td');
    expect(cellsToText([['one line\tx\ny']])).toBe('one line x y');
    expect(cellsToText([])).toBe('');
  });

  it('textToCells splits by newline then tab and drops one trailing newline', () => {
    expect(textToCells('a\tb\r\nc\td\n')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(textToCells('solo')).toEqual([['solo']]);
    expect(textToCells('')).toEqual([]);
  });
});

describe('scaleToWidth', () => {
  it('scales column edges so every row still sums to the new width', () => {
    const rows = [[{ w: 100, rowspan: 2 }, { w: 100, rowspan: 1 }], [{ w: 100, rowspan: 1 }]];
    const out = scaleToWidth(rows, 601)!;
    expect(out[0].reduce((s, c) => s + c.w, 0)).toBe(601);
    expect(out[0][0].rowspan).toBe(2);
    expect(validTable(out, 601)).toBe(true);
  });
  it('refuses ragged rows and too-narrow results', () => {
    expect(scaleToWidth([[{ w: 100, rowspan: 1 }], [{ w: 50, rowspan: 1 }]], 600)).toBeNull();
    expect(scaleToWidth([[{ w: 100, rowspan: 1 }, { w: 100, rowspan: 1 }]], 30)).toBeNull();
  });
});
