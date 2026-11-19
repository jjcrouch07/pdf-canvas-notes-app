import { describe, expect, it } from "vitest";
import {
  activateTab,
  activeTab,
  closePane,
  clipTargetOrMessage,
  closeTab,
  dropItem,
  dropMissing,
  emptyWorkspace,
  findBookTab,
  findTab,
  focusPane,
  libraryTab,
  moveToOtherPane,
  noteTabFor,
  normalize,
  openItem,
  resizeSplit,
  setPage,
  setRail,
  setSearch,
  setTarget,
  setZoom,
  splitActive,
  targetNote,
  type BookTab,
  type Workspace,
} from "../../src/workspace/model";
import { leaves } from "../../src/workspace/tree";

function counter() {
  let n = 0;
  return () => `id${++n}`;
}
const book = (bookId: string, extra: object = {}) => ({ kind: "book" as const, bookId, ...extra });
const note = (pageId: string) => ({ kind: "note" as const, pageId });

function paneIds(ws: Workspace) {
  return leaves(ws.root);
}
function tabsOf(ws: Workspace, paneId: string) {
  return ws.panes[paneId].tabs;
}
function allTabs(ws: Workspace) {
  return Object.values(ws.panes).flatMap((p) => p.tabs);
}

/** book b1 in pane 1, note n1 in a second pane on the right. */
function twoPanes(id = counter()) {
  let ws = openItem(emptyWorkspace(), book("b1"), { id });
  ws = dropItem(ws, note("n1"), { paneId: ws.focus!, zone: "right" }, id);
  return { ws, id };
}

describe("openItem", () => {
  it("creates the first pane for a book, focused, copy 1, empty search", () => {
    const ws = openItem(emptyWorkspace(), book("b1"), { id: counter() });
    expect(paneIds(ws)).toHaveLength(1);
    const tab = activeTab(ws.panes[ws.focus!]) as BookTab;
    expect(tab.copy).toBe(1);
    expect(tab.search).toBe("");
    expect(tab.page).toBe(1);
  });
  it("activates the existing tab when the same book is opened again", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = openItem(ws, book("b1"), { id });
    expect(allTabs(ws)).toHaveLength(1);
  });
  it("adds copy 2 on duplicate, and reuses the lowest free copy", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = openItem(ws, book("b1"), { id, duplicate: true });
    const second = activeTab(ws.panes[ws.focus!]) as BookTab;
    expect(second.copy).toBe(2);
    ws = closeTab(ws, second.id);
    ws = openItem(ws, book("b1"), { id, duplicate: true });
    expect((activeTab(ws.panes[ws.focus!]) as BookTab).copy).toBe(2);
  });
  it("focuses an open note in another pane without adding a tab", () => {
    const { ws, id } = twoPanes();
    const [left, right] = paneIds(ws);
    const focused = focusPane(ws, left);
    const out = openItem(focused, note("n1"), { id });
    expect(allTabs(out).filter((t) => t.kind === "note")).toHaveLength(1);
    expect(out.focus).toBe(right);
  });
  it("applies page and zoom from the item", () => {
    const ws = openItem(emptyWorkspace(), book("b1", { page: 5, zoom: 1.5 }), { id: counter() });
    const t = activeTab(ws.panes[ws.focus!]) as BookTab;
    expect([t.page, t.zoom]).toEqual([5, 1.5]);
  });
});

