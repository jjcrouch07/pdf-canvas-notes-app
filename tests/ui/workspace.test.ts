import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { dropItem, emptyWorkspace, openItem, type Tab, type Workspace as Ws } from "../../src/workspace/model";
import { Workspace } from "../../src/ui/workspace/Workspace";
import { MIN_SHARE, type LayoutNode } from "../../src/workspace/tree";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function counter() {
  let n = 0;
  return () => `id${++n}`;
}

/** Pane A holds a book and a note; pane B (to its right) holds a second note. */
function twoPanes(): Ws {
  const id = counter();
  let ws = openItem(emptyWorkspace(), { kind: "book", bookId: "bk1" }, { id });
  ws = openItem(ws, { kind: "note", pageId: "pg1" }, { id });
  const paneA = ws.focus as string;
  ws = dropItem(ws, { kind: "note", pageId: "pg2" }, { paneId: paneA, zone: "right" }, id);
  return ws;
}

const titles: Record<string, string> = { bk1: "Algebra Basics", pg1: "Chapter One Notes", pg2: "Practice Set" };
const tabTitle = (t: Tab) => titles[t.kind === "book" ? t.bookId : t.pageId];

/**
 * Mirrors App: `ref.ws` is the latest workspace, each onChange updater is applied to it (not to the rendered one).
 * `inner` lets a tab body make its own change in a click handler, before the click bubbles to the pane.
 */
function mount(ws: Ws, inner?: (ref: { ws: Ws }) => void) {
  const calls: Ws[] = [];
  const ref = { ws };
  let newNotes: string[] = [];
  const renames: Array<[Tab, string]> = [];
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() =>
    root.render(
      h(Workspace, {
        ws,
        onChange: (update: (w: Ws) => Ws) => { ref.ws = update(ref.ws); calls.push(ref.ws); },
        renderTab: (_p, t, focused, clip) =>
          h("div", { className: "marker", "data-tab": t.id, "data-focused": String(focused), onClick: () => inner?.(ref) },
            "body",
            clip ? h("button", { className: clip.isTarget ? "chip-on" : "chip-off", onClick: clip.onSet }, clip.isTarget ? "Clips go here" : "Clip here") : null),
        tabTitle,
        onRenameTab: (t: Tab, title: string) => renames.push([t, title]),
        onNewNote: (paneId: string) => newNotes.push(paneId),
        empty: h("div", { className: "empty-node" }, "nothing open"),
      }),
    ),
  );
  return { el, calls, ref, renames, newNotes: () => newNotes, unmount: () => act(() => root.unmount()) };
}

