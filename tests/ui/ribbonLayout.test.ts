import { describe, expect, it } from "vitest";
import ribbonCss from "../../src/ui/ribbon/ribbon.css?raw";
import ribbonTsx from "../../src/ui/ribbon/NotesRibbon.tsx?raw";
import { popPosition } from "../../src/ui/ribbon/ColorMenu";

describe("ribbon layout", () => {
  it("does not use the notebook tree's global .row class, whose padding and justify-content stretch the ribbon", () => {
    expect(ribbonTsx).not.toMatch(/className="row"/);
    expect(ribbonCss).not.toMatch(/\.grp \.row\b/);
  });
  it("opens the color menu just under its button", () => expect(popPosition({ left: 100, bottom: 60 }, 200, 1000)).toEqual({ top: 64, left: 100 }));
  it("keeps the color menu inside the window near the right edge and the left edge", () => {
    expect(popPosition({ left: 950, bottom: 60 }, 200, 1000).left).toBe(792);
    expect(popPosition({ left: -20, bottom: 60 }, 200, 1000).left).toBe(8);
  });
});

describe("Show spaces button", () => {
  it("sits in the View tab and toggles the editor's marks", () => {
    expect(ribbonTsx).toContain("Show spaces");
    expect(ribbonTsx).toContain("toggleShowSpaces");
    expect(ribbonTsx).toContain("aria-pressed={!!state?.showSpaces}");
  });
});
