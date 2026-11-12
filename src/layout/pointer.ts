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
