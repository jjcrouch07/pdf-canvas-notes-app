import { newId } from "../core/highlight";
import {
  leaves,
  removePane,
  resizeAt,
  splitPane,
  type LayoutNode,
  type Zone,
} from "./tree";

export interface BookTab {
  kind: "book";
  id: string;
  bookId: string;
  page: number;
  zoom: number;
  rail: "off" | "pages" | "toc" | "marks";
  copy: number;
  /** The tab's search text, kept so a background tab rebuilt from model state restores it. */
  search: string;
}
export interface NoteTab {
  kind: "note";
  id: string;
  pageId: string;
  zoom: number;
}
export type Tab = BookTab | NoteTab;
export interface Pane {
  id: string;
  tabs: Tab[];
  active: string;
}
export interface Workspace {
  root: LayoutNode | null;
  panes: Record<string, Pane>;
  focus: string | null;
  /** Clip-target pane id. */
  target: string | null;
  /** Id of the last focused or activated book tab. */
  lastBook: string | null;
}
export type Item =
  | { kind: "book"; bookId: string; page?: number; zoom?: number }
  | { kind: "note"; pageId: string; zoom?: number };
export type Dest = { paneId: string; zone: "tab" | Zone } | { empty: true };
type IdFn = () => string;

export function emptyWorkspace(): Workspace {
  return { root: null, panes: {}, focus: null, target: null, lastBook: null };
}

// ---- selectors ----

export function activeTab(pane: Pane): Tab {
  return pane.tabs.find((t) => t.id === pane.active) ?? pane.tabs[0];
}

function orderedPanes(ws: Workspace): Pane[] {
  return leaves(ws.root)
    .map((id) => ws.panes[id])
    .filter((p): p is Pane => !!p);
}

export function findTab(ws: Workspace, tabId: string): { pane: Pane; tab: Tab } | null {
  for (const pane of orderedPanes(ws)) {
    const tab = pane.tabs.find((t) => t.id === tabId);
    if (tab) return { pane, tab };
  }
  return null;
}

export function noteTabFor(
  ws: Workspace,
  pageId: string,
): { pane: Pane; tab: NoteTab } | null {
  for (const pane of orderedPanes(ws)) {
    for (const tab of pane.tabs) {
      if (tab.kind === "note" && tab.pageId === pageId) return { pane, tab };
    }
  }
  return null;
}

export function findBookTab(
  ws: Workspace,
  bookId: string,
): { pane: Pane; tab: BookTab } | null {
  const panes = orderedPanes(ws);
  const isIt = (t: Tab): t is BookTab => t.kind === "book" && t.bookId === bookId;
  const focused = ws.focus ? ws.panes[ws.focus] : undefined;
  if (focused) {
    const t = activeTab(focused);
    if (isIt(t)) return { pane: focused, tab: t };
  }
  for (const pane of panes) {
    const t = activeTab(pane);
    if (isIt(t)) return { pane, tab: t };
  }
  for (const pane of panes) {
    const t = pane.tabs.find(isIt);
    if (t) return { pane, tab: t };
  }
  return null;
}

export function libraryTab(ws: Workspace): BookTab | null {
  const focused = ws.focus ? ws.panes[ws.focus] : undefined;
  if (focused) {
    const t = activeTab(focused);
    if (t.kind === "book") return t;
  }
  if (ws.lastBook) {
    const found = findTab(ws, ws.lastBook);
    if (found && found.tab.kind === "book") return found.tab;
  }
  for (const pane of orderedPanes(ws)) {
    const t = pane.tabs.find((x): x is BookTab => x.kind === "book");
    if (t) return t;
  }
  return null;
}

export function targetNote(ws: Workspace): { pane: Pane; tab: NoteTab } | null {
  const pane = ws.target ? ws.panes[ws.target] : undefined;
  if (!pane) return null;
  const tab = activeTab(pane);
  return tab.kind === "note" ? { pane, tab } : null;
}

export const NO_CLIP_TARGET = "No note pane is open to receive the clip. Drag a note in first.";

/** Where a clip goes: the target pane when it shows a note, otherwise the reason there is nowhere to put it. */
export function clipTargetOrMessage(ws: Workspace): { ok: true; paneId: string } | { ok: false; message: string } {
  const t = targetNote(ws);
  return t ? { ok: true, paneId: t.pane.id } : { ok: false, message: NO_CLIP_TARGET };
}

// ---- normalize ----

export function normalize(ws: Workspace): Workspace {
  let root = ws.root;
  const panes: Record<string, Pane> = {};
  for (const id of leaves(root)) {
    const pane = ws.panes[id];
    if (!pane || pane.tabs.length === 0) {
      root = root ? removePane(root, id) : null;
      continue;
    }
    const active = pane.tabs.some((t) => t.id === pane.active) ? pane.active : pane.tabs[0].id;
    panes[id] = active === pane.active ? pane : { ...pane, active };
  }
  const order = leaves(root);
  const focus = ws.focus && panes[ws.focus] ? ws.focus : (order[0] ?? null);
  let target: string | null = null;
  if (ws.target && panes[ws.target] && activeTab(panes[ws.target]).kind === "note") {
    target = ws.target;
  } else {
    target = order.find((id) => activeTab(panes[id]).kind === "note") ?? null;
  }
  const bookExists =
    ws.lastBook !== null &&
    order.some((id) => panes[id].tabs.some((t) => t.kind === "book" && t.id === ws.lastBook));
  return { root, panes, focus, target, lastBook: bookExists ? ws.lastBook : null };
}