describe("dropItem", () => {
  it("focuses a dropped note that is already open", () => {
    const { ws, id } = twoPanes();
    const [left, right] = paneIds(ws);
    const out = dropItem(focusPane(ws, left), note("n1"), { paneId: left, zone: "tab" }, id);
    expect(allTabs(out).filter((t) => t.kind === "note")).toHaveLength(1);
    expect(out.focus).toBe(right);
  });
  it("always adds a new book tab for a dropped book Item", () => {
    const { ws, id } = twoPanes();
    const [left] = paneIds(ws);
    const out = dropItem(ws, book("b1"), { paneId: left, zone: "tab" }, id);
    const copies = allTabs(out)
      .filter((t): t is BookTab => t.kind === "book")
      .map((t) => t.copy)
      .sort();
    expect(copies).toEqual([1, 2]);
  });
  it("moves a tab to a new pane on the right edge and removes the emptied source", () => {
    const { ws, id } = twoPanes();
    const [left, right] = paneIds(ws);
    const tabId = tabsOf(ws, left)[0].id;
    const out = dropItem(ws, { tabId }, { paneId: right, zone: "right" }, id);
    expect(paneIds(out)).toHaveLength(2);
    expect(out.panes[left]).toBeUndefined();
    expect(paneIds(out)[1]).not.toBe(right);
    expect(findTab(out, tabId)!.pane.id).toBe(paneIds(out)[1]);
  });
  it("is a no-op when a pane's only tab is dropped on its own left edge", () => {
    const ws = openItem(emptyWorkspace(), book("b1"), { id: counter() });
    const pane = ws.focus!;
    const out = dropItem(ws, { tabId: tabsOf(ws, pane)[0].id }, { paneId: pane, zone: "left" });
    expect(out).toEqual(ws);
  });
  it("moves a tab into another pane with zone tab", () => {
    const { ws, id } = twoPanes();
    const [left, right] = paneIds(ws);
    const tabId = tabsOf(ws, left)[0].id;
    const out = dropItem(ws, { tabId }, { paneId: right, zone: "tab" }, id);
    expect(paneIds(out)).toEqual([right]);
    expect(out.panes[right].tabs.map((t) => t.id)).toContain(tabId);
    expect(out.panes[right].active).toBe(tabId);
  });
  it("creates the first pane on { empty: true }", () => {
    const out = dropItem(emptyWorkspace(), book("b1"), { empty: true }, counter());
    expect(paneIds(out)).toHaveLength(1);
    expect(out.focus).toBe(paneIds(out)[0]);
  });
});

describe("closing", () => {
  it("closeTab on the last tab removes the pane and moves focus", () => {
    const { ws } = twoPanes();
    const [left, right] = paneIds(ws);
    const out = closeTab(focusPane(ws, right), tabsOf(ws, right)[0].id);
    expect(paneIds(out)).toEqual([left]);
    expect(out.focus).toBe(left);
  });
  it("closing every pane empties the workspace", () => {
    const { ws } = twoPanes();
    let out = ws;
    for (const p of paneIds(ws)) out = closePane(out, p);
    expect(out.root).toBeNull();
    expect(out.focus).toBeNull();
    expect(out.target).toBeNull();
  });
  it("closeTab keeps other tabs and activates a neighbour", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = openItem(ws, book("b2"), { id });
    const pane = ws.focus!;
    const [first, second] = tabsOf(ws, pane);
    ws = closeTab(ws, second.id);
    expect(ws.panes[pane].active).toBe(first.id);
  });
});

describe("target", () => {
  it("is the note pane, and moves to the first note pane when it closes", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = dropItem(ws, note("n1"), { paneId: ws.focus!, zone: "right" }, id);
    ws = dropItem(ws, note("n2"), { paneId: paneIds(ws)[1], zone: "right" }, id);
    const [, n1Pane, n2Pane] = paneIds(ws);
    ws = setTarget(ws, n2Pane);
    expect(ws.target).toBe(n2Pane);
    ws = closePane(ws, n2Pane);
    expect(ws.target).toBe(n1Pane);
    ws = closePane(ws, n1Pane);
    expect(ws.target).toBeNull();
  });
  it("ignores setTarget on a book pane", () => {
    const { ws } = twoPanes();
    const [left, right] = paneIds(ws);
    expect(ws.target).toBe(right);
    expect(setTarget(ws, left).target).toBe(right);
  });
  it("targetNote returns the target pane's note tab", () => {
    const { ws } = twoPanes();
    expect(targetNote(ws)!.tab.pageId).toBe("n1");
  });
});

