import { describe, expect, it } from "vitest";
import { isTypingTarget, nudge, pointInside } from "../../src/layout/pointer";

const rect = { left: 10, right: 110, top: 20, bottom: 220 };

describe("pointInside", () => {
  it("is true inside and on the edge", () => {
    expect(pointInside(50, 100, rect, 0)).toBe(true);
    expect(pointInside(10, 20, rect, 0)).toBe(true);
  });

  it("is false outside with no margin", () => {
    expect(pointInside(5, 100, rect, 0)).toBe(false);
    expect(pointInside(50, 230, rect, 0)).toBe(false);
  });

  it("honours the margin on every side", () => {
    expect(pointInside(5, 100, rect, 6)).toBe(true);
    expect(pointInside(116, 100, rect, 6)).toBe(true);
    expect(pointInside(50, 14, rect, 6)).toBe(true);
    expect(pointInside(50, 226, rect, 6)).toBe(true);
    expect(pointInside(50, 227, rect, 6)).toBe(false);
  });
});

describe("isTypingTarget", () => {
  it("is true for inputs, textareas, selects and editable content", () => {
    expect(isTypingTarget(document.createElement("input"))).toBe(true);
    expect(isTypingTarget(document.createElement("textarea"))).toBe(true);
    expect(isTypingTarget(document.createElement("select"))).toBe(true);
    const div = document.createElement("div");
    div.setAttribute("contenteditable", "true");
    const child = document.createElement("p");
    div.appendChild(child);
    expect(isTypingTarget(div)).toBe(true);
    expect(isTypingTarget(child)).toBe(true);
  });

  it("is false for buttons, plain elements and null", () => {
    expect(isTypingTarget(document.createElement("button"))).toBe(false);
    expect(isTypingTarget(document.createElement("div"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("nudge", () => {
  it("moves 16 px per arrow press and 48 with Shift", () => {
    expect(nudge("ArrowLeft", false)).toBe(-16);
    expect(nudge("ArrowRight", false)).toBe(16);
    expect(nudge("ArrowLeft", true)).toBe(-48);
    expect(nudge("ArrowRight", true)).toBe(48);
  });

  it("ignores other keys", () => {
    expect(nudge("Enter", false)).toBeNull();
    expect(nudge("a", true)).toBeNull();
  });
});
