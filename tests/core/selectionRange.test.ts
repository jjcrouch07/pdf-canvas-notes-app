import { describe, expect, it } from "vitest";
import { clipRangeToPage } from "../../src/core/selectionRange";

function twoPages() {
  document.body.innerHTML = `
    <div id="p1" data-page="1"><div class="textLayer"><span id="s1">alpha beta</span></div><div class="hl-layer"></div></div>
    <div id="p2" data-page="2"><div class="textLayer"><span id="s2">gamma delta</span></div><div class="hl-layer"></div></div>`;
  const q = (id: string) => document.getElementById(id)!;
  return { p1: q("p1"), p2: q("p2"), t1: q("s1").firstChild!, t2: q("s2").firstChild! };
}

describe("clipRangeToPage", () => {
  it("cuts a selection that runs into the next page back to the end of the first page's text", () => {
    const { p1, t1, t2 } = twoPages();
    const range = document.createRange();
    range.setStart(t1, 6);
    range.setEnd(t2, 5);
    expect(range.toString()).toContain("gamma");
    const clipped = clipRangeToPage(range, p1);
    expect(clipped.toString()).toBe("beta");
  });
  it("leaves a selection inside one page alone", () => {
    const { p1, t1 } = twoPages();
    const range = document.createRange();
    range.setStart(t1, 0);
    range.setEnd(t1, 5);
    expect(clipRangeToPage(range, p1)).toBe(range);
  });
});
