import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { InlineRename } from "../../src/ui/docks/InlineRename";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function mount(value = "Water") {
  const onCommit = vi.fn();
  const onCancel = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(InlineRename, { value, label: "Rename note", onCommit, onCancel })));
  const input = el.querySelector("input")!;
  const type = (text: string) => act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const key = (k: string) => act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
  const blur = () => act(() => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
  return { input, type, key, blur, onCommit, onCancel, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("InlineRename", () => {
  it("focuses with the text selected and labels the input", () => {
    const { input, unmount } = mount();
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(5);
    expect(input.getAttribute("aria-label")).toBe("Rename note");
    unmount();
  });
  it("Enter during IME composition does not commit", () => {
    const { input, type, onCommit, unmount } = mount();
    type("Next");
    const spy = vi.fn();
    document.addEventListener("keydown", spy);
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })); });
    document.removeEventListener("keydown", spy);
    expect(onCommit).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
    unmount();
  });
  it("Enter commits the new name", () => {
    const { type, key, onCommit, unmount } = mount();
    type("Next");
    key("Enter");
    expect(onCommit).toHaveBeenCalledWith("Next");
    unmount();
  });
  it("Enter on blank cancels and never commits", () => {
    const { type, key, onCommit, onCancel, unmount } = mount();
    type("   ");
    key("Enter");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    unmount();
  });
  it("Escape cancels", () => {
    const { type, key, blur, onCommit, onCancel, unmount } = mount();
    type("Other");
    key("Escape");
    blur();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    unmount();
  });
  it("Enter followed by blur commits once", () => {
    const { type, key, blur, onCommit, unmount } = mount();
    type("Next");
    key("Enter");
    blur();
    expect(onCommit).toHaveBeenCalledTimes(1);
    unmount();
  });
  it("blur commits", () => {
    const { type, blur, onCommit, unmount } = mount();
    type("Next");
    blur();
    expect(onCommit).toHaveBeenCalledWith("Next");
    unmount();
  });
  it("Escape and Enter do not reach document or window listeners", () => {
    const { type, key, onCommit, onCancel, unmount } = mount();
    const spy = vi.fn();
    document.addEventListener("keydown", spy);
    window.addEventListener("keydown", spy);
    key("Escape");
    expect(onCancel).toHaveBeenCalledTimes(1);
    type("Next");
    key("Enter");
    expect(onCommit).not.toHaveBeenCalled(); // already settled by Escape
    expect(spy).not.toHaveBeenCalled();
    document.removeEventListener("keydown", spy);
    window.removeEventListener("keydown", spy);
    unmount();
  });
  it("Enter commit does not reach document or window listeners", () => {
    const { type, key, onCommit, unmount } = mount();
    const spy = vi.fn();
    document.addEventListener("keydown", spy);
    window.addEventListener("keydown", spy);
    type("Next");
    key("Enter");
    expect(onCommit).toHaveBeenCalledWith("Next");
    expect(spy).not.toHaveBeenCalled();
    document.removeEventListener("keydown", spy);
    window.removeEventListener("keydown", spy);
    unmount();
  });
});
