import { describe, expect, it } from "vitest";
import { placeMenu } from "../../src/ui/docks/placeMenu";

const viewport = { width: 1000, height: 800 };
const size = { width: 190, height: 200 };

describe("placeMenu", () => {
  it("opens below the anchor with right edges aligned", () => {
    const anchor = { left: 500, right: 526, top: 100, bottom: 126 };
    expect(placeMenu(anchor, size, viewport)).toEqual({ left: 526 - 190, top: 126 + 4 });
  });
  it("flips above when it does not fit below", () => {
    const anchor = { left: 500, right: 526, top: 640, bottom: 666 };
    expect(placeMenu(anchor, size, viewport)).toEqual({ left: 336, top: 640 - 4 - 200 });
  });
  it("clamps to 4px from the left edge", () => {
    const anchor = { left: 0, right: 26, top: 100, bottom: 126 };
    expect(placeMenu(anchor, size, viewport).left).toBe(4);
  });
  it("clamps to 4px from the top when it fits neither way", () => {
    const anchor = { left: 500, right: 526, top: 50, bottom: 76 };
    const r = placeMenu(anchor, { width: 190, height: 790 }, viewport);
    expect(r.top).toBe(4);
  });
});
