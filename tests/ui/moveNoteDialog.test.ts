import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { MoveNoteDialog } from "../../src/ui/docks/MoveNoteDialog";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const targets = [{ id: "A", title: "Cells" }, { id: "B", title: "Energy" }];

function mount(over: Record<string, unknown> = {}) {
  const calls = { move: [] as (string | null)[], cancel: 0 };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const props = {
    noteTitle: "Notes", hasChildren: false, currentParentId: null as string | null, targets,
    onMove: (id: string | null) => calls.move.push(id), onCancel: () => { calls.cancel++; }, ...over,
  };
  act(() => root.render(h(MoveNoteDialog, props)));
  const radios = () => [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const moveBtn = () => [...el.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Move")!;
  const rerender = (more: Record<string, unknown>) => act(() => root.render(h(MoveNoteDialog, { ...props, ...more } as never)));
  return { el, calls, radios, rerender, moveBtn, done: () => { act(() => root.unmount()); el.remove(); } };
}

describe("MoveNoteDialog", () => {
  it("lists Top level first, then the targets", () => {
    const m = mount({ currentParentId: "A" });
    expect(m.el.textContent).toContain("Top level");
    expect(m.radios().map((r) => r.closest("label")?.textContent)).toEqual(["Top level", "Cells", "Energy"]);
    m.done();
  });
  it("moves under the chosen note", () => {
    const m = mount();
    act(() => m.radios()[2].click());
    act(() => m.moveBtn().click());
    expect(m.calls.move).toEqual(["B"]);
    m.done();
  });
  it("moves to the top level with null", () => {
    const m = mount({ currentParentId: "A" });
    act(() => m.radios()[0].click());
    act(() => m.moveBtn().click());
    expect(m.calls.move).toEqual([null]);
    m.done();
  });
  it("offers only Top level, with a reason, when the note has sub-notes", () => {
    const m = mount({ hasChildren: true, currentParentId: null });
    expect(m.radios()).toHaveLength(1);
    expect(m.el.textContent).toContain("A note with sub-notes can't go inside another note.");
    m.done();
  });
  it("disables Move while the choice equals the current parent", () => {
    const m = mount({ currentParentId: "A" });
    expect(m.moveBtn().disabled).toBe(true);
    act(() => m.radios()[2].click());
    expect(m.moveBtn().disabled).toBe(false);
    m.done();
  });
  it("cancels on Escape", () => {
    const m = mount();
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(m.calls.cancel).toBe(1);
    m.done();
  });
  it("keeps focus on a radio and calls the latest onCancel after a re-render", () => {
    const m = mount();
    const second = { n: 0 };
    act(() => m.radios()[1].focus());
    m.rerender({ onCancel: () => { second.n++; } });
    expect(document.activeElement).toBe(m.radios()[1]);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(second.n).toBe(1);
    expect(m.calls.cancel).toBe(0);
    m.done();
  });
});
