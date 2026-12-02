import { describe, expect, it } from "vitest";
import { addTag, allTags, groupByTag, normalizeTag, removeTag } from "../../src/core/labels";

describe("normalizeTag", () => {
  it("trims and collapses spaces", () => expect(normalizeTag("  Gen   Ed ")).toBe("Gen Ed"));
  it("returns null for empty or blank input", () => {
    expect(normalizeTag("")).toBeNull();
    expect(normalizeTag("   ")).toBeNull();
  });
});

describe("addTag / removeTag", () => {
  it("does not add a case-insensitive duplicate and keeps the first spelling", () => {
    expect(addTag(["Gen-Ed"], "gen-ed")).toEqual(["Gen-Ed"]);
  });
  it("adds a new tag and ignores blank input", () => {
    expect(addTag(undefined, "Major")).toEqual(["Major"]);
    expect(addTag(["Major"], "  ")).toEqual(["Major"]);
  });
  it("removes case-insensitively", () => expect(removeTag(["Gen-Ed", "Major"], "gen-ed")).toEqual(["Major"]));
});

describe("allTags", () => {
  it("is unique (case-insensitive, first spelling) and sorted", () => {
    expect(allTags([["Test 2", "gen-ed"], undefined, ["Gen-Ed", "Final"]])).toEqual(["Final", "gen-ed", "Test 2"]);
  });
});

describe("groupByTag", () => {
  const items = [
    { id: 1, tags: ["Test 1", "Final"] },
    { id: 2, tags: ["Test 1"] },
    { id: 3, tags: undefined },
  ];
  it("lists an item under each of its tags, untagged last", () => {
    const g = groupByTag(items, (i) => i.tags);
    expect(g.map((x) => [x.tag, x.items.map((i) => i.id)])).toEqual([["Final", [1]], ["Test 1", [1, 2]], [null, [3]]]);
  });
  it("has no untagged group when everything is tagged", () => {
    expect(groupByTag([items[0]], (i) => i.tags).some((g) => g.tag === null)).toBe(false);
  });
});
