import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabKindMenu, type TabKindMenuProps } from "../../src/ui/TabKindMenu";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const fns = () => ({ onKind: vi.fn(), onRemoveScope: vi.fn(), onRemoveLine: vi.fn(), onPosition: vi.fn(), onMatchAbove: vi.fn(), onPreview: vi.fn(), onClose: vi.fn() });
const column = { stop: 96, mode: "column" as const, a: 0, b: 4 };
const selection = { stop: 96, mode: "selection" as const, a: 1, b: 2 };
const show = (o: Partial<TabKindMenuProps> = {}) => {
  const f = fns();
  act(() => root.render(createElement(TabKindMenu, { stop: 96, kind: "left", left: 10, top: 10, scope: column, hasSelection: false, caretLine: 2, canMatchAbove: true, max: 624, ...f, ...o })));
  return f;
};
const menu = () => document.body.querySelector<HTMLElement>('[role="menu"]')!;
const texts = () => Array.from(menu().querySelectorAll("button"), (b) => b.textContent);
const input = () => menu().querySelector<HTMLInputElement>("input")!;
const typeIn = (v: string) => act(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  set.call(input(), v);
  input().dispatchEvent(new Event("input", { bubbles: true }));
});
const enter = () => act(() => { input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });

describe("TabKindMenu", () => {
  it("header shows the scope and the remove item names it (column)", () => {
    show();
    expect(menu().textContent).toContain("Column · 5 lines");
    expect(texts()).toContain("Remove stop from column (5 lines)");
  });
  it("names a selection's lines", () => {
    show({ scope: selection, hasSelection: true });
    expect(menu().textContent).toContain("Selection · lines 2–3");
    expect(texts()).toContain("Remove stop from selection (lines 2–3)");
  });
  it("offers 'this line only' with no selection, hides it with one", () => {
    show();
    expect(texts()).toContain("Remove from this line only (line 3)");
    show({ scope: selection, hasSelection: true });
    expect(texts().some((t) => t?.startsWith("Remove from this line only"))).toBe(false);
  });
  it("accepts a whole number in range from the position field", () => {
    const f = show();
    typeIn("184"); enter();
    expect(f.onPosition).toHaveBeenCalledWith(184);
  });
  it.each(["abc", "1.5", "0", "9999", ""])("refuses %j with an inline message", (v) => {
    const f = show();
    typeIn(v); enter();
    expect(f.onPosition).not.toHaveBeenCalled();
    expect(menu().querySelector('[role="alert"]')?.textContent).toContain("1 to 624");
  });
  it("hovering a remove item previews it", () => {
    const f = show();
    const item = Array.from(menu().querySelectorAll("button")).find((b) => b.textContent?.startsWith("Remove stop from column"))!;
    act(() => { item.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })); });
    expect(f.onPreview).toHaveBeenCalledWith(true, "scope");
    act(() => { item.dispatchEvent(new MouseEvent("pointerout", { bubbles: true })); });
    expect(f.onPreview).toHaveBeenLastCalledWith(false, "scope");
  });
  it("disables match-above when there is nothing to copy", () => {
    show({ canMatchAbove: false });
    const b = Array.from(menu().querySelectorAll("button")).find((x) => x.textContent === "Match stops of line above")!;
    expect(b.disabled).toBe(true);
  });
  it("Escape closes", () => {
    const f = show();
    act(() => { menu().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(f.onClose).toHaveBeenCalled();
  });
  it("a re-render with a new onClose does not pull focus off the position field", () => {
    show();
    const field = input();
    act(() => field.focus());
    show();
    expect(document.activeElement).toBe(field);
  });
});