describe("splitActive and moveToOtherPane", () => {
  it("copies a book tab to a new pane on the right with copy 2", () => {
    const id = counter();
    const ws0 = openItem(emptyWorkspace(), book("b1", { page: 4 }), { id });
    const pane = ws0.focus!;
    const ws = splitActive(ws0, pane, "right", id);
    expect(paneIds(ws)).toHaveLength(2);
    expect(paneIds(ws)[0]).toBe(pane);
    const copy = activeTab(ws.panes[paneIds(ws)[1]]) as BookTab;
    expect([copy.copy, copy.page]).toEqual([2, 4]);
    expect(tabsOf(ws, pane)).toHaveLength(1);
  });
  it("moves a note tab, and does nothing for a lone note tab", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), note("n1"), { id });
    const pane = ws.focus!;
    expect(splitActive(ws, pane, "right", id)).toEqual(ws);
    ws = openItem(ws, note("n2"), { id });
    const out = splitActive(ws, pane, "right", id);
    expect(paneIds(out)).toHaveLength(2);
    expect(tabsOf(out, pane)).toHaveLength(1);
  });
  it("moveToOtherPane wraps around", () => {
    const { ws, id } = twoPanes();
    const [left, right] = paneIds(ws);
    const noteTab = tabsOf(ws, right)[0];
    // add a second tab to the right pane so it survives, then move the note tab to the left
    const withExtra = openItem(focusPane(ws, right), note("n2"), { id });
    const out = moveToOtherPane(withExtra, noteTab.id, id);
    expect(findTab(out, noteTab.id)!.pane.id).toBe(left);
    const back = moveToOtherPane(out, noteTab.id, id);
    expect(findTab(back, noteTab.id)!.pane.id).toBe(right);
  });
  it("moveToOtherPane splits right when there is one pane, no-op for a lone tab", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    const only = tabsOf(ws, ws.focus!)[0].id;
    expect(moveToOtherPane(ws, only, id)).toEqual(ws);
    ws = openItem(ws, book("b2"), { id });
    const out = moveToOtherPane(ws, tabsOf(ws, ws.focus!)[1].id, id);
    expect(paneIds(out)).toHaveLength(2);
  });
});

describe("selectors", () => {
  it("libraryTab returns the focused book tab, then lastBook when a note pane is focused", () => {
    const { ws } = twoPanes();
    const [left, right] = paneIds(ws);
    const bookTabId = tabsOf(ws, left)[0].id;
    expect(libraryTab(focusPane(ws, left))!.id).toBe(bookTabId);
    const onNote = focusPane(focusPane(ws, left), right);
    expect(onNote.lastBook).toBe(bookTabId);
    expect(libraryTab(onNote)!.id).toBe(bookTabId);
  });
  it("libraryTab falls back to the first book tab, null with none", () => {
    expect(libraryTab(emptyWorkspace())).toBeNull();
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = { ...ws, lastBook: null };
    ws = openItem(ws, note("n1"), { id, paneId: ws.focus! });
    ws = { ...ws, lastBook: null };
    expect(libraryTab(ws)!.kind).toBe("book");
  });
  it("findBookTab prefers the focused pane's active tab", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = openItem(ws, book("b1"), { id, duplicate: true });
    const focusedTab = activeTab(ws.panes[ws.focus!]);
    expect(findBookTab(ws, "b1")!.tab.id).toBe(focusedTab.id);
    expect(findBookTab(ws, "nope")).toBeNull();
  });
  it("noteTabFor finds a note by page id", () => {
    const { ws } = twoPanes();
    expect(noteTabFor(ws, "n1")!.tab.pageId).toBe("n1");
    expect(noteTabFor(ws, "zzz")).toBeNull();
  });
});

describe("lastBook tracking", () => {
  it("is set on openItem of a book", () => {
    const ws = openItem(emptyWorkspace(), book("b1"), { id: counter() });
    expect(ws.lastBook).toBe(activeTab(ws.panes[ws.focus!]).id);
  });
  it("survives focusing a note pane", () => {
    const { ws } = twoPanes();
    const [left, right] = paneIds(ws);
    const bookTabId = tabsOf(ws, left)[0].id;
    const out = focusPane(focusPane(ws, left), right);
    expect(out.lastBook).toBe(bookTabId);
  });
  it("follows activateTab and dropItem", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = openItem(ws, book("b2"), { id });
    const pane = ws.focus!;
    const [t1, t2] = tabsOf(ws, pane);
    expect(ws.lastBook).toBe(t2.id);
    ws = activateTab(ws, pane, t1.id);
    expect(ws.lastBook).toBe(t1.id);
    ws = dropItem(ws, book("b3"), { paneId: pane, zone: "tab" }, id);
    expect(ws.lastBook).toBe(activeTab(ws.panes[pane]).id);
  });
  it("is nulled when its tab is closed", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = closeTab(ws, ws.lastBook!);
    expect(ws.lastBook).toBeNull();
  });
});

