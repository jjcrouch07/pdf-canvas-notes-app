/**
 * OneNote-style ordered list markers. Typing `1.`, `A.`, `a.`, `I.` or `i.` (followed by a
 * space, handled by the editor) starts a list in that style. `i.`/`I.` are roman; every other
 * single letter is alphabetic. Written fresh from the spec, not ported from the plugin.
 */

export type ListStyle = "decimal" | "upper-alpha" | "lower-alpha" | "upper-roman" | "lower-roman";

const ROMAN: Array<[number, string]> = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
  [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

function toRoman(n: number): string {
  let out = "";
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
}

const VALUE: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

/** Value of a lowercase roman numeral, or null when it is not in canonical form. */
function fromRoman(s: string): number | null {
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const v = VALUE[s[i]];
    if (v === undefined) return null;
    total += v < (VALUE[s[i + 1]] ?? 0) ? -v : v;
  }
  return total > 0 && toRoman(total) === s ? total : null;
}

export type ListSuffix = "." | ")";

export function parseOrderedMarker(text: string): { style: ListStyle; start: number; suffix: ListSuffix } | null {
  const suffix = text.slice(-1);
  if (suffix !== "." && suffix !== ")") return null;
  const parsed = parseToken(text.slice(0, -1));
  return parsed ? { ...parsed, suffix } : null;
}

function parseToken(token: string): { style: ListStyle; start: number } | null {
  if (/^\d{1,4}$/.test(token)) {
    const n = Number(token);
    return n >= 1 ? { style: "decimal", start: n } : null;
  }
  if (/^[a-z]$/.test(token) && token !== "i") return { style: "lower-alpha", start: token.charCodeAt(0) - 96 };
  if (/^[A-Z]$/.test(token) && token !== "I") return { style: "upper-alpha", start: token.charCodeAt(0) - 64 };
  if (/^[ivxlcdm]+$/.test(token)) {
    const n = fromRoman(token);
    return n === null ? null : { style: "lower-roman", start: n };
  }
  if (/^[IVXLCDM]+$/.test(token)) {
    const n = fromRoman(token.toLowerCase());
    return n === null ? null : { style: "upper-roman", start: n };
  }
  return null;
}

const LADDER: ListStyle[] = ["decimal", "lower-alpha", "lower-roman"];

export const defaultStyleForDepth = (depth: number): ListStyle => LADDER[depth % LADDER.length];

/** Style for a new nested list: what was last used at this depth in the same outline, else the ladder. */
export const styleForNewList = (depth: number, earlier: ReadonlyMap<number, ListStyle>): ListStyle =>
  earlier.get(depth) ?? defaultStyleForDepth(depth);
