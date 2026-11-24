import type { Zone } from "./tree";

export interface Rect { left: number; top: number; width: number; height: number }

/**
 * Where a drag over a pane would land. The tab strip and the middle of the body join the pane's tabs; the outer
 * quarters (left, right) and fifths (top, bottom) of the body split it. Pure, so it is tested without a DOM.
 */
export function dropZoneAt(rect: Rect, point: { x: number; y: number }, stripHeight: number): "tab" | Zone {
  const x = point.x - rect.left;
  const y = point.y - rect.top;
  if (y < stripHeight) return "tab";
  if (x < rect.width / 4) return "left";
  if (x > (rect.width * 3) / 4) return "right";
  const body = rect.height - stripHeight;
  const by = y - stripHeight;
  if (by < body / 5) return "top";
  if (by > (body * 4) / 5) return "bottom";
  return "tab";
}

/** The area to highlight, in the same coordinates as `rect`: half the body for a split, the whole body for a tab. */
export function zoneBox(rect: Rect, zone: "tab" | Zone, stripHeight: number): Rect {
  const top = rect.top + stripHeight;
  const body = rect.height - stripHeight;
  const halfW = rect.width / 2;
  const halfH = body / 2;
  switch (zone) {
    case "left": return { left: rect.left, top, width: halfW, height: body };
    case "right": return { left: rect.left + halfW, top, width: halfW, height: body };
    case "top": return { left: rect.left, top, width: rect.width, height: halfH };
    case "bottom": return { left: rect.left, top: top + halfH, width: rect.width, height: halfH };
    default: return { left: rect.left, top, width: rect.width, height: body };
  }
}
