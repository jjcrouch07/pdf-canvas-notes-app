import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Modal } from "../../src/ui/Modal";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

describe("Modal focus", () => {
  it("keeps focus in another field while the parent re-renders with a new onCancel", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const render = () => act(() => root.render(
      h(Modal, {
        title: "New notebook", confirmLabel: "Create", input: { label: "Name" },
        extra: h("input", { "aria-label": "Section" }),
        onConfirm: vi.fn(), onCancel: () => {}, // a new function each render, as in the app
      }),
    ));
    render();
    const section = document.querySelector<HTMLInputElement>('input[aria-label="Section"]')!;
    expect(document.activeElement).toBe(document.querySelector('input[aria-label="Name"]')); // starts on the name field
    act(() => section.focus());
    render(); // a keystroke in the section field re-renders the app
    render();
    expect(document.activeElement).toBe(section);
    act(() => root.unmount());
    el.remove();
  });
});

describe("Modal placement", () => {
  it("draws into document.body, not inside a clipped or transformed parent such as the sidebar", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => root.render(h(Modal, { title: "Delete tag", confirmLabel: "Delete", onConfirm: vi.fn(), onCancel: vi.fn() })));
    const backdrop = document.querySelector(".backdrop")!;
    expect(backdrop.parentElement).toBe(document.body);
    expect(el.querySelector(".backdrop")).toBeNull();
    act(() => root.unmount());
    el.remove();
  });
});

