import { describe, expect, it } from "vitest";
import type { Animator } from "../../src/layout/animator";
import { SIDES, paintSide, type SideEls } from "../../src/ui/panes/sides";

const els = (): SideEls => ({ slot: document.createElement("div"), railin: document.createElement("div"), panel: document.createElement("div") });
const fake = (values: Record<string, number>, targets: Record<string, number> = values) =>
  ({ get: (k: string) => values[k] ?? 0, target: (k: string) => targets[k] ?? 0 }) as unknown as Animator;

describe("paintSide", () => {
  it("never paints the slot narrower than the strip, even if a spring undershoots", () => {
    const e = els();
    paintSide(SIDES.tree, e, fake({ tree: 26.5, treePeek: 0 }, { tree: 40, treePeek: 0 }), 220);
    expect(e.slot.style.width).toBe("40px");
  });

  it("never paints a negative width", () => {
    const e = els();
    paintSide(SIDES.hl, e, fake({ hl: -4.6, hlPeek: 0 }, { hl: 40, hlPeek: 0 }), 290);
    expect(e.slot.style.width).toBe("40px");
  });
});
