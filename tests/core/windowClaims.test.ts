import { describe, expect, it } from "vitest";
import { claim, contested, ownerOf, release, type Claims } from "../../src/core/windowClaims";

const none: Claims = new Map();

describe("window claims", () => {
  it("another live window's claim is reported as the owner", () => {
    const c = claim(none, "/nb/a", "main");
    expect(ownerOf(c, "/nb/a", "win-2", ["main", "win-2"])).toBe("main");
  });
  it("a window's own claim is not 'elsewhere'", () => {
    const c = claim(none, "/nb/a", "main");
    expect(ownerOf(c, "/nb/a", "main", ["main"])).toBeNull();
  });
  it("a claim whose window is gone no longer counts (crash or force quit)", () => {
    const c = claim(none, "/nb/a", "win-1");
    expect(ownerOf(c, "/nb/a", "main", ["main"])).toBeNull();
  });
  it("claiming a second notebook drops the window's first claim", () => {
    const c = claim(claim(none, "/nb/a", "main"), "/nb/b", "main");
    expect(ownerOf(c, "/nb/a", "win-2", ["main", "win-2"])).toBeNull();
    expect(ownerOf(c, "/nb/b", "win-2", ["main", "win-2"])).toBe("main");
  });
  it("release frees the window's notebook", () => {
    const c = release(claim(none, "/nb/a", "main"), "main");
    expect(ownerOf(c, "/nb/a", "win-2", ["main", "win-2"])).toBeNull();
  });
  it("in a tie the lower window label wins", () => {
    const c = claim(none, "/nb/a", "main");
    expect(contested(c, "/nb/a", "win-2", ["main", "win-2"])).toBe("main");
    const d = claim(none, "/nb/a", "win-2");
    expect(contested(d, "/nb/a", "main", ["main", "win-2"])).toBeNull();
  });
});
