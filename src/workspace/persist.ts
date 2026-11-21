import { newId } from "../core/highlight";
import type { KeyValueStore, OpenState } from "../core/recent";
import {
  NOTES_ZOOM_MAX,
  NOTES_ZOOM_MIN,
  PDF_ZOOM_MAX,
  PDF_ZOOM_MIN,
} from "../layout/constants";
import { dropMissing, emptyWorkspace, normalize, type BookTab, type NoteTab, type Pane, type Tab, type Workspace } from "./model";
import type { NotebookData } from "../core/types";
import { leaves, type LayoutNode } from "./tree";

export const WORKSPACE_KEY = "pdfnotes.workspace";

const isObj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const nonEmpty = (x: unknown): x is string => typeof x === "string" && x !== "";
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

function bookZoom(x: unknown): number {
  const n = num(x);
  if (n === null) return 1;
  if (n <= 0) return 0; // 0 means "fit once"
  return Math.min(PDF_ZOOM_MAX, Math.max(PDF_ZOOM_MIN, n));
}
function noteZoom(x: unknown): number {
  const n = num(x);
  if (n === null) return 1;
  return Math.min(NOTES_ZOOM_MAX, Math.max(NOTES_ZOOM_MIN, n));
}

function parseNode(raw: unknown, seen: Set<string>, depth: number): LayoutNode | null {
  if (!isObj(raw) || depth > 64) return null;
  if (raw.t === "pane") {
    if (!nonEmpty(raw.id) || raw.id === "__proto__" || seen.has(raw.id)) return null;
    seen.add(raw.id);
    return { t: "pane", id: raw.id };
  }
  if (raw.t === "split") {
    if ((raw.dir !== "row" && raw.dir !== "col") || !Array.isArray(raw.kids) || raw.kids.length === 0) return null;
    const kids: LayoutNode[] = [];
    for (const k of raw.kids) {
      const node = parseNode(k, seen, depth + 1);
      if (!node) return null;
      kids.push(node);
    }
    if (kids.length === 1) return kids[0]; // a one-child split is just its child
    const rawSizes = Array.isArray(raw.sizes) ? raw.sizes : [];
    const sizes = kids.map((_, i) => {
      const n = num(rawSizes[i]);
      return n !== null && n > 0 ? n : 1;
    });
    return { t: "split", dir: raw.dir, kids, sizes };
  }
  return null;
}

function parseTab(raw: unknown): Tab | null {
  if (!isObj(raw) || !nonEmpty(raw.id)) return null;
  if (raw.kind === "book") {
    if (!nonEmpty(raw.bookId)) return null;
    const page = num(raw.page);
    const copy = num(raw.copy);
    return {
      kind: "book",
      id: raw.id,
      bookId: raw.bookId,
      page: page === null ? 1 : Math.max(1, Math.floor(page)),
      zoom: bookZoom(raw.zoom),
      rail: raw.rail === "pages" || raw.rail === "toc" || raw.rail === "marks" ? raw.rail : "off",
      copy: copy === null ? 1 : Math.max(1, Math.floor(copy)),
      search: typeof raw.search === "string" ? raw.search : "",
    };
  }
  if (raw.kind === "note") {
    if (!nonEmpty(raw.pageId)) return null;
    return { kind: "note", id: raw.id, pageId: raw.pageId, zoom: noteZoom(raw.zoom) };
  }
  return null;
}

