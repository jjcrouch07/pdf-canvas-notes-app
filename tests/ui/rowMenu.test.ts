import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RowMenu, type MenuEntry } from "../../src/ui/docks/RowMenu";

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
});
