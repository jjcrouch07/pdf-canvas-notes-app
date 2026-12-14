/** Validators for data that arrives from the clipboard (untrusted: any web page can set our custom type). Pure, no DOM. */

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const FUNC = /^(?:rgb|rgba|hsl|hsla)\([\d\s,.%/]{1,60}\)$/i;
const NAMED = /^[a-zA-Z]{3,20}$/;

/** The colour when it is a plain CSS colour (hex, rgb/hsl function of numbers, or a colour word), else null. Never a url() or anything with a semicolon. */
export function safeColour(v: unknown): string | null {
  return typeof v === 'string' && (HEX.test(v) || FUNC.test(v) || NAMED.test(v)) ? v : null;
}

export function safeFontSize(v: unknown): string | null {
  return typeof v === 'string' && /^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/.test(v) ? v : null;
}

export function safeFontFamily(v: unknown): string | null {
  return typeof v === 'string' && /^[\w\s,'"-]{1,100}$/.test(v) ? v : null;
}

const oneOf = (v: unknown, allowed: string[], fallback: string): string => (typeof v === 'string' && allowed.includes(v) ? v : fallback);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): boolean => typeof v === 'string' && v.length <= 2000;
const safeHref = (v: unknown): boolean => typeof v === 'string' && v.length <= 2000 && /^(https?:|mailto:)/i.test(v);

/** True when every attr of a mark of a known kind passes; unknown kinds pass (the schema drops types it lacks). A null attr means unset. */
function markOk(mark: unknown): boolean {
  if (!isObj(mark) || typeof mark.type !== 'string') return false;
  const a = isObj(mark.attrs) ? mark.attrs : {};
  const opt = (v: unknown, ok: (x: unknown) => boolean): boolean => v === undefined || v === null || ok(v);
  switch (mark.type) {
    case 'textStyle': return opt(a.color, (v) => safeColour(v) !== null) && opt(a.fontSize, (v) => safeFontSize(v) !== null) && opt(a.fontFamily, (v) => safeFontFamily(v) !== null);
    case 'highlight': return opt(a.color, (v) => safeColour(v) !== null);
    case 'comment': return opt(a.id, text) && opt(a.text, text);
    case 'link': return opt(a.href, safeHref);
    default: return true;
  }
}

function cleanInner(n: unknown): unknown {
  if (!isObj(n)) return n;
  const out: Record<string, unknown> = { ...n };
  if (Array.isArray(n.marks)) out.marks = n.marks.filter(markOk);
  if (Array.isArray(n.content)) out.content = n.content.map(cleanInner);
  return out;
}

/** A copy of a cell's JSON with its attrs and every mark's attrs checked: bad values become defaults, a mark with a bad attr is dropped (its text stays). Null when it is not a cell. */
export function sanitizeCellJSON(json: unknown): Record<string, unknown> | null {
  if (!isObj(json) || json.type !== 'noteCell') return null;
  const a = isObj(json.attrs) ? json.attrs : {};
  const b = isObj(a.borders) ? a.borders : {};
  const attrs = {
    ...a,
    align: oneOf(a.align, ['left', 'center', 'right'], 'left'),
    valign: oneOf(a.valign, ['top', 'middle', 'bottom'], 'top'),
    fill: safeColour(a.fill),
    borders: { t: b.t !== false, r: b.r !== false, b: b.b !== false, l: b.l !== false },
  };
  return { ...(cleanInner({ ...json, attrs }) as Record<string, unknown>) };
}
