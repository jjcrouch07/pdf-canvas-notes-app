/**
 * The overflow rule for right tab stops. A right stop ends the text before its tab on the stop; when that text grows
 * too wide for its column, the tab skips to a later stop and the text lands in the wrong column. Pure: no DOM.
 */

export interface TabState { stop: number; kind: string }

/**
 * True when a typed edit made some right tab land on a later stop than before. Only plain text edits count, so a
 * different number of tabs (a tab was added or removed) is never an overflow, and left/centre/decimal tabs are meant to move on.
 */
export function overflowed(before: readonly TabState[], after: readonly TabState[]): boolean {
  if (before.length !== after.length) return false;
  return before.some((b, i) => b.kind === "right" && after[i].stop > b.stop);
}
