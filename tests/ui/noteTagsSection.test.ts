import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NoteTagsSection } from "../../src/ui/docks/NoteTagsSection";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.innerHTML = ""; });

const TAGS = [{ name: "Test 1", count: 3 }, { name: "Final", count: 0 }];

function mount(over: Record<string, unknown> = {}) {
  const fns = { onCreate: vi.fn(), onRename: vi.fn(), onDelete: vi.fn() };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(NoteTagsSection, { tags: TAGS, disabled: false, ...fns, ...over } as never)));
  const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent === label) as HTMLButtonElement;
  const click = (b: HTMLElement) => act(() => { b.click(); });
  const type = (input: HTMLInputElement, text: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const key = (input: HTMLElement, k: string) => act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });
  const field = (label: string) => document.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
  return { el, btn, click, type, key, field, ...fns };
}

describe("NoteTagsSection", () => {
  it("Enter in the new tag field creates the tag and clears the field", () => {
    const m = mount();
    m.click(m.btn("New tag"));
    m.type(m.field("New tag name"), "Quiz");
    m.key(m.field("New tag name"), "Enter");
    expect(m.onCreate).toHaveBeenCalledWith("Quiz");
    expect(m.field("New tag name").value).toBe("");
  });
  it("a name that already exists (any case) shows a message and does not create", () => {
    const m = mount();
    m.click(m.btn("New tag"));
    m.type(m.field("New tag name"), "test 1");
    m.key(m.field("New tag name"), "Enter");
    expect(m.onCreate).not.toHaveBeenCalled();
    expect(m.el.textContent).toContain("That tag already exists.");
  });
  it("blank input creates nothing", () => {
    const m = mount();
    m.click(m.btn("New tag"));
    m.type(m.field("New tag name"), "   ");
    m.key(m.field("New tag name"), "Enter");
    expect(m.onCreate).not.toHaveBeenCalled();
  });
  it("deletes an unused tag at once", () => {
    const m = mount();
    m.click(m.btn("Edit"));
    m.click(m.btn("Delete tag Final"));
    expect(m.onDelete).toHaveBeenCalledWith("Final");
  });
  it("asks before deleting a used tag, and only deletes on confirm", () => {
    const m = mount();
    m.click(m.btn("Edit"));
    m.click(m.btn("Delete tag Test 1"));
    expect(m.onDelete).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("3 notes use it");
    m.click(document.querySelector(".modal .btn:not(.danger)") as HTMLElement);
    expect(m.onDelete).not.toHaveBeenCalled();
    m.click(m.btn("Delete tag Test 1"));
    m.click(document.querySelector(".modal button.danger") as HTMLElement);
    expect(m.onDelete).toHaveBeenCalledWith("Test 1");
  });
  it("renames on Enter and rejects another tag's name", () => {
    const m = mount();
    m.click(m.btn("Edit"));
    m.click(m.btn("Rename tag Test 1"));
    m.type(m.field("Rename tag Test 1"), "final");
    m.key(m.field("Rename tag Test 1"), "Enter");
    expect(m.onRename).not.toHaveBeenCalled();
    expect(m.el.textContent).toContain("That tag already exists.");
    m.type(m.field("Rename tag Test 1"), "Quiz");
    m.key(m.field("Rename tag Test 1"), "Enter");
    expect(m.onRename).toHaveBeenCalledWith("Test 1", "Quiz");
  });
  it("shows a hint when there are no tags", () => {
    const m = mount({ tags: [] });
    expect(m.el.textContent).toContain("No tags yet.");
  });
  it("disables the controls while disabled", () => {
    const m = mount({ disabled: true });
    expect(m.btn("New tag").disabled).toBe(true);
    expect(m.btn("Edit").disabled).toBe(true);
  });
});
