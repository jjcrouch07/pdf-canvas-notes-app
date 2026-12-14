import { describe, it, expect } from 'vitest';
import { cellAbove, cellBelow, layoutRows, splitEven, validTable } from '../../src/core/tableGeometry';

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
});
