import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAYOUT, type PaneLayout } from "../../src/layout/layoutState";
import { PaneShell, type PaneShellProps } from "../../src/ui/panes/PaneShell";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

const unpinned: PaneLayout = { ...DEFAULT_LAYOUT, tree: { pinned: false, width: 220 }, hl: { pinned: false, width: 290 } };

describe("PaneShell", () => {
  it("paints a bar that mounts after the first render (welcome screen, then a notebook opens)", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const base = { layout: unpinned, onLayoutChange() {}, treeLabel: "x", tree: () => h("div", null, "tree") };
    act(() => root.render(h(PaneShell, { ...base, welcome: h("div", null, "welcome") } as PaneShellProps)));
    act(() => root.render(h(PaneShell, { ...base, workspace: h("div", null, "ws"), hl: () => h("div", null, "hl"), hlCount: 3 } as PaneShellProps)));

    const slot = el.querySelector(".bar-hl") as HTMLElement;
    const panel = el.querySelector(".bar-panel-hl") as HTMLElement;
    expect(slot.style.width).toBe("40px");
    expect(panel.style.visibility).toBe("hidden");
    expect(panel.style.transform).toBe("translate3d(250px,0,0)");
    expect(panel.style.opacity).toBe("0");
    act(() => root.unmount());
  });

  it("hosts the workspace in exactly one fill card and has no PDF/notes handle", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const base = { layout: DEFAULT_LAYOUT, onLayoutChange() {}, treeLabel: "x", tree: () => h("div", null, "tree"), workspace: h("div", null, "ws"), hl: () => h("div", null, "hl") };
    act(() => root.render(h(PaneShell, base as PaneShellProps)));
    const fills = el.querySelectorAll(".pane-fill");
    expect(fills.length).toBe(1);
    expect(fills[0].textContent).toBe("ws");
    expect(el.querySelector('[aria-label="Resize PDF and notes"]')).toBeNull();
    act(() => root.unmount());
  });

  it("does not overwrite widths the animator wrote when the layout prop changes", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const base = { onLayoutChange() {}, treeLabel: "x", tree: () => h("div", null, "tree"), workspace: h("div", null, "ws"), hl: () => h("div", null, "hl") };
    act(() => root.render(h(PaneShell, { ...base, layout: DEFAULT_LAYOUT } as PaneShellProps)));
    const slot = el.querySelector(".bar-tree") as HTMLElement;
    slot.style.width = "123px"; // what the animator does mid-flight
    act(() => root.render(h(PaneShell, { ...base, layout: { ...DEFAULT_LAYOUT, tree: { pinned: false, width: 250 } } } as PaneShellProps)));
    expect(slot.style.width).toBe("123px");
    act(() => root.unmount());
  });

  it("closes a floating tree when a tree row is clicked", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const props = { layout: unpinned, onLayoutChange() {}, treeLabel: "x", tree: () => h("div", { className: "dk-row" }, h("button", { className: "dk-ib", id: "ib" }, "x"), h("button", { className: "dk-row-t", id: "r" }, "row")), workspace: h("div", null, "ws"), hl: () => h("div", null, "hl") };
    act(() => root.render(h(PaneShell, props as PaneShellProps)));
    const panel = el.querySelector(".bar-panel-tree") as HTMLElement;
    act(() => (el.querySelector(".bar-tree") as HTMLElement).click());
    await vi.waitFor(() => expect(panel.style.visibility).toBe("visible"));
    act(() => (el.querySelector("#r") as HTMLElement).click());
    await vi.waitFor(() => expect(panel.style.visibility).toBe("hidden"));
    act(() => root.unmount());
  });

  it("clicking a row's action button leaves a floating tree open", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const props = { layout: unpinned, onLayoutChange() {}, treeLabel: "x", tree: () => h("div", { className: "dk-row" }, h("button", { className: "dk-ib", id: "ib" }, "x"), h("button", { className: "dk-row-t", id: "r" }, "row")), workspace: h("div", null, "ws"), hl: () => h("div", null, "hl") };
    act(() => root.render(h(PaneShell, props as PaneShellProps)));
    const panel = el.querySelector(".bar-panel-tree") as HTMLElement;
    act(() => (el.querySelector(".bar-tree") as HTMLElement).click());
    await vi.waitFor(() => expect(panel.style.visibility).toBe("visible"));
    act(() => (el.querySelector("#ib") as HTMLElement).click());
    await new Promise((r) => setTimeout(r, 400));
    expect(panel.style.visibility).toBe("visible");
    act(() => root.unmount());
  });

  it("a portaled row menu does not close a floating tree on pointerdown or Escape-free hover-leave", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const menu = document.createElement("div");
    menu.className = "dk-menu";
    document.body.appendChild(menu);
    const props = { layout: unpinned, onLayoutChange() {}, treeLabel: "x", tree: () => h("div", null, "t"), workspace: h("div", null, "ws"), hl: () => h("div", null, "hl") };
    act(() => root.render(h(PaneShell, props as PaneShellProps)));
    const panel = el.querySelector(".bar-panel-tree") as HTMLElement;
    act(() => (el.querySelector(".bar-tree") as HTMLElement).click());
    await vi.waitFor(() => expect(panel.style.visibility).toBe("visible"));
    act(() => { menu.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
    act(() => { document.dispatchEvent(new MouseEvent("pointermove", { clientX: 900, clientY: 900 })); });
    await new Promise((r) => setTimeout(r, 1200));
    expect(panel.style.visibility).toBe("visible");
    menu.remove();
    act(() => root.unmount());
  });
});