/** Records the focused pane's active tab as lastBook when it is a book tab. */
function trackBook(ws: Workspace): Workspace {
  const pane = ws.focus ? ws.panes[ws.focus] : undefined;
  if (!pane) return ws;
  const t = activeTab(pane);
  return t.kind === "book" && ws.lastBook !== t.id ? { ...ws, lastBook: t.id } : ws;
}

function finish(ws: Workspace): Workspace {
  return trackBook(normalize(ws));
}

// ---- helpers ----

function lowestFreeCopy(ws: Workspace, bookId: string): number {
  const used = new Set<number>();
  for (const pane of Object.values(ws.panes)) {
    for (const t of pane.tabs) if (t.kind === "book" && t.bookId === bookId) used.add(t.copy);
  }
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

function makeTab(ws: Workspace, item: Item, id: IdFn): Tab {
  if (item.kind === "book") {
    return {
      kind: "book",
      id: id(),
      bookId: item.bookId,
      page: Math.max(1, item.page ?? 1),
      zoom: item.zoom ?? 1,
      rail: "off",
      copy: lowestFreeCopy(ws, item.bookId),
      search: "",
    };
  }
  return { kind: "note", id: id(), pageId: item.pageId, zoom: item.zoom ?? 1 };
}

function addTabTo(ws: Workspace, paneId: string, tab: Tab): Workspace {
  const pane = ws.panes[paneId];
  return {
    ...ws,
    panes: { ...ws.panes, [paneId]: { ...pane, tabs: [...pane.tabs, tab], active: tab.id } },
    focus: paneId,
  };
}

function firstPaneWith(ws: Workspace, tab: Tab, id: IdFn): Workspace {
  const paneId = id();
  return {
    ...ws,
    root: { t: "pane", id: paneId },
    panes: { [paneId]: { id: paneId, tabs: [tab], active: tab.id } },
    focus: paneId,
  };
}

function splitWith(ws: Workspace, targetId: string, zone: Zone, tab: Tab, id: IdFn): Workspace {
  if (!ws.root || !ws.panes[targetId]) return ws;
  const paneId = id();
  return {
    ...ws,
    root: splitPane(ws.root, targetId, zone, paneId),
    panes: { ...ws.panes, [paneId]: { id: paneId, tabs: [tab], active: tab.id } },
    focus: paneId,
  };
}

function withoutTab(ws: Workspace, tabId: string): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  const { pane } = found;
  const idx = pane.tabs.findIndex((t) => t.id === tabId);
  const tabs = pane.tabs.filter((t) => t.id !== tabId);
  let active = pane.active;
  if (active === tabId) active = (tabs[Math.min(idx, tabs.length - 1)] ?? { id: "" }).id;
  return { ...ws, panes: { ...ws.panes, [pane.id]: { ...pane, tabs, active } } };
}

function pickPane(ws: Workspace, paneId?: string): string | null {
  if (paneId && ws.panes[paneId]) return paneId;
  if (ws.focus && ws.panes[ws.focus]) return ws.focus;
  return leaves(ws.root)[0] ?? null;
}

function focusTab(ws: Workspace, paneId: string, tabId: string): Workspace {
  const pane = ws.panes[paneId];
  return { ...ws, panes: { ...ws.panes, [paneId]: { ...pane, active: tabId } }, focus: paneId };
}

// ---- operations ----

export function openItem(
  ws: Workspace,
  item: Item,
  opts: { paneId?: string; duplicate?: boolean; id?: IdFn } = {},
): Workspace {
  const id = opts.id ?? newId;
  if (item.kind === "note") {
    const open = noteTabFor(ws, item.pageId);
    if (open) return finish(focusTab(ws, open.pane.id, open.tab.id));
  }
  const paneId = pickPane(ws, opts.paneId);
  if (!paneId) return finish(firstPaneWith(ws, makeTab(ws, item, id), id));
  if (item.kind === "book" && !opts.duplicate) {
    const existing = ws.panes[paneId].tabs.find(
      (t): t is BookTab => t.kind === "book" && t.bookId === item.bookId,
    );
    if (existing) {
      let next = focusTab(ws, paneId, existing.id);
      if (item.page !== undefined) next = setPage(next, existing.id, item.page);
      return finish(next);
    }
  }
  return finish(addTabTo(ws, paneId, makeTab(ws, item, id)));
}