const click = (n: Element) => act(() => { n.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("Workspace", () => {
  it("renders one .pane per leaf with the right tab titles and active body", () => {
    const ws = twoPanes();
    const { el, unmount } = mount(ws);
    const panes = el.querySelectorAll(".pane");
    expect(panes.length).toBe(2);
    const labels = Array.from(el.querySelectorAll(".ptab")).map((t) => t.textContent);
    expect(labels).toEqual(["Algebra Basics", "Chapter One Notes", "Practice Set"]);
    expect(el.querySelectorAll(".marker").length).toBe(2);
    expect(el.querySelector(".split-row")).not.toBeNull();
    unmount();
  });

  it("close button closes the tab, removing the pane when it was the last", () => {
    const ws = twoPanes();
    const { el, calls, unmount } = mount(ws);
    const close = el.querySelector('button[aria-label="Close Practice Set"]') as HTMLElement;
    click(close);
    expect(calls.length).toBe(1);
    expect(Object.keys(calls[0].panes).length).toBe(1);
    expect(Object.values(calls[0].panes)[0].tabs.length).toBe(2);
    unmount();
  });

  it("split button calls onChange with a new pane", () => {
    const ws = twoPanes();
    const { el, calls, unmount } = mount(ws);
    const split = el.querySelectorAll('button[aria-label="Split pane"]')[0] as HTMLElement;
    click(split);
    const last = calls[calls.length - 1];
    expect(Object.keys(last.panes).length).toBe(3);
    unmount();
  });

  it("close-pane and new-note buttons report their pane", () => {
    const ws = twoPanes();
    const { el, calls, newNotes, unmount } = mount(ws);
    const plus = el.querySelectorAll('button[aria-label="New note"]')[1] as HTMLElement;
    click(plus);
    expect(newNotes().length).toBe(1);
    const closePane = el.querySelectorAll('button[aria-label="Close pane"]')[0] as HTMLElement;
    click(closePane);
    expect(Object.keys(calls[calls.length - 1].panes).length).toBe(1);
    unmount();
  });

  it("focuses an unfocused pane once on click, and not again once it is focused", () => {
    const ws = twoPanes();
    const other = Object.keys(ws.panes).find((id) => id !== ws.focus) as string;
    const { el, calls, unmount } = mount(ws);
    const target = el.querySelector(`.pane[data-pane="${other}"] .marker`) as HTMLElement;
    click(target);
    expect(calls.length).toBe(1);
    expect(calls[0].focus).toBe(other);
    unmount();

    const focused = mount(calls[0]);
    click(focused.el.querySelector(`.pane[data-pane="${other}"] .marker`) as HTMLElement);
    expect(focused.calls.length).toBe(0);
    focused.unmount();
  });

  it("a click on an unfocused pane keeps the change its inner handler just made", () => {
    const ws = twoPanes();
    const focusedBefore = ws.focus as string;
    const other = Object.keys(ws.panes).find((id) => id !== ws.focus) as string;
    const counterId = counter();
    // Like a Travel or highlight jump: the handler opens a note in the focused pane, then the click bubbles to the other pane.
    const { el, calls, ref, unmount } = mount(ws, (r) => {
      r.ws = openItem(r.ws, { kind: "note", pageId: "pg3" }, { id: () => `jump-${counterId()}`, paneId: focusedBefore });
    });
    click(el.querySelector(`.pane[data-pane="${other}"] .marker`) as HTMLElement);
    expect(calls.length).toBe(1);
    expect(ref.ws.focus).toBe(other);
    const opened = Object.values(ref.ws.panes).flatMap((p) => p.tabs).filter((t) => t.kind === "note" && t.pageId === "pg3");
    expect(opened.length).toBe(1);
    unmount();
  });

  it("clicking a tab button activates it", () => {
    const ws = twoPanes();
    const { el, calls, unmount } = mount(ws);
    const paneA = Object.values(ws.panes).find((p) => p.tabs.length === 2)!;
    const btn = el.querySelector(`button[data-tab="${paneA.tabs[0].id}"]`) as HTMLElement;
    click(btn);
    const last = calls[calls.length - 1];
    expect(last.panes[paneA.id].active).toBe(paneA.tabs[0].id);
    unmount();
  });

  it("renders the empty node when nothing is open", () => {
    const { el, unmount } = mount(emptyWorkspace());
    expect(el.querySelector(".empty-node")?.textContent).toBe("nothing open");
    expect(el.querySelectorAll(".pane").length).toBe(0);
    unmount();
  });

  it("hands note tabs a clipTarget: target is on, another note pane moves it", () => {
    const ws = twoPanes();
    const { el, calls, unmount } = mount(ws);
    const before = ws.target;
    expect(el.querySelectorAll(".chip-on").length).toBe(1);
    expect(el.querySelectorAll(".chip-off").length).toBe(1);
    click(el.querySelector(".chip-off")!);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[calls.length - 1].target).not.toBe(before);
    expect(calls[calls.length - 1].target).not.toBeNull();
    unmount();
  });

  it("the tab menu opens from the ⋯ button and from right-click, and closes on Escape", () => {
    const ws = twoPanes();
    const { el, unmount } = mount(ws);
    expect(el.querySelector('[role="menu"]')).toBeNull();
    click(el.querySelector('button[aria-label="Tab menu"]')!);
    expect(el.ownerDocument.querySelector('[role="menu"]')).not.toBeNull();
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector('[role="menu"]')).toBeNull();
    act(() => { el.querySelector(".ptab")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    unmount();
  });

  it("Split below from the menu splits the pane", () => {
    const ws = twoPanes();
    const { el, calls, unmount } = mount(ws);
    click(el.querySelector('button[aria-label="Tab menu"]')!);
    const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((b) => b.textContent?.includes("below"))!;
    click(item);
    expect(Object.keys(calls[calls.length - 1].panes).length).toBe(3);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    unmount();
  });
});

const rootSplit = (ws: Ws) => ws.root as Extract<LayoutNode, { t: "split" }>;
const share = (ws: Ws, i = 0) => { const k = rootSplit(ws).sizes; return k[i] / k.reduce((a, b) => a + b, 0); };

describe("resize bars", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders one separator for two panes and two for a three-pane row", () => {
    const two = twoPanes();
    const a = mount(two);
    expect(a.el.querySelectorAll('[role="separator"]').length).toBe(1);
    a.unmount();
    const three = dropItem(two, { kind: "note", pageId: "pg3" }, { paneId: Object.keys(two.panes)[1], zone: "right" }, counter());
    const b = mount(three);
    expect(b.el.querySelectorAll('[role="separator"]').length).toBe(2);
    b.unmount();
  });

  it("separator exposes orientation and the first child's share in percent", () => {
    const { el, unmount } = mount(twoPanes());
    const bar = el.querySelector('[role="separator"]') as HTMLElement;
    expect(bar.getAttribute("aria-orientation")).toBe("vertical");
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(bar.tabIndex).toBe(0);
    unmount();
  });

  it("ArrowRight / ArrowLeft move the first pane by 5% and never below MIN_SHARE", () => {
    const { el, ref, calls, unmount } = mount(twoPanes());
    const bar = el.querySelector('[role="separator"]') as HTMLElement;
    const key = (k: string) => act(() => { bar.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });
    key("ArrowRight");
    expect(share(ref.ws)).toBeCloseTo(0.55, 5);
    key("ArrowLeft"); key("ArrowLeft");
    expect(share(ref.ws)).toBeCloseTo(0.45, 5);
    for (let i = 0; i < 20; i++) key("ArrowLeft");
    expect(share(ref.ws)).toBeCloseTo(MIN_SHARE, 5);
    expect(calls.length).toBe(23);
    unmount();
  });

  it("dragging computes delta from total movement since pointer-down, against the latest workspace", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: 1000, height: 500 } as DOMRect);
    const { el, ref, unmount } = mount(twoPanes());
    const bar = el.querySelector('[role="separator"]') as HTMLElement;
    const ptr = (type: string, x: number) => act(() => { bar.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 })); });
    ptr("pointerdown", 500);
    ptr("pointermove", 600);
    expect(share(ref.ws)).toBeCloseTo(0.6, 5);
    // something else changes the workspace mid-drag
    const other = Object.keys(ref.ws.panes)[1];
    ref.ws = { ...ref.ws, focus: other };
    ptr("pointermove", 700);
    expect(share(ref.ws)).toBeCloseTo(0.7, 5);
    expect(ref.ws.focus).toBe(other);
    ptr("pointermove", 100);
    expect(share(ref.ws)).toBeCloseTo(MIN_SHARE, 5);
    ptr("pointerup", 100);
    ptr("pointermove", 900);
    expect(share(ref.ws)).toBeCloseTo(MIN_SHARE, 5);
    unmount();
  });

  describe("rename from the tab bar", () => {
    const dbl = (n: Element) => act(() => { n.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    const type = (input: HTMLInputElement, value: string, key: string) => act(() => {
      input.value = value;
      input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
    const tabNamed = (el: Element, name: string) => Array.from(el.querySelectorAll(".ptab")).find((t) => t.textContent === name)!;

    it("double-click shows a field with the tab's title; Enter reports the new name", () => {
      const { el, renames, unmount } = mount(twoPanes());
      dbl(tabNamed(el, "Chapter One Notes").querySelector(".ptab-main")!);
      const input = el.querySelector('input[aria-label="Tab name"]') as HTMLInputElement;
      expect(input.value).toBe("Chapter One Notes");
      type(input, "Week 3", "Enter");
      expect(renames.length).toBe(1);
      expect(renames[0][0]).toMatchObject({ kind: "note", pageId: "pg1" });
      expect(renames[0][1]).toBe("Week 3");
      expect(el.querySelector('input[aria-label="Tab name"]')).toBeNull();
      unmount();
    });

    it("Escape, a blank name and an unchanged name report nothing", () => {
      const { el, renames, unmount } = mount(twoPanes());
      for (const [value, key] of [["Other", "Escape"], ["   ", "Enter"], ["Practice Set", "Enter"]] as const) {
        dbl(tabNamed(el, "Practice Set").querySelector(".ptab-main")!);
        type(el.querySelector('input[aria-label="Tab name"]') as HTMLInputElement, value, key);
      }
      expect(renames.length).toBe(0);
      expect(el.querySelector('input[aria-label="Tab name"]')).toBeNull();
      unmount();
    });
  });
});
