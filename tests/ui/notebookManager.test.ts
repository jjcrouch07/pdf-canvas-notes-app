import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NotebookManager } from "../../src/ui/NotebookManager";
import type { RecentNotebook } from "../../src/core/recent";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const recent: RecentNotebook[] = [
  { folder: "/x/Sample Notebook", name: "Sample Notebook", books: 2, notes: 5, openedAt: 1000 },
  { folder: "/x/Other Sample", name: "Other Sample", customName: "Shown Name", books: 0, notes: 1, openedAt: 500 },
];

function mount(busy = false) {
  const fns = { onOpen: vi.fn(), onRename: vi.fn(), onRemove: vi.fn(), onNew: vi.fn(), onOpenFolder: vi.fn(), onClose: vi.fn() };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(NotebookManager, { recent, currentFolder: "/x/Sample Notebook", busy, ...fns })));
  const btn = (name: string, i = 0) => [...el.querySelectorAll("button")].filter((b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name)[i] as HTMLButtonElement | undefined;
  const click = (b: HTMLElement | undefined) => act(() => { b!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  return { el, fns, btn, click, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

const setValue = (input: HTMLInputElement, v: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const key = (el: Element, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });

describe("NotebookManager", () => {
  it("lists every notebook with names, folders and counts; Remove hidden for the open one", () => {
    const { el, btn, unmount } = mount();
    expect(el.textContent).toContain("Sample Notebook");
    expect(el.textContent).toContain("Shown Name");
    expect(el.textContent).toContain("/x/Other Sample");
    expect(el.textContent).toContain("2 textbooks");
    expect(el.textContent).toContain("1 note");
    expect(el.querySelectorAll('button[aria-label^="Remove "]')).toHaveLength(1);
    expect(btn("Remove Shown Name")).toBeTruthy();
    expect(el.textContent).toContain("Remove only forgets it here");
    unmount();
  });
  it("Rename shows a labelled field; Enter commits, Escape cancels", () => {
    const { el, fns, btn, click, unmount } = mount();
    click(btn("Rename Shown Name"));
    let input = el.querySelector('input[aria-label="Notebook name"]') as HTMLInputElement;
    expect(input.value).toBe("Shown Name");
    setValue(input, "New Title");
    key(input, "Enter");
    expect(fns.onRename).toHaveBeenCalledWith("/x/Other Sample", "New Title");
    click(btn("Rename Shown Name"));
    input = el.querySelector('input[aria-label="Notebook name"]') as HTMLInputElement;
    setValue(input, "Nope");
    key(input, "Escape");
    expect(fns.onRename).toHaveBeenCalledTimes(1);
    expect(el.querySelector('input[aria-label="Notebook name"]')).toBeNull();
    expect(fns.onClose).not.toHaveBeenCalled();
    unmount();
  });
  it("Save button commits a rename", () => {
    const { el, fns, btn, click, unmount } = mount();
    click(btn("Rename Sample Notebook"));
    setValue(el.querySelector("input")!, "Saved");
    click(btn("Save"));
    expect(fns.onRename).toHaveBeenCalledWith("/x/Sample Notebook", "Saved");
    unmount();
  });
  it("Remove needs a second click to confirm", () => {
    const { fns, btn, click, unmount } = mount();
    click(btn("Remove Shown Name"));
    expect(fns.onRemove).not.toHaveBeenCalled();
    click(btn("Confirm remove Shown Name"));
    expect(fns.onRemove).toHaveBeenCalledWith("/x/Other Sample");
    unmount();
  });
  it("Open calls onOpen; Open and New are disabled while busy", () => {
    const a = mount();
    a.click(a.btn("Open Shown Name"));
    expect(a.fns.onOpen).toHaveBeenCalledWith("/x/Other Sample");
    a.unmount();
    const b = mount(true);
    expect(b.btn("Open Shown Name")!.disabled).toBe(true);
    expect(b.btn("New notebook")!.disabled).toBe(true);
    b.unmount();
  });
});
