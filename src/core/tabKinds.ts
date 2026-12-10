/**
 * Tab stop kinds. A stop is a plain px position; its kind says how text lines up on it (a right stop ends the text before
 * its tab on the stop; the others place the text after the tab).
 * Kinds live in a side map (px -> kind) so old notes, which have none, load with every stop left. Pure: no DOM.
 */

export type TabKind = "left" | "center" | "right" | "decimal";
export const TAB_KINDS: readonly TabKind[] = ["left", "center", "right", "decimal"];

/** Only non-left kinds are stored; the key is `String(px)`. */
export type TabKinds = Readonly<Record<string, Exclude<TabKind, "left">>>;

/** A tab is never narrower than this, so the caret and text stay apart. */
export const MIN_TAB_PX = 4;

export const nextTabKind = (k: TabKind): TabKind => TAB_KINDS[(TAB_KINDS.indexOf(k) + 1) % TAB_KINDS.length];

/** The one letter that marks a kind on the ruler and rails. */
export const kindLetter = (k: TabKind): "L" | "C" | "R" | "D" => ({ left: "L", center: "C", right: "R", decimal: "D" } as const)[k];

/** A stop at exactly `px` (whole px, no grid), or null when it is not a number or falls outside 1..`max`. */
export function exactStop(px: number, max: number): number | null {
  if (!Number.isFinite(px)) return null;
  const r = Math.round(px);
  return r >= 1 && r <= max ? r : null;
}

export const kindAt = (kinds: TabKinds | undefined, stop: number): TabKind => kinds?.[String(stop)] ?? "left";

const isStored = (v: unknown): v is Exclude<TabKind, "left"> => v === "center" || v === "right" || v === "decimal";

/** Reads a stored map (JSON text or an object). Anything invalid is dropped, never thrown on. */
export function parseTabKinds(raw: unknown): TabKinds {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try { v = JSON.parse(raw); } catch { return {}; }
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, Exclude<TabKind, "left">> = {};
  // "split" was a short-lived kind that became what right now does.
  for (const [k, kind] of Object.entries(v)) if (k !== "__proto__" && Number.isFinite(Number(k)) && isStored(kind === "split" ? "right" : kind)) out[k] = kind === "split" ? "right" : (kind as Exclude<TabKind, "left">);
  return out;
}

export function withKind(kinds: TabKinds, stop: number, kind: TabKind): TabKinds {
  const { [String(stop)]: _dropped, ...rest } = kinds;
  return kind === "left" ? rest : { ...rest, [String(stop)]: kind };
}

export function pruneKinds(kinds: TabKinds, stops: readonly number[]): TabKinds {
  const keep = new Set(stops.map(String));
  return Object.fromEntries(Object.entries(kinds).filter(([k]) => keep.has(k))) as TabKinds;
}

/**
 * The width a tab needs so the text after it lines up on `stop` (a right tab needs none: the label before it is moved). `x` is where the tab starts; `after.width` is the
 * width of the text up to the next tab or the end of the line, and `beforeDecimal` how much of it comes before its
 * first "." (null when there is none, in which case decimal text ends at the stop).
 */
export function tabWidth(kind: TabKind, x: number, stop: number, after: { width: number; beforeDecimal: number | null }): number {
  if (kind === "right") return 0; // the label's spacer (see labelLead) already moved the tab onto the stop
  const offset = kind === "center" ? after.width / 2 : kind === "decimal" ? (after.beforeDecimal ?? after.width) : 0;
  const w = stop - x - offset;
  if (!Number.isFinite(w)) return MIN_TAB_PX;
  // A left tab that still has room must end exactly on its stop, else the text after it sits past the stop. The floor
  // is only for a tab with no room (text already at or past the stop) and for centre/right/decimal text that does not fit.
  if (kind === "left" && w > 0) return w;
  return Math.max(MIN_TAB_PX, w);
}

/** How far the label before a right tab must move right so its end (at `x`) lands on `stop`; 0 when it is already there or past. */
export function labelLead(x: number, stop: number): number {
  const d = stop - x;
  return Number.isFinite(d) && d > 0 ? d : 0;
}
