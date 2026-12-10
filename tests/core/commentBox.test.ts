import { describe, expect, it } from "vitest";
import { BOX_GAP, BOX_W, placeCommentBox, type Rect } from "../../src/core/commentBox";

const pane: Rect = { left: 0, top: 100, right: 1200, bottom: 800 };
const page: Rect = { left: 200, top: 100, right: 700, bottom: 1500 };

describe("placeCommentBox", () => {
  it("sits to the right of the page when there is room", () => {
    expect(placeCommentBox({ anchorTop: 300, page, pane, boxH: 80 })).toEqual({ left: 700 + BOX_GAP, top: 300, side: "right" });
  });

  it("flips left when the right is too narrow", () => {
    const narrow: Rect = { ...pane, right: 800 };
    const shifted: Rect = { ...page, left: 400 };
    expect(placeCommentBox({ anchorTop: 300, page: shifted, pane: narrow, boxH: 80 })).toEqual({ left: 400 - BOX_GAP - BOX_W, top: 300, side: "left" });
  });

  it("goes inside the pane when neither side has room", () => {
    const tight: Rect = { left: 150, top: 100, right: 800, bottom: 800 };
    const r = placeCommentBox({ anchorTop: 300, page, pane: tight, boxH: 80 });
    expect(r.side).toBe("inside");
    expect(r.left).toBe(800 - BOX_W - BOX_GAP);
  });

  it("inside never starts left of the pane", () => {
    const tiny: Rect = { left: 0, top: 100, right: 150, bottom: 800 };
    expect(placeCommentBox({ anchorTop: 300, page: { ...page, left: 10, right: 140 }, pane: tiny, boxH: 80 }).left).toBe(0);
  });

  it("top follows the anchor", () => {
    expect(placeCommentBox({ anchorTop: 450, page, pane, boxH: 80 }).top).toBe(450);
  });

  it("top is clamped to the pane top and bottom", () => {
    expect(placeCommentBox({ anchorTop: 20, page, pane, boxH: 80 }).top).toBe(100);
    expect(placeCommentBox({ anchorTop: 790, page, pane, boxH: 80 }).top).toBe(720);
  });

  it("a box taller than the pane starts at the pane top", () => {
    expect(placeCommentBox({ anchorTop: 400, page, pane, boxH: 900 }).top).toBe(100);
  });
});
