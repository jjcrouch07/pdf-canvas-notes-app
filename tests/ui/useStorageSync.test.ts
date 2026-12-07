import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { useStorageSync } from "../../src/ui/windows/useStorageSync";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function mount(keys: string[], onChange: () => void) {
  const el = document.createElement("div");
  const root = createRoot(el);
  const C = () => { useStorageSync(keys, onChange); return null; };
  act(() => root.render(h(C)));
  return () => act(() => root.unmount());
}
const fire = (key: string | null) => act(() => { window.dispatchEvent(new StorageEvent("storage", { key })); });

describe("useStorageSync", () => {
  it("calls back when one of the watched keys changed in another window", () => {
    const onChange = vi.fn();
    const unmount = mount(["pdfnotes.recent"], onChange);
    fire("pdfnotes.recent");
    expect(onChange).toHaveBeenCalledTimes(1);
    unmount();
  });
  it("ignores other keys", () => {
    const onChange = vi.fn();
    const unmount = mount(["pdfnotes.recent"], onChange);
    fire("pdfnotes.ruler");
    expect(onChange).not.toHaveBeenCalled();
    unmount();
  });
  it("treats a cleared storage (null key) as a change, and stops listening after unmount", () => {
    const onChange = vi.fn();
    const unmount = mount(["pdfnotes.recent"], onChange);
    fire(null);
    expect(onChange).toHaveBeenCalledTimes(1);
    unmount();
    fire("pdfnotes.recent");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
