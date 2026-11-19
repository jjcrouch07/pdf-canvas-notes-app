import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useWorkspaceDrag } from "../../src/ui/workspace/useWorkspaceDrag";
import { emptyWorkspace, type Item, type Workspace } from "../../src/workspace/model";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const item: Item = { kind: "note", pageId: "p1" };
let cleanup: (() => void) | null = null;
afterEach(() => { cleanup?.(); cleanup = null; document.body.innerHTML = ""; });

function mount(ws: Workspace = emptyWorkspace()) {
  const onDrop = vi.fn();
  const onClick = vi.fn();
  function Harness() {
    const d = useWorkspaceDrag({ ws, onDrop });
    return h("div", null,
      h("button", { id: "row", onPointerDown: (e: React.PointerEvent) => d.beginTreeDrag(e, item, "Photosynthesis"), onClick }, "row"),
      h("button", { id: "tab", onPointerDown: (e: React.PointerEvent) => d.beginTabDrag(e, "t1", "Cells") }, "tab"));
  }
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(Harness)));
  cleanup = () => act(() => root.unmount());
  return { el, onDrop, onClick };
}

const ev = (type: string, x: number, y: number, target: EventTarget = document) =>
  act(() => { target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0 })); });

function stubPane() {
  const pane = document.createElement("div");
  pane.setAttribute("data-pane", "pa");
  const strip = document.createElement("div");
  strip.className = "ptabs";
  strip.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 32, right: 400, bottom: 32, x: 0, y: 0, toJSON() {} });
  pane.appendChild(strip);
  pane.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON() {} });
  const inner = document.createElement("div");
  pane.appendChild(inner);
  document.body.appendChild(pane);
  document.elementFromPoint = vi.fn(() => inner);
  return pane;
}

describe("useWorkspaceDrag", () => {
  it("a 3 px move is not a drag and the click still fires", () => {
    const { el, onDrop, onClick } = mount();
    const row = el.querySelector("#row")!;
    stubPane();
    ev("pointerdown", 10, 10, row);
    ev("pointermove", 13, 10);
    ev("pointerup", 13, 10);
    act(() => { row.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(onDrop).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".drag-label")).toBeNull();
  });

  it("a 20 px move drags: label and zone show, pointer-up drops, the click is swallowed", () => {
    const { el, onDrop, onClick } = mount();
    const row = el.querySelector("#row")!;
    const pane = stubPane();
    ev("pointerdown", 10, 10, row);
    ev("pointermove", 200, 150);
    const label = document.querySelector(".drag-label")!;
    expect(label.getAttribute("aria-hidden")).toBe("true");
    expect(label.textContent).toBe("Photosynthesis");
    const zone = pane.querySelector(".zone")!;
    expect(zone.getAttribute("aria-hidden")).toBe("true");
    ev("pointermove", 350, 150);
    expect((pane.querySelector(".zone") as HTMLElement).style.left).toBe("200px");
    ev("pointerup", 350, 150);
    expect(onDrop).toHaveBeenCalledWith(item, { paneId: "pa", zone: "right" });
    act(() => { row.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(onClick).not.toHaveBeenCalled();
    expect(document.querySelector(".drag-label")).toBeNull();
    expect(pane.querySelector(".zone")).toBeNull();
  });

  it("a tab drag drops by tab id", () => {
    const { el, onDrop } = mount();
    stubPane();
    ev("pointerdown", 10, 10, el.querySelector("#tab")!);
    ev("pointermove", 200, 290);
    ev("pointerup", 200, 290);
    expect(onDrop).toHaveBeenCalledWith({ tabId: "t1" }, { paneId: "pa", zone: "bottom" });
  });

  it("Escape cancels: nothing is dropped", () => {
    const { el, onDrop } = mount();
    stubPane();
    ev("pointerdown", 10, 10, el.querySelector("#row")!);
    ev("pointermove", 200, 150);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector(".drag-label")).toBeNull();
    ev("pointerup", 200, 150);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("ignores points outside any pane (tree, modal)", () => {
    const { el, onDrop } = mount();
    stubPane();
    const away = document.createElement("div");
    document.body.appendChild(away);
    document.elementFromPoint = vi.fn(() => away);
    ev("pointerdown", 10, 10, el.querySelector("#row")!);
    ev("pointermove", 200, 150);
    ev("pointerup", 200, 150);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("an empty workspace's host is the drop target", () => {
    const { el, onDrop } = mount();
    const host = document.createElement("div");
    host.className = "ws-empty";
    document.body.appendChild(host);
    document.elementFromPoint = vi.fn(() => host);
    ev("pointerdown", 10, 10, el.querySelector("#row")!);
    ev("pointermove", 200, 150);
    ev("pointerup", 200, 150);
    expect(onDrop).toHaveBeenCalledWith(item, { empty: true });
  });
});
