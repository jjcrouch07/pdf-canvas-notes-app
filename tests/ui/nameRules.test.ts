import { describe, expect, it } from "vitest";
import { commitName } from "../../src/ui/docks/nameRules";

describe("commitName", () => {
  it("returns the trimmed draft", () => expect(commitName("Water", "  Heat ")).toBe("Heat"));
  it("returns null for a blank draft", () => expect(commitName("Water", "   ")).toBeNull());
  it("returns null when unchanged after trimming", () => expect(commitName("Water", "Water ")).toBeNull());
  it("does not truncate long names", () => {
    const long = "x".repeat(300);
    expect(commitName("Water", long)).toBe(long);
  });
});
