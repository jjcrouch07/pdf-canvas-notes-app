import { Editor, type JSONContent } from "@tiptap/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tabBlocks } from "../../src/editor/tabRuns";
import { TabRails } from "../../src/ui/TabRails";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
});

let host: HTMLDivElement;
let root: Root;
let editor: Editor | null = null;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); editor?.destroy(); editor = null; });

const para = (t: string, attrs: Record<string, unknown>): JSONContent => ({ type: "paragraph", attrs, content: [{ type: "text", text: t }] });
const make = (content: JSONContent[]): Editor => (editor = new Editor({ element: document.body.appendChild(document.createElement("div")), extensions: noteExtensions(), content: { type: "doc", content } }));
const frame = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
const show = async (e: Editor, extra: Record<string, unknown> = {}) => { act(() => root.render(createElement(TabRails, { editor: e, zoom: 1, ghost: null, contentPx: 624, preview: null, max: 624, ...extra } as never))); await frame(); };
const ptr = (target: EventTarget, type: string, x = 0, o: Record<string, unknown> = {}) => act(() => { target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, ...o }))); });
const click = (i = 0) => { const g = host.querySelectorAll(".tab-rail .grab")[i]; ptr(g, "pointerdown", 100, { metaKey: true }); ptr(window, "pointerup", 100); };
const key = (k: string, o: Record<string, unknown> = {}) => { const ev = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }); act(() => { window.dispatchEvent(ev); }); return ev; };
const stopsOf = (e: Editor) => tabBlocks(e.state.doc).map((b) => b.stops);
const four = () => make([para("1", { tabStops: [96] }), para("2", { tabStops: [96] }), para("3", { tabStops: [96] }), para("4", {})]);

