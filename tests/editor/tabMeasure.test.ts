import { afterEach, describe, expect, it } from "vitest";
import { measureAfterTab } from "../../src/editor/tabMeasure";

let host: HTMLElement | null = null;
afterEach(() => { host?.remove(); host = null; });
/** Builds HTML in the document and returns the first tab in it. */
const tabIn = (html: string): HTMLElement => {
  host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host.querySelector<HTMLElement>(".tab-char")!;
};
/** Every character is 10 px wide. */
const tenPerChar = (r: Range): number => r.toString().length * 10;
const TAB = `<span class="tab-char"></span>`;

describe("measureAfterTab", () => {
  it("measures the text after the tab and how much comes before its decimal point", () => {
    expect(measureAfterTab(tabIn(`<p>1${TAB}0.1111</p>`), tenPerChar)).toEqual({ width: 60, beforeDecimal: 10 });
  });
  it("has no decimal position when the text has no point", () => {
    expect(measureAfterTab(tabIn(`<p>${TAB}15</p>`), tenPerChar)).toEqual({ width: 20, beforeDecimal: null });
  });
  it("uses the first point when there are several", () => {
    expect(measureAfterTab(tabIn(`<p>${TAB}1.2.3</p>`), tenPerChar)).toEqual({ width: 50, beforeDecimal: 10 });
  });
  it("stops at the next tab", () => {
    expect(measureAfterTab(tabIn(`<p>a${TAB}12.5${TAB}9</p>`), tenPerChar)).toEqual({ width: 40, beforeDecimal: 20 });
  });
  it("sees text across inline formatting, but only inside its own paragraph", () => {
    expect(measureAfterTab(tabIn(`<ul><li>3.<p>${TAB}<strong>1</strong>.5</p></li></ul>`), tenPerChar)).toEqual({ width: 30, beforeDecimal: 10 });
  });
  it("is empty when nothing follows the tab", () => {
    expect(measureAfterTab(tabIn(`<p>a${TAB}</p>`), tenPerChar)).toEqual({ width: 0, beforeDecimal: null });
  });
});
