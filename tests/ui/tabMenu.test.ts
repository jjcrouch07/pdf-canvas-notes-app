import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { TabMenu } from "../../src/ui/workspace/TabMenu";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function mount(canSplit: boolean, withRename = false) {
  const fns = { onSplitRight: vi.fn(), onSplitBelow: vi.fn(), onMoveToOther: vi.fn(), onClose: vi.fn(), onRename: vi.fn() };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(TabMenu, { x: 10, y: 20, canSplit, ...fns, ...(withRename ? {} : { onRename: undefined }) })));
  return { el, fns, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("TabMenu", () => {
  it("shows three menuitem buttons", () => {
    const { el, unmount } = mount(true);
    const items = el.querySelectorAll('button[role="menuitem"]');
    expect(items.length).toBe(3);
    expect(el.querySelector('[role="menu"]')).not.toBeNull();
    unmount();
  });

  it("Escape closes", () => {
    const { fns, unmount } = mount(true);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("outside click closes, inside click does not", () => {
    const { el, fns, unmount } = mount(true);
    act(() => { el.querySelector('[role="menu"]')!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(fns.onClose).not.toHaveBeenCalled();
    act(() => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("disables both Split items when canSplit is false, keeps Move enabled", () => {
    const { el, unmount } = mount(false);
    const items = Array.from(el.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));
    expect(items.map((b) => b.disabled)).toEqual([true, true, false]);
    unmount();
  });

  it("arrow keys move focus and an item runs its action then closes", () => {
    const { el, fns, unmount } = mount(true);
    const items = Array.from(el.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));
    expect(document.activeElement).toBe(items[0]);
    act(() => { items[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(document.activeElement).toBe(items[1]);
    act(() => { items[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    act(() => { items[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(document.activeElement).toBe(items[2]);
    act(() => { items[2].click(); });
    expect(fns.onMoveToOther).toHaveBeenCalledTimes(1);
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("shows a Rename item when it can rename; choosing it runs the action once and closes", () => {
    const { el, fns, unmount } = mount(true, true);
    const items = Array.from(el.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));
    expect(items.map((b) => b.textContent)).toEqual(["Split right", "Split below", "Move to other pane", "Rename"]);
    act(() => { items[3].click(); });
    expect(fns.onRename).toHaveBeenCalledTimes(1);
    expect(fns.onClose).toHaveBeenCalledTimes(1);
    unmount();
  });
});
