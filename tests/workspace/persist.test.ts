import { describe, expect, it } from "vitest";
import {
  WORKSPACE_KEY,
  defaultWorkspace,
  loadWorkspace,
  parseWorkspace,
  saveWorkspace,
  serializeWorkspace,
} from "../../src/workspace/persist";
import { emptyWorkspace, type Workspace } from "../../src/workspace/model";
import type { KeyValueStore } from "../../src/core/recent";

function memStore(init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

function three(): Workspace {
  return {
    root: {
      t: "split",
      dir: "row",
      sizes: [2, 1],
      kids: [
        { t: "pane", id: "p1" },
        {
          t: "split",
          dir: "col",
          sizes: [1, 1],
          kids: [
            { t: "pane", id: "p2" },
            { t: "pane", id: "p3" },
          ],
        },
      ],
    },
    panes: {
      p1: {
        id: "p1",
        active: "t1",
        tabs: [{ kind: "book", id: "t1", bookId: "b1", page: 3, zoom: 0, rail: "toc", copy: 1, search: "alpha" }],
      },
      p2: { id: "p2", active: "t2", tabs: [{ kind: "note", id: "t2", pageId: "n1", zoom: 1.5 }] },
      p3: { id: "p3", active: "t4", tabs: [
        { kind: "note", id: "t3", pageId: "n2", zoom: 1 },
        { kind: "note", id: "t4", pageId: "n3", zoom: 1 },
      ] },
    },
    focus: "p2",
    target: "p3",
    lastBook: "t1",
  };
}

const wsRaw = (over: Record<string, unknown>) => ({ ...(serializeWorkspace(three()) as object), ...over });

describe("parseWorkspace", () => {
  it("round-trips a three-pane workspace", () => {
    const ws = three();
    const back = parseWorkspace(JSON.parse(JSON.stringify(serializeWorkspace(ws))));
    expect(back).toEqual(ws);
  });

  it("rejects junk", () => {
    for (const bad of [null, "x", [], { v: 2 }, 5, undefined]) expect(parseWorkspace(bad)).toBeNull();
  });

  it("rejects a tree naming a pane missing from panes", () => {
    const raw = serializeWorkspace(three()) as { panes: Record<string, unknown> };
    delete raw.panes.p3;
    expect(parseWorkspace(raw)).toBeNull();
  });

  it("clamps page and zoom, and defaults search to a string", () => {
    const raw = serializeWorkspace(three()) as any;
    raw.panes.p1.tabs[0].page = -4;
    raw.panes.p1.tabs[0].zoom = 99;
    raw.panes.p1.tabs[0].search = 7;
    raw.panes.p2.tabs[0].zoom = 99;
    const ws = parseWorkspace(raw)!;
    const book = ws.panes.p1.tabs[0] as any;
    expect(book.page).toBe(1);
    expect(book.zoom).toBe(4);
    expect(book.search).toBe("");
    expect(ws.panes.p2.tabs[0].zoom).toBe(2.2);
  });

  it("drops unknown tab kinds and empty ids", () => {
    const raw = serializeWorkspace(three()) as any;
    raw.panes.p3.tabs.push({ kind: "ink", id: "t9" }, { kind: "note", id: "", pageId: "n9", zoom: 1 });
    const ws = parseWorkspace(raw)!;
    expect(ws.panes.p3.tabs.map((t) => t.id)).toEqual(["t3", "t4"]);
  });

  it("keeps only the first of two note tabs for one page", () => {
    const raw = serializeWorkspace(three()) as any;
    raw.panes.p3.tabs.push({ kind: "note", id: "t8", pageId: "n1", zoom: 1 });
    const ws = parseWorkspace(raw)!;
    expect(ws.panes.p2.tabs.map((t) => t.id)).toEqual(["t2"]);
    expect(ws.panes.p3.tabs.map((t) => t.id)).toEqual(["t3", "t4"]);
  });

  it("removes a pane left empty and repairs focus", () => {
    const raw = serializeWorkspace(three()) as any;
    raw.panes.p2.tabs = [{ kind: "ink", id: "x" }];
    const ws = parseWorkspace(raw)!;
    expect(Object.keys(ws.panes).sort()).toEqual(["p1", "p3"]);
    expect(ws.focus).toBe("p1");
  });

  it("returns null when nothing usable remains and never throws", () => {
    const raw = serializeWorkspace(three()) as any;
    for (const p of Object.values<any>(raw.panes)) p.tabs = [];
    expect(parseWorkspace(raw)).toBeNull();
    expect(parseWorkspace(wsRaw({ root: { t: "split", kids: 3 } }))).toBeNull();
    expect(parseWorkspace(wsRaw({ panes: null }))).toBeNull();
  });
});

describe("loadWorkspace / saveWorkspace", () => {
  it("returns null for corrupt JSON and for unknown folder", () => {
    expect(loadWorkspace(memStore({ [WORKSPACE_KEY]: "{oops" }), "/a")).toBeNull();
    expect(loadWorkspace(memStore(), "/a")).toBeNull();
  });

  it("saves per folder and keeps other folders", () => {
    const store = memStore();
    saveWorkspace(store, "/a", three());
    saveWorkspace(store, "/b", emptyWorkspace());
    saveWorkspace(store, "/b", three());
    expect(loadWorkspace(store, "/a")).toEqual(three());
    expect(loadWorkspace(store, "/b")).toEqual(three());
  });

  it("swallows a throwing store", () => {
    const store: KeyValueStore = {
      getItem: () => {
        throw new Error("x");
      },
      setItem: () => {
        throw new Error("x");
      },
    };
    expect(() => saveWorkspace(store, "/a", three())).not.toThrow();
    expect(loadWorkspace(store, "/a")).toBeNull();
  });
});

describe("defaultWorkspace", () => {
  const mk = () => {
    let n = 0;
    return () => `id${++n}`;
  };
  const base = { zoomPdf: 1.25, zoomNotes: 0.9 };

  it("makes a row of book and notes with the active note active", () => {
    const ws = defaultWorkspace(
      { ...base, open: { bookId: "b1", pageIds: ["n1", "n2"], activePageId: "n2" }, firstBookId: "b9" },
      mk(),
    );
    expect(ws.root?.t).toBe("split");
    if (ws.root?.t === "split") expect(ws.root.dir).toBe("row");
    const panes = Object.values(ws.panes);
    expect(panes).toHaveLength(2);
    const book = panes.find((p) => p.tabs[0].kind === "book")!;
    const notes = panes.find((p) => p.tabs[0].kind === "note")!;
    expect(book.tabs[0]).toMatchObject({ bookId: "b1", page: 1, zoom: 1.25, search: "" });
    expect(notes.tabs.map((t) => t.kind === "note" && t.pageId)).toEqual(["n1", "n2"]);
    expect(notes.tabs.every((t) => t.zoom === 0.9)).toBe(true);
    expect(notes.active).toBe(notes.tabs[1].id);
    expect(ws.target).toBe(notes.id);
    expect(ws.lastBook).toBe(book.tabs[0].id);
  });

  it("uses firstBookId when open has no book", () => {
    const ws = defaultWorkspace(
      { ...base, open: { bookId: null, pageIds: [], activePageId: null }, firstBookId: "b9" },
      mk(),
    );
    const panes = Object.values(ws.panes);
    expect(panes).toHaveLength(1);
    expect(panes[0].tabs[0]).toMatchObject({ kind: "book", bookId: "b9" });
  });

  it("makes one note pane for notes only", () => {
    const ws = defaultWorkspace(
      { ...base, open: { bookId: null, pageIds: ["n1"], activePageId: null }, firstBookId: null },
      mk(),
    );
    expect(ws.root?.t).toBe("pane");
    expect(Object.values(ws.panes)[0].tabs).toHaveLength(1);
  });

  it("is empty for nothing", () => {
    expect(defaultWorkspace({ ...base, open: null, firstBookId: null }, mk())).toEqual(emptyWorkspace());
  });
});
