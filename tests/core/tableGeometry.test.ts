import { describe, it, expect } from 'vitest';
import { layoutRows, splitEven, validTable } from '../../src/core/tableGeometry';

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
});
