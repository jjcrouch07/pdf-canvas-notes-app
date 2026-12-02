import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MoveNoteModal } from "../../src/ui/MoveNoteModal";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.innerHTML = ""; });

function mount(notebooks: { folder: string; label: string }[], busy = false) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(MoveNoteModal, { title: "Limits", notebooks, busy, onConfirm, onCancel })));
  const confirm = () => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Move")!;
  return { onConfirm, onCancel, confirm, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("MoveNoteModal", () => {
  it("moves to the first notebook by default and to the picked one when changed", () => {
    const m = mount([{ folder: "/a", label: "Bio" }, { folder: "/b", label: "Chem" }]);
    act(() => { m.confirm().click(); });
    expect(m.onConfirm).toHaveBeenLastCalledWith("/a");
    const select = document.querySelector("select")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "/b");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    act(() => { m.confirm().click(); });
    expect(m.onConfirm).toHaveBeenLastCalledWith("/b");
    m.unmount();
  });
  it("with no other notebook, says so and cannot confirm", () => {
    const m = mount([]);
    expect(document.body.textContent).toContain("no other notebook");
    expect(m.confirm().disabled).toBe(true);
    m.unmount();
  });
  it("shows Working… and disables the buttons while busy", () => {
    const m = mount([{ folder: "/a", label: "Bio" }], true);
    expect(document.body.textContent).toContain("Working");
    expect([...document.querySelectorAll<HTMLButtonElement>("button")].every((b) => b.disabled)).toBe(true);
    m.unmount();
  });
});
