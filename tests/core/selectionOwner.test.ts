import { describe, expect, it } from "vitest";
import { reportSelection } from "../../src/core/selectionOwner";

type Sel = { owner: string; text: string };
const fromA: Sel = { owner: "tabA", text: "photosynthesis" };
const fromB: Sel = { owner: "tabB", text: "mitochondria" };

describe("reportSelection", () => {
  it("another pane's null does not clear pane A's selection, in either listener order", () => {
    // A then B on the same mouseup
    expect(reportSelection(reportSelection(null, "tabA", fromA), "tabB", null)).toBe(fromA);
    // B then A
    expect(reportSelection(reportSelection(null, "tabB", null), "tabA", fromA)).toBe(fromA);
  });

  it("pane A's own null clears its selection", () => {
    expect(reportSelection(fromA, "tabA", null)).toBeNull();
  });

  it("a new selection replaces the old one whichever pane made it", () => {
    expect(reportSelection(fromA, "tabB", fromB)).toBe(fromB);
    // then A clears itself on the same mouseup: B's selection stays
    expect(reportSelection(fromB, "tabA", null)).toBe(fromB);
  });

  it("null over nothing stays nothing", () => {
    expect(reportSelection<Sel>(null, "tabA", null)).toBeNull();
  });
});
