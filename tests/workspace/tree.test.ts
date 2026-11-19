import { describe, expect, it } from "vitest";
import {
  MIN_SHARE,
  leaves,
  removePane,
  resizeAt,
  splitPane,
  type LayoutNode,
} from "../../src/workspace/tree";

const p = (id: string): LayoutNode => ({ t: "pane", id });
const row = (kids: LayoutNode[], sizes = kids.map(() => 1)): LayoutNode => ({
  t: "split",
  dir: "row",
  kids,
  sizes,
});
const col = (kids: LayoutNode[], sizes = kids.map(() => 1)): LayoutNode => ({
  t: "split",
  dir: "col",
  kids,
  sizes,
});

describe("leaves", () => {
  it("lists a nested split in reading order", () => {
    expect(leaves(row([p("a"), col([p("b"), p("c")])]))).toEqual(["a", "b", "c"]);
  });
  it("is empty for null", () => {
    expect(leaves(null)).toEqual([]);
  });
});

describe("removePane", () => {
  it("returns the other leaf when one of two panes is removed", () => {
    expect(removePane(row([p("a"), p("b")]), "a")).toEqual(p("b"));
  });
  it("returns null when the only pane is removed", () => {
    expect(removePane(p("a"), "a")).toBeNull();
  });
  it("keeps two sizes when removing from a three-way split", () => {
    const out = removePane(row([p("a"), p("b"), p("c")], [1, 2, 3]), "b");
    expect(out).toEqual(row([p("a"), p("c")], [1, 3]));
  });
  it("merges a nested split of the same direction into its parent", () => {
    const tree = row([p("a"), col([p("b"), row([p("c"), p("d")])])]);
    const out = removePane(tree, "b");
    expect(out).toEqual(row([p("a"), p("c"), p("d")], [1, 0.5, 0.5]));
  });
});

describe("splitPane", () => {
  it("splits a lone pane to the right", () => {
    expect(splitPane(p("a"), "a", "right", "b")).toEqual(row([p("a"), p("b")], [1, 1]));
  });
  it("puts the new pane first for left and top", () => {
    expect(splitPane(p("a"), "a", "left", "b")).toEqual(row([p("b"), p("a")], [1, 1]));
    expect(splitPane(p("a"), "a", "top", "b")).toEqual(col([p("b"), p("a")], [1, 1]));
  });
  it("adds a sibling when the parent already has the direction", () => {
    const out = splitPane(row([p("a"), p("c")], [2, 1]), "a", "right", "b");
    expect(out).toEqual(row([p("a"), p("b"), p("c")], [1, 1, 1]));
  });
  it("nests a column when splitting below inside a row", () => {
    const out = splitPane(row([p("a"), p("c")]), "a", "bottom", "b");
    expect(out).toEqual(row([col([p("a"), p("b")]), p("c")], [1, 1]));
  });
});

describe("resizeAt", () => {
  it("clamps so the second child keeps MIN_SHARE of the total", () => {
    const out = resizeAt(row([p("a"), p("b")]), [], 0, 0.9);
    if (out.t !== "split") throw new Error("expected split");
    expect(out.sizes[1]).toBeCloseTo(MIN_SHARE * 2, 10);
    expect(out.sizes[0] + out.sizes[1]).toBeCloseTo(2, 10);
  });
  it("clamps the first child on a negative delta", () => {
    const out = resizeAt(row([p("a"), p("b")]), [], 0, -0.9);
    if (out.t !== "split") throw new Error("expected split");
    expect(out.sizes[0]).toBeCloseTo(MIN_SHARE * 2, 10);
  });
  it("moves a fraction of the total within bounds", () => {
    const out = resizeAt(row([p("a"), p("b")]), [], 0, 0.25);
    if (out.t !== "split") throw new Error("expected split");
    expect(out.sizes[0]).toBeCloseTo(1.5, 10);
    expect(out.sizes[1]).toBeCloseTo(0.5, 10);
  });
  it("follows a path to a nested split", () => {
    const tree = row([p("a"), col([p("b"), p("c")])]);
    const out = resizeAt(tree, [1], 0, 0.25);
    if (out.t !== "split" || out.kids[1].t !== "split") throw new Error("shape");
    expect(out.kids[1].sizes[0]).toBeCloseTo(1.5, 10);
    expect(out.sizes).toEqual([1, 1]);
  });
});
