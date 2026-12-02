import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BookmarksPanel } from "../../src/ui/BookmarksPanel";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const marks = [{ id: "m1", page: 3, title: "Ch 1" }, { id: "m2", page: 9, title: "Ch 2" }];
function mount(startEditing: string | null, onEditStarted = vi.fn()) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(BookmarksPanel, {
    marks, currentPage: 3, labelOf: String, chapterOf: () => "", onGoto: vi.fn(), onRemove: vi.fn(), onRename: vi.fn(),
    startEditing, onEditStarted,
  })));
  return { el, onEditStarted, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("naming a bookmark as it is added", () => {
  it("opens the named row in rename mode, focused, and says it did", () => {
    const { el, onEditStarted, unmount } = mount("m2");
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Bookmark name"]');
    expect(input).not.toBeNull();
    expect(input!.value).toBe("Ch 2");
    expect(document.activeElement).toBe(input);
    expect(onEditStarted).toHaveBeenCalledTimes(1);
    unmount();
  });
  it("shows no rename box when nothing is pending", () => {
    const { el, unmount } = mount(null);
    expect(el.querySelector('input[aria-label="Bookmark name"]')).toBeNull();
    unmount();
  });
});
