import { describe, expect, it } from "vitest";
import { ClickGuard } from "../../src/core/clickGuard";

describe("ClickGuard", () => {
  it("swallows the click that follows a drag-selection, once", () => {
    const g = new ClickGuard();
    g.selected();
    expect(g.consume()).toBe(true);
    expect(g.consume()).toBe(false);
  });
  it("lets an ordinary click through", () => expect(new ClickGuard().consume()).toBe(false));
  it("a new press cancels a pending swallow, so a later real click is not lost", () => {
    const g = new ClickGuard();
    g.selected();
    g.pressed();
    expect(g.consume()).toBe(false);
  });
});
