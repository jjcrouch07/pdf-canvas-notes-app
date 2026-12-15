import { describe, expect, it } from 'vitest';
import { safeColour, safeFontSize, safeFontFamily, sanitizeCellJSON } from '../../src/core/tableSanitize';

describe('safeColour', () => {
  it('accepts hex, functional and named colours', () => {
    for (const c of ['#fff', '#ffcc00', '#ffcc0080', 'rgb(1, 2, 3)', 'rgba(1,2,3,0.5)', 'hsl(10, 50%, 50%)', 'rgb(1 2 3 / 50%)', 'tomato']) expect(safeColour(c)).toBe(c);
  });
  it('rejects url(), injection and non-strings', () => {
    for (const c of ['url(https://x.test/a.png)', 'red; background:url(x)', 'rgb(1,2,3);x', '#ggg', 'a', 'x'.repeat(30), 5, null, undefined, {}]) expect(safeColour(c)).toBeNull();
  });
});

describe('font validators', () => {
  it('size and family', () => {
    expect(safeFontSize('12px')).toBe('12px');
    expect(safeFontSize('1.5em')).toBe('1.5em');
    expect(safeFontSize('12px; x')).toBeNull();
    expect(safeFontFamily('Georgia, "Times New Roman"')).toBe('Georgia, "Times New Roman"');
    expect(safeFontFamily('a;b')).toBeNull();
    expect(safeFontFamily('url(x)')).toBeNull();
  });
});

const cell = (attrs: unknown, marks: unknown[] = []) => ({ type: 'noteCell', attrs, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi', marks }] }] });
const marksOf = (j: any) => j.content[0].content[0].marks;

describe('sanitizeCellJSON', () => {
  it('cleans cell attrs', () => {
    const out = sanitizeCellJSON(cell({ w: 100, rowspan: 1, align: 'justify', valign: 'x', fill: 'url(https://x.test/a)', borders: 'garbage' })) as any;
    expect(out.attrs).toMatchObject({ align: 'left', valign: 'top', fill: null, borders: { t: true, r: true, b: true, l: true } });
    expect((sanitizeCellJSON(cell({ fill: 'red;x', borders: { t: false, r: 'no' } })) as any).attrs).toMatchObject({ fill: null, borders: { t: false, r: true, b: true, l: true } });
    expect((sanitizeCellJSON(cell({ fill: '#ffcc00', align: 'right' })) as any).attrs).toMatchObject({ fill: '#ffcc00', align: 'right' });
  });
  it('drops marks with bad attrs and keeps the text', () => {
    const out = sanitizeCellJSON(cell({}, [
      { type: 'bold' },
      { type: 'textStyle', attrs: { color: 'url(x)' } },
      { type: 'highlight', attrs: { color: '#ff0' } },
      { type: 'comment', attrs: { id: 'c1', text: 'a note about a student' } },
      { type: 'link', attrs: { href: 'javascript:alert(1)' } },
    ])) as any;
    expect(marksOf(out).map((m: any) => m.type)).toEqual(['bold', 'highlight']);
    expect(out.content[0].content[0].text).toBe('hi');
  });
  it('returns null for something that is not a cell', () => {
    expect(sanitizeCellJSON(null)).toBeNull();
    expect(sanitizeCellJSON({ type: 'noteTable' })).toBeNull();
  });
});
