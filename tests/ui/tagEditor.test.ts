import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { TagEditor } from "../../src/ui/docks/TagEditor";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function mount(tags: string[], suggestions: string[]) {
  const onChange = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(TagEditor, { tags, suggestions, label: "Tags", onChange })));
  const input = el.querySelector("input")!;
  const type = (text: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const enter = () => act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
  return { el, input, type, enter, onChange, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("TagEditor", () => {
  it("Enter adds the typed tag using the spelling already in use", () => {
    const m = mount([], ["Gen-Ed"]);
    m.type("gen-ed"); m.enter();
    expect(m.onChange).toHaveBeenCalledWith(["Gen-Ed"]);
    m.unmount();
  });
  it("Enter on empty or blank input does nothing", () => {
    const m = mount([], []);
    m.type("   "); m.enter();
    expect(m.onChange).not.toHaveBeenCalled();
    m.unmount();
  });
  it("Enter does not submit an enclosing form", () => {
    const m = mount([], []);
    m.type("x");
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    act(() => { m.input.dispatchEvent(ev); });
    expect(ev.defaultPrevented).toBe(true);
    m.unmount();
  });
  it("the × on a chip removes that tag", () => {
    const m = mount(["Major", "Test 1"], []);
    act(() => { (m.el.querySelector('button[aria-label="Remove tag Major"]') as HTMLElement).click(); });
    expect(m.onChange).toHaveBeenCalledWith(["Test 1"]);
    m.unmount();
  });
});
