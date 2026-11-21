import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RowMenu, type MenuEntry } from "../../src/ui/docks/RowMenu";
import { placeMenu } from "../../src/ui/docks/placeMenu";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function mount() {
  const fns = { a: vi.fn(), b: vi.fn(), c: vi.fn(), onClose: vi.fn() };
  const items: MenuEntry[] = [
    { label: "Rename", onSelect: fns.a },
    "separator",
    { label: "Move", onSelect: fns.b, disabled: true },
    { label: "Delete", onSelect: fns.c, danger: true },
  ];
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const anchor = { left: 100, right: 126, top: 10, bottom: 36 };
  act(() => root.render(h(RowMenu, { anchor, items, label: "Row actions", onClose: fns.onClose })));
  const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));
  const key = (k: string) => act(() => { (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
  return { fns, buttons, key, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("RowMenu", () => {
  it("renders a labelled menu and focuses the first enabled item", () => {
    const { buttons, unmount } = mount();
    const menu = document.querySelector('[role="menu"]')!;
    expect(menu.getAttribute("aria-label")).toBe("Row actions");
    expect(document.activeElement).toBe(buttons()[0]);
    unmount();
  });

  it("arrow keys move focus and skip disabled items", () => {
    const { buttons, key, unmount } = mount();
    key("ArrowDown");
    expect(document.activeElement).toBe(buttons()[2]); // Delete, Move skipped
    key("ArrowDown");
    expect(document.activeElement).toBe(buttons()[0]); // wraps
    key("ArrowUp");
    expect(document.activeElement).toBe(buttons()[2]);
    key("Home");
    expect(document.activeElement).toBe(buttons()[0]);
    key("End");
    expect(document.activeElement).toBe(buttons()[2]);
    unmount();
  });

  it("Enter selects then closes", () => {
    const { fns, key, unmount } = mount();
    key("Enter");
    expect(fns.a).toHaveBeenCalledTimes(1);
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("a disabled item is not selectable", () => {
    const { fns, buttons, unmount } = mount();
    expect(buttons()[1].disabled).toBe(true);
    act(() => { buttons()[1].click(); });
    expect(fns.b).not.toHaveBeenCalled();
    expect(fns.onClose).not.toHaveBeenCalled();
    unmount();
  });

  it("renders in the body, outside its React container", () => {
    const { unmount } = mount();
    expect(document.querySelector(".dk-menu")!.parentElement).toBe(document.body);
    unmount();
  });

  it("Escape does not reach document keydown listeners", () => {
    const { key, unmount } = mount();
    const spy = vi.fn();
    document.addEventListener("keydown", spy);
    key("Escape");
    document.removeEventListener("keydown", spy);
    expect(spy).not.toHaveBeenCalled();
    unmount();
  });

  it("Escape closes", () => {
    const { fns, key, unmount } = mount();
    key("Escape");
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("pointerdown outside closes, inside does not", () => {
    const { fns, unmount } = mount();
    act(() => { document.querySelector('[role="menu"]')!.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(fns.onClose).not.toHaveBeenCalled();
    act(() => { document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("places the menu from its untransformed offset size", () => {
    const w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const hh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 190 });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 120 });
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const anchor = { left: 100, right: 126, top: 10, bottom: 36 };
    act(() => root.render(h(RowMenu, { anchor, items: [{ label: "A", onSelect: () => {} }], label: "m", onClose: () => {} })));
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    const want = placeMenu(anchor, { width: 190, height: 120 }, { width: window.innerWidth, height: window.innerHeight });
    expect(menu.style.left).toBe(`${want.left}px`);
    expect(menu.style.top).toBe(`${want.top}px`);
    act(() => root.unmount());
    el.remove();
    if (w) Object.defineProperty(HTMLElement.prototype, "offsetWidth", w); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
    if (hh) Object.defineProperty(HTMLElement.prototype, "offsetHeight", hh); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight;
  });
});
