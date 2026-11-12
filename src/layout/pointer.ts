export interface RectLike { left: number; right: number; top: number; bottom: number }

/** True when (x, y) is inside `r` grown by `margin` on every side. */
export function pointInside(x: number, y: number, r: RectLike, margin: number): boolean {
  return x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin;
}

/** True when keystrokes are meant for text: inputs, textareas, selects and editable content. */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return true;
  return t.isContentEditable === true || t.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

const NUDGE = 16;
const NUDGE_SHIFT = 48;

/** Keyboard resize of a handle: the signed width change for an arrow key (bigger with Shift), else null. */
export function nudge(key: string, shift: boolean): number | null {
  if (key === "ArrowLeft") return shift ? -NUDGE_SHIFT : -NUDGE;
  if (key === "ArrowRight") return shift ? NUDGE_SHIFT : NUDGE;
  return null;
}

export interface PointerSample { t: number; x: number }

/** A release this long after the last pointer move counts as a stop, not a flick. */
const STALE_MS = 80;

/**
 * Pointer velocity in px/s at release, from samples of (timestamp ms, x). Looks at the most recent
 * `windowMs`; if only the last sample falls inside it, uses the one before. Zero when it cannot tell, or when
 * `releaseTime` (ms, same clock) is more than STALE_MS after the last sample.
 */
export function releaseVelocity(samples: readonly PointerSample[], windowMs = 90, releaseTime?: number): number {
  const n = samples.length;
  if (n < 2) return 0;
  const last = samples[n - 1];
  // the pointer was held still before release: no samples arrive then, so the old motion must not count
  if (releaseTime !== undefined && releaseTime - last.t > STALE_MS) return 0;
  let first = samples.find((s) => s.t >= last.t - windowMs) ?? last;
  if (first === last) first = samples[n - 2];
  const dt = last.t - first.t;
  return dt > 0 ? ((last.x - first.x) / dt) * 1000 : 0;
}