export function dropItem(
  ws: Workspace,
  what: Item | { tabId: string },
  dest: Dest,
  id: IdFn = newId,
): Workspace {
  if ("tabId" in what) {
    const found = findTab(ws, what.tabId);
    if (!found || "empty" in dest) return ws;
    const target = ws.panes[dest.paneId];
    if (!target) return ws;
    const { pane: source, tab } = found;
    if (dest.zone === "tab") {
      if (source.id === target.id) return finish(focusTab(ws, source.id, tab.id));
      return finish(addTabTo(withoutTab(ws, tab.id), target.id, tab));
    }
    if (source.id === target.id && source.tabs.length === 1) return ws;
    return finish(splitWith(withoutTab(ws, tab.id), target.id, dest.zone, tab, id));
  }
  if (what.kind === "note") {
    const open = noteTabFor(ws, what.pageId);
    if (open) return finish(focusTab(ws, open.pane.id, open.tab.id));
  }
  const tab = makeTab(ws, what, id);
  if ("empty" in dest) {
    return ws.root ? ws : finish(firstPaneWith(ws, tab, id));
  }
  if (!ws.panes[dest.paneId]) return ws;
  if (dest.zone === "tab") return finish(addTabTo(ws, dest.paneId, tab));
  return finish(splitWith(ws, dest.paneId, dest.zone, tab, id));
}

export function closeTab(ws: Workspace, tabId: string): Workspace {
  return finish(withoutTab(ws, tabId));
}

export function closePane(ws: Workspace, paneId: string): Workspace {
  if (!ws.panes[paneId]) return ws;
  const panes = { ...ws.panes };
  delete panes[paneId];
  return finish({ ...ws, panes, root: ws.root ? removePane(ws.root, paneId) : null });
}

export function activateTab(ws: Workspace, paneId: string, tabId: string): Workspace {
  const pane = ws.panes[paneId];
  if (!pane || !pane.tabs.some((t) => t.id === tabId)) return ws;
  return finish(focusTab(ws, paneId, tabId));
}

export function focusPane(ws: Workspace, paneId: string): Workspace {
  if (!ws.panes[paneId]) return ws;
  return finish({ ...ws, focus: paneId });
}

export function setTarget(ws: Workspace, paneId: string): Workspace {
  const pane = ws.panes[paneId];
  if (!pane || activeTab(pane).kind !== "note") return ws;
  return finish({ ...ws, target: paneId });
}

export function splitActive(
  ws: Workspace,
  paneId: string,
  zone: Zone,
  id: IdFn = newId,
): Workspace {
  const pane = ws.panes[paneId];
  if (!pane) return ws;
  const tab = activeTab(pane);
  if (tab.kind === "book") {
    const copy: BookTab = { ...tab, id: id(), copy: lowestFreeCopy(ws, tab.bookId) };
    return finish(splitWith(ws, paneId, zone, copy, id));
  }
  if (pane.tabs.length === 1) return ws;
  return dropItem(ws, { tabId: tab.id }, { paneId, zone }, id);
}

export function moveToOtherPane(ws: Workspace, tabId: string, id: IdFn = newId): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  const order = leaves(ws.root);
  if (order.length <= 1) {
    if (found.pane.tabs.length === 1) return ws;
    return dropItem(ws, { tabId }, { paneId: found.pane.id, zone: "right" }, id);
  }
  const next = order[(order.indexOf(found.pane.id) + 1) % order.length];
  return dropItem(ws, { tabId }, { paneId: next, zone: "tab" }, id);
}

function mapTab(ws: Workspace, tabId: string, fn: (t: Tab) => Tab): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  const { pane } = found;
  const tabs = pane.tabs.map((t) => (t.id === tabId ? fn(t) : t));
  if (tabs.every((t, i) => t === pane.tabs[i])) return ws;
  return { ...ws, panes: { ...ws.panes, [pane.id]: { ...pane, tabs } } };
}

export function setPage(ws: Workspace, tabId: string, page: number): Workspace {
  return mapTab(ws, tabId, (t) => (t.kind === "book" && t.page !== Math.max(1, page) ? { ...t, page: Math.max(1, page) } : t));
}
export function setZoom(ws: Workspace, tabId: string, zoom: number): Workspace {
  return mapTab(ws, tabId, (t) => ({ ...t, zoom }));
}
export function setRail(ws: Workspace, tabId: string, rail: BookTab["rail"]): Workspace {
  return mapTab(ws, tabId, (t) => (t.kind === "book" ? { ...t, rail } : t));
}
export function setSearch(ws: Workspace, tabId: string, search: string): Workspace {
  return mapTab(ws, tabId, (t) => (t.kind === "book" ? { ...t, search } : t));
}

export function resizeSplit(
  ws: Workspace,
  path: number[],
  index: number,
  delta: number,
): Workspace {
  if (!ws.root) return ws;
  return { ...ws, root: resizeAt(ws.root, path, index, delta) };
}

export function dropMissing(
  ws: Workspace,
  known: { bookIds: ReadonlySet<string>; pageIds: ReadonlySet<string> },
): Workspace {
  const panes: Record<string, Pane> = {};
  for (const [pid, pane] of Object.entries(ws.panes)) {
    const tabs = pane.tabs.filter((t) =>
      t.kind === "book" ? known.bookIds.has(t.bookId) : known.pageIds.has(t.pageId),
    );
    panes[pid] = { ...pane, tabs };
  }
  return normalize({ ...ws, panes });
}