export function parseWorkspace(raw: unknown): Workspace | null {
  try {
    if (!isObj(raw) || raw.v !== 1 || !isObj(raw.panes)) return null;
    const ids = new Set<string>();
    const root = parseNode(raw.root, ids, 0);
    if (!root) return null;
    const rawPanes = raw.panes;
    const keys = Object.keys(rawPanes);
    if (keys.length !== ids.size || !keys.every((k) => ids.has(k))) return null;

    const tabIds = new Set<string>();
    const pageIds = new Set<string>();
    const panes: Record<string, Pane> = {};
    for (const id of leaves(root)) {
      const rp = rawPanes[id];
      if (!isObj(rp) || !Array.isArray(rp.tabs)) return null;
      const tabs: Tab[] = [];
      for (const rt of rp.tabs) {
        const tab = parseTab(rt);
        if (!tab || tabIds.has(tab.id)) continue;
        if (tab.kind === "note") {
          if (pageIds.has(tab.pageId)) continue;
          pageIds.add(tab.pageId);
        }
        tabIds.add(tab.id);
        tabs.push(tab);
      }
      panes[id] = { id, tabs, active: typeof rp.active === "string" ? rp.active : "" };
    }
    const ws = normalize({
      root,
      panes,
      focus: typeof raw.focus === "string" ? raw.focus : null,
      target: typeof raw.target === "string" ? raw.target : null,
      lastBook: typeof raw.lastBook === "string" ? raw.lastBook : null,
    });
    return ws.root ? ws : null;
  } catch {
    return null;
  }
}

export function serializeWorkspace(ws: Workspace): unknown {
  return {
    v: 1,
    root: ws.root,
    panes: ws.panes,
    focus: ws.focus,
    target: ws.target,
    lastBook: ws.lastBook,
  };
}

function readAll(store: KeyValueStore): Record<string, unknown> {
  try {
    const raw = store.getItem(WORKSPACE_KEY);
    const v = raw === null ? null : (JSON.parse(raw) as unknown);
    return isObj(v) ? v : {};
  } catch {
    return {};
  }
}

export function loadWorkspace(store: KeyValueStore, folder: string): Workspace | null {
  return parseWorkspace(readAll(store)[folder]);
}

export function saveWorkspace(store: KeyValueStore, folder: string, ws: Workspace): void {
  try {
    store.setItem(WORKSPACE_KEY, JSON.stringify({ ...readAll(store), [folder]: serializeWorkspace(ws) }));
  } catch {
    /* storage full or blocked: the layout is a convenience */
  }
}

export function defaultWorkspace(
  input: { open: OpenState | null; firstBookId: string | null; zoomPdf: number; zoomNotes: number },
  id: () => string = newId,
): Workspace {
  const bookId = input.open?.bookId ?? input.firstBookId;
  const pageIds = [...new Set(input.open?.pageIds ?? [])];

  let bookPane: Pane | null = null;
  if (bookId) {
    const tab: BookTab = {
      kind: "book", id: id(), bookId, page: 1, zoom: input.zoomPdf, rail: "off", copy: 1, search: "",
    };
    bookPane = { id: id(), tabs: [tab], active: tab.id };
  }
  let notePane: Pane | null = null;
  if (pageIds.length > 0) {
    const tabs: NoteTab[] = pageIds.map((pageId) => ({ kind: "note", id: id(), pageId, zoom: input.zoomNotes }));
    const activeIdx = Math.max(0, pageIds.indexOf(input.open?.activePageId ?? ""));
    notePane = { id: id(), tabs, active: tabs[activeIdx].id };
  }

  if (!bookPane && !notePane) return emptyWorkspace();
  const shown = [bookPane, notePane].filter((p): p is Pane => !!p);
  const root: LayoutNode =
    shown.length === 1
      ? { t: "pane", id: shown[0].id }
      : { t: "split", dir: "row", sizes: [1, 1], kids: shown.map((p) => ({ t: "pane", id: p.id })) };
  return normalize({
    root,
    panes: Object.fromEntries(shown.map((p) => [p.id, p])),
    focus: (bookPane ?? notePane)!.id,
    target: notePane?.id ?? null,
    lastBook: bookPane ? bookPane.active : null,
  });
}

/** The workspace to show when a notebook opens: the saved one (or the default), minus anything that no longer exists. */
export function restoreWorkspace(
  input: { saved: Workspace | null; open: OpenState | null; data: NotebookData; zoomPdf: number; zoomNotes: number },
  id: () => string = newId,
): Workspace {
  const base =
    input.saved ??
    defaultWorkspace(
      { open: input.open, firstBookId: input.data.books[0]?.id ?? null, zoomPdf: input.zoomPdf, zoomNotes: input.zoomNotes },
      id,
    );
  return dropMissing(base, {
    bookIds: new Set(input.data.books.map((b) => b.id)),
    pageIds: new Set(Object.keys(input.data.pages)),
  });
}
