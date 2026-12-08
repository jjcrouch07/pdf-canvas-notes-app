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

  const base = { zoom: 1, viewPx: 900, indent: 0, disabled: false, onIndent: () => {} };
  const fire = (target: EventTarget, type: string, x = 0, y = 0) => act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y })); });

  it("shows each stop's kind as a class and in its label", () => {
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [96, 192], tabKinds: { "96": "decimal" }, onAddTab: () => {}, onRemoveTab: () => {} })));
    const marks = host.querySelectorAll<HTMLElement>(".mk");
    expect(marks[0].classList.contains("k-decimal")).toBe(true);
    expect(marks[0].getAttribute("aria-label")).toContain("decimal");
    expect(marks[1].classList.contains("k-left")).toBe(true);
  });

  it("shows each stop's kind as a letter on its marker", () => {
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [36, 72, 120], tabKinds: { "72": "center", "120": "decimal" }, onAddTab: () => {}, onRemoveTab: () => {} })));
    expect(Array.from(host.querySelectorAll(".mk .mk-l"), (n) => n.textContent)).toEqual(["L", "C", "D"]);
  });

  it("a click on a marker changes its kind to the next one and does not remove or move it", () => {
    const kinds: [number, string][] = [];
    const calls: string[] = [];
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [96], onKind: (px, k) => kinds.push([px, k]), onAddTab: () => calls.push("add"), onRemoveTab: () => calls.push("remove") })));
    const mk = host.querySelector(".mk")!;
    fire(mk, "pointerdown", 100, 10);
    fire(window, "pointerup", 100, 10);
    expect(kinds).toEqual([[96, "center"]]);
    expect(calls).toEqual([]);
  });

  it("a click on a decimal marker goes back to left", () => {
    const kinds: [number, string][] = [];
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [96], tabKinds: { "96": "decimal" }, onKind: (px, k) => kinds.push([px, k]), onAddTab: () => {}, onRemoveTab: () => {} })));
    fire(host.querySelector(".mk")!, "pointerdown", 100, 10);
    fire(window, "pointerup", 100, 10);
    expect(kinds).toEqual([[96, "left"]]);
  });

  it("dragging a marker sideways moves the stop and keeps its kind", () => {
    const calls: string[] = [];
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [96], tabKinds: { "96": "decimal" }, onKind: () => calls.push("kind"), onAddTab: (px, k) => calls.push(`add ${px} ${k}`), onRemoveTab: (px) => calls.push(`remove ${px}`) })));
    fire(host.querySelector(".mk")!, "pointerdown", 0, 10);
    fire(window, "pointerup", 48, 10);
    expect(calls).toEqual(["remove 96", "add 144 decimal"]);
  });

  it("dragging a marker down off the ruler removes it without changing its kind", () => {
    const calls: string[] = [];
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [96], onKind: () => calls.push("kind"), onAddTab: () => calls.push("add"), onRemoveTab: (px) => calls.push(`remove ${px}`) })));
    fire(host.querySelector(".mk")!, "pointerdown", 100, 10);
    fire(window, "pointerup", 100, 40);
    expect(calls).toEqual(["remove 96"]);
  });
});