describe("dropMissing and setters", () => {
  it("removes unknown books and notes and drops emptied panes", () => {
    const { ws } = twoPanes();
    const keepBook = dropMissing(ws, { bookIds: new Set(["b1"]), pageIds: new Set() });
    expect(paneIds(keepBook)).toHaveLength(1);
    expect(allTabs(keepBook)[0].kind).toBe("book");
    const none = dropMissing(ws, { bookIds: new Set(), pageIds: new Set() });
    expect(none.root).toBeNull();
    expect(none.lastBook).toBeNull();
  });
  it("setPage clamps to at least 1", () => {
    const ws = openItem(emptyWorkspace(), book("b1"), { id: counter() });
    const tabId = ws.lastBook!;
    expect((findTab(setPage(ws, tabId, -3), tabId)!.tab as BookTab).page).toBe(1);
    expect((findTab(setPage(ws, tabId, 7), tabId)!.tab as BookTab).page).toBe(7);
  });
  it("setZoom, setRail and setSearch only touch the named tab", () => {
    const id = counter();
    let ws = openItem(emptyWorkspace(), book("b1"), { id });
    ws = openItem(ws, book("b2"), { id });
    const [t1, t2] = tabsOf(ws, ws.focus!);
    ws = setZoom(ws, t1.id, 2);
    ws = setRail(ws, t1.id, "toc");
    ws = setSearch(ws, t1.id, "needle");
    const a = findTab(ws, t1.id)!.tab as BookTab;
    const b = findTab(ws, t2.id)!.tab as BookTab;
    expect([a.zoom, a.rail, a.search]).toEqual([2, "toc", "needle"]);
    expect([b.zoom, b.rail, b.search]).toEqual([1, "off", ""]);
  });
  it("resizeSplit changes the root sizes", () => {
    const { ws } = twoPanes();
    const out = resizeSplit(ws, [], 0, 0.25);
    if (out.root?.t !== "split") throw new Error("expected split");
    expect(out.root.sizes[0]).toBeCloseTo(1.5, 10);
  });
});

describe("normalize", () => {
  it("repairs focus, target and drops dangling tree panes", () => {
    const { ws } = twoPanes();
    const broken: Workspace = { ...ws, focus: "ghost", target: "ghost" };
    const out = normalize(broken);
    expect(paneIds(out)).toContain(out.focus);
    expect(out.target).toBe(paneIds(ws)[1]);
    const missingPane: Workspace = { ...ws, panes: { [paneIds(ws)[0]]: ws.panes[paneIds(ws)[0]] } };
    expect(paneIds(normalize(missingPane))).toEqual([paneIds(ws)[0]]);
  });
});

describe("clipTargetOrMessage", () => {
  const NONE = "No note pane is open to receive the clip. Drag a note in first.";
  it("reports the not-open message when no note pane exists", () => {
    const { ws } = twoPanes();
    const bookOnly = closePane(ws, paneIds(ws)[1]);
    expect(clipTargetOrMessage(bookOnly)).toEqual({ ok: false, message: NONE });
    expect(clipTargetOrMessage(emptyWorkspace())).toEqual({ ok: false, message: NONE });
  });
  it("returns the target pane id", () => {
    const { ws } = twoPanes();
    const r = clipTargetOrMessage(ws);
    expect(r).toEqual({ ok: true, paneId: ws.target });
  });
  it("falls to the remaining note pane after the target pane closed", () => {
    const { ws, id } = twoPanes();
    const withSecond = dropItem(ws, note("n2"), { paneId: paneIds(ws)[1], zone: "right" }, id);
    const first = withSecond.target as string;
    const closed = closePane(withSecond, first);
    const r = clipTargetOrMessage(closed);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.paneId).not.toBe(first);
  });
});
