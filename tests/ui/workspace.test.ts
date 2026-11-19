import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { dropItem, emptyWorkspace, openItem, type Tab, type Workspace as Ws } from "../../src/workspace/model";
import { Workspace } from "../../src/ui/workspace/Workspace";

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
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() =>
    root.render(
      h(Workspace, {
        ws,
        onChange: (update: (w: Ws) => Ws) => { ref.ws = update(ref.ws); calls.push(ref.ws); },
        renderTab: (_p, t, focused) =>
          h("div", { className: "marker", "data-tab": t.id, "data-focused": String(focused), onClick: () => inner?.(ref) }, "body"),
        tabTitle,
        onNewNote: (paneId: string) => newNotes.push(paneId),
        empty: h("div", { className: "empty-node" }, "nothing open"),
      }),
    ),
  );
  return { el, calls, ref, newNotes: () => newNotes, unmount: () => act(() => root.unmount()) };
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
    expect(el.querySelector(".split.row")).not.toBeNull();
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
});
