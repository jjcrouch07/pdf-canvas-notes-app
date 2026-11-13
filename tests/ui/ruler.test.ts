import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Ruler } from "../../src/ui/ribbon/Ruler";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("Ruler", () => {
  it("does not take focus from the editor when pressed (mouse-down is prevented on the track and its markers)", () => {
    act(() => root.render(createElement(Ruler, { zoom: 1, viewPx: 900, indent: 0, tabStops: [96], disabled: false, onIndent: () => {}, onAddTab: () => {}, onRemoveTab: () => {} })));
    for (const sel of [".r", ".mk", ".ind.top"]) {
      const ev = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      host.querySelector(sel)!.dispatchEvent(ev);
      expect(ev.defaultPrevented, sel).toBe(true);
    }
  });
});
