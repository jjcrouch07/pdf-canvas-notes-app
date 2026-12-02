// @ts-expect-error type error without @types/node package (same as vite.config.ts)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const panes = strip(readFileSync("src/ui/panes/panes.css", "utf8"));
const styles = strip(readFileSync("src/styles.css", "utf8"));

const body = (css: string, selector: string): string => {
  for (const [, sel, b] of css.matchAll(/([^{}@;]+)\{([^{}]*)\}/g)) if (sel.trim() === selector) return b;
  return "";
};

/**
 * A card or the window shell that merely hides its overflow can still be scrolled by focus() or scrollIntoView on a
 * child that sits off to the side (a collapsed dock slides out with a transform), which shifts the whole screen left
 * and leaves dead space on the right. `overflow: clip` cannot be scrolled at all.
 */
describe("the window never scrolls sideways", () => {
  it.each([
    [".panes", panes],
    [".pane-card", panes],
    ["body", styles],
  ])("%s clips its overflow instead of just hiding it", (selector, css) => {
    expect(body(css, selector)).toMatch(/overflow:\s*clip/);
  });
});
