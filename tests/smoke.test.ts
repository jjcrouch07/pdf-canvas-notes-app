import { describe, expect, it } from "vitest";

describe("smoke", () => {
  it("runs under jsdom", () => {
    expect(1 + 1).toBe(2);
    expect(typeof document).toBe("object");
  });
});
