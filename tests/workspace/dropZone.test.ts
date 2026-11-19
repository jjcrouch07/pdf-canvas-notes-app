import { describe, expect, it } from "vitest";
import { dropZoneAt, zoneBox } from "../../src/workspace/dropZone";

const rect = { left: 0, top: 0, width: 400, height: 300 };

describe("dropZoneAt", () => {
  it("top strip is tab", () => expect(dropZoneAt(rect, { x: 50, y: 10 }, 32)).toBe("tab"));
  it("left quarter", () => expect(dropZoneAt(rect, { x: 50, y: 150 }, 32)).toBe("left"));
  it("right quarter", () => expect(dropZoneAt(rect, { x: 350, y: 150 }, 32)).toBe("right"));
  it("top fifth of the body", () => expect(dropZoneAt(rect, { x: 200, y: 40 }, 32)).toBe("top"));
  it("bottom fifth", () => expect(dropZoneAt(rect, { x: 200, y: 290 }, 32)).toBe("bottom"));
  it("middle is tab", () => expect(dropZoneAt(rect, { x: 200, y: 150 }, 32)).toBe("tab"));
  it("honours the pane origin", () => {
    expect(dropZoneAt({ ...rect, left: 100, top: 50 }, { x: 150, y: 200 }, 32)).toBe("left");
  });
});

describe("zoneBox", () => {
  it("right starts at half the width", () => {
    expect(zoneBox(rect, "right", 32)).toEqual({ left: 200, top: 32, width: 200, height: 268 });
  });
  it("left covers the left half of the body", () => {
    expect(zoneBox(rect, "left", 32)).toEqual({ left: 0, top: 32, width: 200, height: 268 });
  });
  it("top and bottom cover half the body", () => {
    expect(zoneBox(rect, "top", 32)).toEqual({ left: 0, top: 32, width: 400, height: 134 });
    expect(zoneBox(rect, "bottom", 32)).toEqual({ left: 0, top: 166, width: 400, height: 134 });
  });
  it("tab covers the body", () => {
    expect(zoneBox(rect, "tab", 32)).toEqual({ left: 0, top: 32, width: 400, height: 268 });
  });
});
