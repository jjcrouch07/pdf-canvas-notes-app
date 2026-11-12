import type { Animator, AnimKey } from "../../layout/animator";
import { HL_MAX, RAIL, TREE_MAX } from "../../layout/constants";

export type Side = "tree" | "hl";

export interface SideDef {
  /** Animator key for the slot width (40 = strip, up to the open width). */
  slot: AnimKey;
  /** Animator key for the floating reveal, 0 to 1. */
  peek: AnimKey;
  /** +1 for the bar on the left, -1 for the bar on the right. */
  dir: 1 | -1;
  max: number;
  noun: string;
  over: string;
}

export const SIDES: Record<Side, SideDef> = {
  tree: { slot: "tree", peek: "treePeek", dir: 1, max: TREE_MAX, noun: "bar", over: "PDF" },
  hl: { slot: "hl", peek: "hlPeek", dir: -1, max: HL_MAX, noun: "highlights", over: "notes" },
};

export interface SideEls { slot: HTMLElement; railin: HTMLElement; panel: HTMLElement }

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Writes one side bar's current animation state to the DOM. `revealed` is how far the bar sticks out:
 * the slot width when docked, or the strip plus the floating reveal when collapsed; the strip and the
 * full bar crossfade over the first 50 px of it.
 */
export function paintSide(def: SideDef, els: SideEls, a: Animator, open: number): void {
  // a spring seeded with a fast flick can undershoot; the strip is never narrower than itself
  const w = Math.max(RAIL, a.get(def.slot));
  const peek = a.get(def.peek);
  const revealed = Math.max(w, RAIL + peek * (open - RAIL));
  const vis = clamp01((revealed - RAIL) / 50);
  els.slot.style.width = `${w}px`;
  els.railin.style.opacity = String(1 - clamp01((w - RAIL) / 50));
  els.panel.style.width = `${open}px`;
  els.panel.style.transform = `translate3d(${def.dir * (revealed - open)}px,0,0)`;
  els.panel.style.opacity = String(vis);
  els.panel.style.visibility = vis < 0.02 ? "hidden" : "visible";
  els.panel.inert = vis < 0.02;
  const collapsed = a.target(def.slot) <= RAIL + 1;
  // a bar that is closing must not catch clicks meant for the strip behind it
  els.panel.style.pointerEvents = collapsed && a.target(def.peek) < 0.5 ? "none" : "";
  els.panel.classList.toggle("lift", peek > 0.02 && w < open - 1);
}
