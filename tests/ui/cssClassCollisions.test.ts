// @ts-expect-error type error without @types/node package (same as vite.config.ts)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// vitest turns CSS imports (even ?raw) into empty strings, so read the files; tests run from the repo root.
const css = (p: string): string => readFileSync(`src/${p}`, "utf8");
const workspaceCss = css("ui/workspace/workspace.css");
const stylesCss = css("styles.css");
const ribbonCss = css("ui/ribbon/ribbon.css");
const pdfHeaderCss = css("ui/pdfHeader.css");
const panesCss = css("ui/panes/panes.css");

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The class that starts each selector in a stylesheet (".split-row > .rz" gives "split-row"), i.e. the one the rule defines. */
function definedClasses(css: string): Set<string> {
  const out = new Set<string>();
  for (const [, sel] of css.matchAll(/(?:^|})\s*([^{}@]+)\{/g)) {
    for (const part of sel.split(",")) {
      const m = part.trim().match(/^\.([A-Za-z][\w-]*)/);
      if (m) out.add(m[1]);
    }
  }
  return out;
}

describe("workspace stylesheet", () => {
  // A class like "row" or "col" defined here and in the app's global styles style each other's elements
  // (the workspace's split once inherited the tree row's centering and lost its panes' heights).
  it("does not define a class that another stylesheet also defines", () => {
    const mine = definedClasses(strip(workspaceCss));
    expect(mine.size).toBeGreaterThan(5); // the file was really read
    const others = new Set([stylesCss, ribbonCss, pdfHeaderCss, panesCss].flatMap((css) => [...definedClasses(strip(css))]));
    expect([...mine].filter((c) => others.has(c))).toEqual([]);
  });

  it("names its split directions so they cannot match the global .row and .col", () => {
    const text = strip(workspaceCss);
    expect(text).toContain(".split-row");
    expect(text).toContain(".split-col");
    expect(text).not.toMatch(/\.split\.(row|col)/);
  });
});
