/** Client-pixel rectangle. */
export interface Rect { left: number; top: number; right: number; bottom: number }

export const BOX_W = 240;
export const BOX_MAX_H = 220;
export const BOX_GAP = 12;

/**
 * Where the comment box goes: beside the page, level with the commented text. Right of the page when there is room,
 * else left of it, else inside the pane's right edge. Never above the pane top or below its bottom.
 */
export function placeCommentBox(input: { anchorTop: number; page: Rect; pane: Rect; boxH: number }): { left: number; top: number; side: "right" | "left" | "inside" } {
  const { anchorTop, page, pane, boxH } = input;
  const top = Math.max(pane.top, Math.min(anchorTop, pane.bottom - boxH));
  const right = page.right + BOX_GAP;
  if (right + BOX_W <= pane.right) return { left: right, top, side: "right" };
  const left = page.left - BOX_GAP - BOX_W;
  if (left >= pane.left) return { left, top, side: "left" };
  return { left: Math.max(pane.left, pane.right - BOX_W - BOX_GAP), top, side: "inside" };
}
