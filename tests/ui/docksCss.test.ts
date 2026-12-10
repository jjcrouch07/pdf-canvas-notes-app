// @ts-expect-error type error without @types/node package (same as vite.config.ts)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const docks = strip(readFileSync("src/ui/docks/docks.css", "utf8"));
const styles = strip(readFileSync("src/styles.css", "utf8"));

/** Each rule as [selector, body], skipping at-rule headers but descending into @media blocks. */
function rules(css: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [, sel, body] of css.matchAll(/([^{}@;]+)\{([^{}]*)\}/g)) out.push([sel.trim(), body]);
  return out;
}
function startClasses(css: string): Set<string> {
  const out = new Set<string>();
  for (const [sel] of rules(css)) {
    for (const part of sel.split(",")) {
      const m = part.trim().match(/^\.([A-Za-z][\w-]*)/);
      if (m) out.add(m[1]);
    }
  }
  return out;
}

describe("docks stylesheet", () => {
  it("never truncates with an ellipsis", () => expect(docks).not.toContain("text-overflow"));
  it("clamps lines only for highlight-card and compare quotes", () => {
    const clamped = rules(docks).filter(([, body]) => body.includes("line-clamp"));
    expect(clamped.length).toBeGreaterThan(0);
    for (const [sel] of clamped) {
      for (const part of sel.split(",")) expect(part.trim()).toMatch(/^\.(dk-hl-q--clamp|dk-cmp-q)\b/);
    }
  });
  it("starts every selector with a dk- class", () => {
    for (const c of startClasses(docks)) expect(c.startsWith("dk-")).toBe(true);
  });
  it("defines no class that styles.css also defines", () => {
    const global = startClasses(styles);
    for (const c of startClasses(docks)) expect(global.has(c)).toBe(false);
  });
  it("keeps .dk-chip for the 10px highlight swatch only; tag chips use their own class", () => {
    const swatch = rules(docks).filter(([sel]) => sel === ".dk-chip");
    expect(swatch).toHaveLength(1);
    expect(swatch[0][1]).toContain("var(--dk-c)");
  });
});

describe("note tag styles", () => {
  const body = (sel: string) => rules(docks).filter(([s]) => s.split(",").some((x) => x.trim() === sel)).map(([, b]) => b).join(";");
  it("long tag names wrap instead of widening the sidebar", () => {
    for (const sel of [".dk-tagchip", ".dk-tagname", ".dk-tagpanel"]) expect(body(sel), sel).toContain("overflow-wrap: anywhere");
  });
  it("the + tag button lives in the row actions, which stay hidden until hover, focus or selection", () => {
    expect(body(".dk-row-acts")).toContain("opacity: 0");
    expect(body(".dk-addtag")).toContain("white-space: nowrap");
  });
  it("the hidden + tag button takes no width, so titles keep their room until hover, focus, selection or an open panel", () => {
    expect(body(".dk-addtag")).toContain("display: none");
    const shown = rules(docks).filter(([s, b]) => s.includes(".dk-addtag") && b.includes("display: inline-block")).map(([s]) => s).join(",");
    for (const part of [".dk-row:hover .dk-addtag", ".dk-row:focus-within .dk-addtag", ".dk-row--on .dk-addtag", '.dk-addtag[aria-expanded="true"]']) expect(shown, part).toContain(part);
  });
  it("the row text column can shrink below its content", () => expect(body(".dk-row-main")).toContain("min-width: 0"));
});

