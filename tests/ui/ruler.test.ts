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

  it("shows the split kind as S on its marker", () => {
    act(() => root.render(createElement(Ruler, { ...base, tabStops: [96], tabKinds: { "96": "split" }, onAddTab: () => {}, onRemoveTab: () => {} })));
    expect(Array.from(host.querySelectorAll(".mk .mk-l"), (n) => n.textContent)).toEqual(["S"]);
  });

  const menu = () => document.body.querySelector<HTMLElement>('[role="menu"]');
  const items = () => Array.from(menu()?.querySelectorAll<HTMLElement>("button") ?? []);
  const clickMarker = (x = 100) => { fire(host.querySelector(".mk")!, "pointerdown", x, 10); fire(window, "pointerup", x, 10); };
  const renderWith = (extra: Record<string, unknown>) => act(() => root.render(createElement(Ruler, { ...base, tabStops: [96], onAddTab: () => {}, onRemoveTab: () => {}, ...extra } as never)));

  it("a click on a marker opens a menu of kinds with the current one checked", () => {
    renderWith({ tabKinds: { "96": "right" } });
    clickMarker();
    expect(items().map((b) => b.textContent)).toEqual(["Left", "Center", "Right", "Decimal", "Split", "Remove stop"]);
    expect(items().filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.textContent)).toEqual(["Right"]);
  });

  it("a plain click does not change the kind by itself", () => {
    const kinds: string[] = [];
    renderWith({ onKind: (_: number, k: string) => kinds.push(k) });
    clickMarker();
    expect(kinds).toEqual([]);
  });

  it("choosing a kind calls onKind with the stop and closes the menu", () => {
    const kinds: [number, string][] = [];
    renderWith({ onKind: (px: number, k: string) => kinds.push([px, k]) });
    clickMarker();
    act(() => items()[2].click());
    expect(kinds).toEqual([[96, "right"]]);
    expect(menu()).toBeNull();
  });

  it("choosing Split calls onKind with split", () => {
    const kinds: [number, string][] = [];
    renderWith({ onKind: (px: number, k: string) => kinds.push([px, k]) });
    clickMarker();
    act(() => items()[4].click());
    expect(kinds).toEqual([[96, "split"]]);
  });

  it("choosing Remove stop calls onRemoveTab", () => {
    const calls: string[] = [];
    renderWith({ onRemoveTab: (px: number) => calls.push(`remove ${px}`) });
    clickMarker();
    act(() => items()[5].click());
    expect(calls).toEqual(["remove 96"]);
    expect(menu()).toBeNull();
  });

  it("Escape closes the menu and changes nothing", () => {
    const calls: string[] = [];
    renderWith({ onKind: () => calls.push("kind"), onRemoveTab: () => calls.push("remove") });
    clickMarker();
    act(() => { menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(menu()).toBeNull();
    expect(calls).toEqual([]);
  });

  it("arrow keys move focus between the menu items", () => {
    renderWith({});
    clickMarker();
    expect(document.activeElement).toBe(items()[0]);
    act(() => { menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(document.activeElement).toBe(items()[1]);
    act(() => { menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(document.activeElement).toBe(items()[0]);
  });

  it("a click on an off-grid marker opens the menu and does not move the stop to the grid", () => {
    const calls: string[] = [];
    renderWith({ tabStops: [131], onAddTab: () => calls.push("add"), onRemoveTab: () => calls.push("remove") });
    clickMarker();
    expect(menu()).not.toBeNull();
    expect(calls).toEqual([]);
  });

  it("dragging a marker does not open the menu", () => {
    renderWith({});
    fire(host.querySelector(".mk")!, "pointerdown", 0, 10);
    fire(window, "pointerup", 48, 10);
    expect(menu()).toBeNull();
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
