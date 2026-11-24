import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageBox } from "../../src/ui/PageBox";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

function mount(onGoto: (p: number) => void, current = 5) {
  act(() => root.render(createElement(PageBox, { current, total: 612, onGoto })));
  const input = host.querySelector("input") as HTMLInputElement;
  input.focus();
  return input;
}
function type(input: HTMLInputElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const press = (input: HTMLInputElement, key: string) => act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });

describe("PageBox", () => {
  it("goes to the typed page on Enter", () => {
    const go = vi.fn();
    const input = mount(go);
    type(input, "47");
    press(input, "Enter");
    expect(go).toHaveBeenCalledWith(47);
  });
  it("Escape restores the box and does not navigate", () => {
    const go = vi.fn();
    const input = mount(go);
    type(input, "47");
    press(input, "Escape");
    expect(go).not.toHaveBeenCalled();
    expect(input.value).toBe("5");
  });
  it.each(["", "0", "613", "4.5", "abc"])("ignores %j and shows the current page again", (text) => {
    const go = vi.fn();
    const input = mount(go);
    type(input, text);
    press(input, "Enter");
    expect(go).not.toHaveBeenCalled();
    expect(input.value).toBe("5");
  });
});
