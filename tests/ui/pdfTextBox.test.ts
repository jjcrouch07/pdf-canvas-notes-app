import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfTextBox } from "../../src/ui/PdfTextBox";
import type { Highlight } from "../../src/core/types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const mk = (text: string): Highlight => ({ id: "h1", bookId: "b1", page: 1, text, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.1 }], created: 1, color: "teal", box: true });
function mount(box: Highlight, editing = false) {
  const fns = { onStartEdit: vi.fn(), onChange: vi.fn(), onDiscard: vi.fn(), onRect: vi.fn(), onDelete: vi.fn(), onStopEdit: vi.fn(), onDraft: vi.fn() };
  act(() => root.render(createElement(PdfTextBox, { box, fontPx: 12, editing, pageEl: () => null, ...fns })));
  return fns;
}
const typeInto = (ta: HTMLTextAreaElement, text: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, text);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
});
const blur = (ta: HTMLElement) => act(() => { ta.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });

describe("PdfTextBox", () => {
  it("shows its text at its place on the page, in its colour", () => {
    mount(mk("Remember the epsilon"));
    const el = host.querySelector<HTMLElement>(".tbox")!;
    expect(el.textContent).toContain("Remember the epsilon");
    expect(el.dataset.color).toBe("teal");
    expect(el.style.left).toBe("10%");
    expect(el.style.top).toBe("20%");
    expect(el.style.width).toBe("30%");
    expect(el.style.height).toBe("10%");
  });
  it("clicking the text asks to edit; editing shows a textarea holding the text", () => {
    const fns = mount(mk("hello"));
    act(() => { host.querySelector<HTMLElement>(".tbox-text")!.click(); });
    expect(fns.onStartEdit).toHaveBeenCalledWith("h1");
    mount(mk("hello"), true);
    expect(host.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("hello");
  });
  it("leaving the textarea with new text reports it", () => {
    const fns = mount(mk("hello"), true);
    const ta = host.querySelector<HTMLTextAreaElement>("textarea")!;
    typeInto(ta, "hello there");
    blur(ta);
    expect(fns.onChange).toHaveBeenCalledWith("h1", "hello there");
    expect(fns.onDiscard).not.toHaveBeenCalled();
  });
  it("leaving the textarea with the same text changes nothing and just stops editing", () => {
    const fns = mount(mk("hello"), true);
    blur(host.querySelector<HTMLTextAreaElement>("textarea")!);
    expect(fns.onChange).not.toHaveBeenCalled();
    expect(fns.onDiscard).not.toHaveBeenCalled();
    expect(fns.onStopEdit).toHaveBeenCalledWith("h1");
  });
  it("leaving the textarea with blank text discards the box", () => {
    const fns = mount(mk(""), true);
    const ta = host.querySelector<HTMLTextAreaElement>("textarea")!;
    typeInto(ta, "   ");
    blur(ta);
    expect(fns.onDiscard).toHaveBeenCalledWith("h1");
    expect(fns.onChange).not.toHaveBeenCalled();
  });
  it("Escape leaves the textarea like a click away does", () => {
    const fns = mount(mk(""), true);
    const ta = host.querySelector<HTMLTextAreaElement>("textarea")!;
    act(() => { ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(fns.onDiscard).toHaveBeenCalledWith("h1");
  });
  it("the delete button names the box and asks to delete it", () => {
    const fns = mount(mk("hello"));
    act(() => { host.querySelector<HTMLElement>('button[aria-label="Delete text box"]')!.click(); });
    expect(fns.onDelete).toHaveBeenCalledWith("h1");
  });
  it("5,000 characters of text do not change the box's size", () => {
    mount(mk("w".repeat(5000)));
    const el = host.querySelector<HTMLElement>(".tbox")!;
    expect(el.style.width).toBe("30%");
    expect(el.style.height).toBe("10%");
    expect(host.querySelector<HTMLElement>(".tbox-text")!.textContent).toHaveLength(5000);
  });

  it("clearing the text of a box that had text asks to delete it, keeps the text, and does not discard silently", () => {
    const fns = mount(mk("hello"), true);
    const ta = host.querySelector<HTMLTextAreaElement>("textarea")!;
    typeInto(ta, "");
    blur(ta);
    expect(fns.onDelete).toHaveBeenCalledWith("h1");
    expect(fns.onDiscard).not.toHaveBeenCalled();
    expect(fns.onChange).not.toHaveBeenCalled();
    expect(fns.onStopEdit).toHaveBeenCalledWith("h1");
  });

  it("typed text is saved as a draft after a pause, without leaving edit mode", () => {
    vi.useFakeTimers();
    try {
      const fns = mount(mk(""), true);
      typeInto(host.querySelector<HTMLTextAreaElement>("textarea")!, "typing along");
      expect(fns.onDraft).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(600); });
      expect(fns.onDraft).toHaveBeenCalledWith("h1", "typing along");
      expect(fns.onChange).not.toHaveBeenCalled();
      expect(fns.onDiscard).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it("text still being typed is saved when the box goes away without a blur", () => {
    const fns = mount(mk(""), true);
    typeInto(host.querySelector<HTMLTextAreaElement>("textarea")!, "unsaved words");
    act(() => root.unmount());
    expect(fns.onDraft).toHaveBeenCalledWith("h1", "unsaved words");
    root = createRoot(host); // so afterEach can unmount
  });

  it("pressing the move bar or the resize corner keeps the textarea focused (mouse-down is cancelled)", () => {
    mount(mk(""), true);
    for (const sel of [".tbox-bar", ".tbox-resize"]) {
      const ev = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      act(() => { host.querySelector(sel)!.dispatchEvent(ev); });
      expect(ev.defaultPrevented).toBe(true);
    }
  });
});