describe("TabRails", () => {
  it("shows the kind letter on both handles of the selected non-left rail", async () => {
    await show(make([para("one", { tabStops: [96], tabKinds: { "96": "center" } }), para("two", { tabStops: [96], tabKinds: { "96": "center" } })]));
    click(); await frame();
    expect(Array.from(host.querySelectorAll(".tab-rail .h"), (n) => n.textContent)).toEqual(["C", "C"]);
  });

  it("shows no letter on a left rail", async () => {
    await show(make([para("one", { tabStops: [96] })]));
    click(); await frame();
    expect(Array.from(host.querySelectorAll(".tab-rail .h"), (n) => n.textContent)).toEqual(["", ""]);
  });

  it("Option-press on a rail removes the stop from its lines instead of dragging", async () => {
    const e = make([para("one", { tabStops: [96] }), para("two", { tabStops: [96] }), para("three", { tabStops: [120] })]);
    await show(e);
    act(() => { host.querySelector(".tab-rail .grab")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, altKey: true })); });
    expect(tabBlocks(e.state.doc).map((b) => b.stops)).toEqual([[], [], [120]]);
  });

  it("a click on a rail picks its column without selecting any text", async () => {
    const e = four(); await show(e);
    e.commands.setTextSelection(1);
    click();
    expect(e.state.selection.empty).toBe(true);
    key("Delete");
    expect(stopsOf(e)).toEqual([[], [], [], []]);
  });
  it("moving the caret after a click un-picks the stop", async () => {
    const e = four(); await show(e);
    click();
    act(() => { e.commands.setTextSelection(3); });
    expect(key("Delete").defaultPrevented).toBe(false);
    expect(stopsOf(e)[0]).toEqual([96]);
  });
  it("Delete after a click removes the stop from exactly those lines and is swallowed", async () => {
    const e = four(); await show(e);
    click();
    const ev = key("Delete");
    expect(stopsOf(e)).toEqual([[], [], [], []]);
    expect(ev.defaultPrevented).toBe(true);
  });
  it("arrows nudge the selected stop 1px, Shift 10px, and respect the edges", async () => {
    const e = four(); await show(e);
    click();
    key("ArrowRight"); expect(stopsOf(e)[0]).toEqual([97]);
    key("ArrowRight", { shiftKey: true }); expect(stopsOf(e)[2]).toEqual([107]);
    key("ArrowLeft"); expect(stopsOf(e)[0]).toEqual([106]);
    expect(stopsOf(e)[3]).toEqual([]);
  });
  it("does not nudge below 1px or above max", async () => {
    const e = make([para("1", { tabStops: [1] })]); await show(e, { max: 5 });
    click(); key("ArrowLeft"); expect(stopsOf(e)[0]).toEqual([1]);
    for (let i = 0; i < 6; i++) key("ArrowRight");
    expect(stopsOf(e)[0]).toEqual([5]);
  });
  it("another key clears the selection and is not swallowed; Delete is then left alone", async () => {
    const e = four(); await show(e);
    click();
    expect(key("a").defaultPrevented).toBe(false);
    const ev = key("Delete");
    expect(ev.defaultPrevented).toBe(false);
    expect(stopsOf(e)[0]).toEqual([96]);
  });
  it("a bare Shift press keeps the selection (it is the start of Shift+Arrow)", async () => {
    const e = four(); await show(e);
    click(); key("Shift");
    key("ArrowRight", { shiftKey: true });
    expect(stopsOf(e)[0]).toEqual([106]);
  });
  it("Delete is not intercepted when no stop is selected", async () => {
    const e = four(); await show(e);
    expect(key("Delete").defaultPrevented).toBe(false);
  });
  it("double-click on a rail opens its kind menu", async () => {
    const e = four(); await show(e);
    ptr(host.querySelector(".tab-rail .grab")!, "dblclick", 0, { metaKey: true });
    expect(document.body.querySelector('[role="menu"]')).not.toBeNull();
    act(() => { document.body.querySelector('[role="menu"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  });
  it("shows red preview pieces for the preview prop, none for null", async () => {
    const e = four(); await show(e, { preview: { stop: 96, a: 0, b: 1 } });
    expect(host.querySelectorAll(".tab-rail.preview").length).toBe(1);
    await show(e, { preview: null });
    expect(host.querySelectorAll(".tab-rail.preview").length).toBe(0);
  });
  it("a sideways drag moves the stop and does not select", async () => {
    const e = four(); await show(e);
    const g = host.querySelector(".tab-rail .grab")!;
    ptr(g, "pointerdown", 96, { metaKey: true }); ptr(window, "pointermove", 132); ptr(window, "pointerup", 132);
    expect(stopsOf(e)[0]).toEqual([132]);
    expect(e.state.selection.empty).toBe(true);
  });
  it("Delete does nothing to a picked stop while focus is on a menu button", async () => {
    const e = four(); await show(e);
    click();
    const btn = document.createElement("button"); const menu = document.createElement("div"); menu.className = "mk-menu"; menu.appendChild(btn); document.body.appendChild(menu);
    const ev = new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true });
    act(() => { btn.dispatchEvent(ev); });
    menu.remove();
    expect(stopsOf(e)[0]).toEqual([96]);
  });
  it("after a handle drag the picked stop covers the resized lines", async () => {
    const e = four();
    const proto = HTMLElement.prototype, orig = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function (this: HTMLElement) {
      const i = this.tagName === "P" ? Array.from(this.parentElement!.children).indexOf(this) : -1;
      return i < 0 ? orig.call(this) : ({ top: i * 20, bottom: i * 20 + 20, left: 0, right: 100, width: 100, height: 20, x: 0, y: i * 20, toJSON() {} } as DOMRect);
    };
    try {
      await show(e);
      click(); await frame();
      const h = host.querySelector(".tab-rail .h.b")!;
      ptr(h, "pointerdown", 0, { clientY: 50 }); ptr(window, "pointermove", 0, { clientY: 70 }); ptr(window, "pointerup", 0, { clientY: 70 });
      await frame();
      expect(stopsOf(e)).toEqual([[96], [96], [96], [96]]);
      key("Delete");
      expect(stopsOf(e)).toEqual([[], [], [], []]);
    } finally { proto.getBoundingClientRect = orig; }
  });
  it("a plain press, drag or double-click on a rail does nothing: a modifier is needed", async () => {
    const e = four(); await show(e);
    const g = host.querySelector(".tab-rail .grab")!;
    ptr(g, "pointerdown", 100); ptr(window, "pointermove", 160); ptr(window, "pointerup", 160); ptr(g, "dblclick");
    expect(e.state.selection.empty).toBe(true);
    expect(stopsOf(e)[0]).toEqual([96]);
    expect(document.body.querySelector('[role="menu"]')).toBeNull();
  });
  it("the rails are armed only while Command or Option is held", async () => {
    await show(four());
    const armed = () => host.querySelector(".tab-rails")!.classList.contains("armed");
    expect(armed()).toBe(false);
    key("Meta", { metaKey: true }); expect(armed()).toBe(true);
    act(() => { window.dispatchEvent(new KeyboardEvent("keyup", { key: "Meta" })); }); expect(armed()).toBe(false);
    key("Alt", { altKey: true }); expect(armed()).toBe(true);
    act(() => { window.dispatchEvent(new Event("blur")); }); expect(armed()).toBe(false);
  });
});
