export interface Rect { left: number; right: number; top: number; bottom: number }

const EDGE = 4;

/** Below the anchor, right edges aligned; flips above when it does not fit below; kept 4px inside the viewport. */
export function placeMenu(
  anchor: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 4,
): { left: number; top: number } {
  const clamp = (v: number, span: number, limit: number) => Math.max(EDGE, Math.min(v, limit - span - EDGE));
  const below = anchor.bottom + gap;
  const top = below + size.height + EDGE > viewport.height ? anchor.top - gap - size.height : below;
  return { left: clamp(anchor.right - size.width, size.width, viewport.width), top: clamp(top, size.height, viewport.height) };
}
