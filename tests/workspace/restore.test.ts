import { describe, expect, it } from "vitest";
import { parseWorkspace, restoreWorkspace, serializeWorkspace } from "../../src/workspace/persist";
import { leaves } from "../../src/workspace/tree";
import type { NotebookData } from "../../src/core/types";
import type { Workspace } from "../../src/workspace/model";

const data = (bookIds: string[], pageIds: string[]): NotebookData =>
  ({
    books: bookIds.map((id) => ({ id, title: id, file: `${id}.pdf` })),
    order: [],
    removedFiles: [],
    pages: Object.fromEntries(pageIds.map((id) => [id, { id, title: id, doc: null }])),
    highlights: [],
  }) as unknown as NotebookData;

let n = 0;
const ids = () => `i${++n}`;
const z = { zoomPdf: 1, zoomNotes: 1 };

function saved(): Workspace {
  return {
    root: { t: "split", dir: "row", sizes: [1, 1], kids: [{ t: "pane", id: "pa" }, { t: "pane", id: "pb" }] },
    panes: {
      pa: { id: "pa", tabs: [{ kind: "book", id: "t1", bookId: "bk1", page: 3, zoom: 1, rail: "off", copy: 1, search: "" }, { kind: "book", id: "t2", bookId: "ghost", page: 1, zoom: 1, rail: "off", copy: 1, search: "" }], active: "t2" },
      pb: { id: "pb", tabs: [{ kind: "note", id: "t3", pageId: "gone", zoom: 1 }], active: "t3" },
    },
    focus: "pb",
    target: "pb",
    lastBook: "t2",
  };
}

describe("restoreWorkspace", () => {
  it("drops deleted notes, unknown books and empty panes from a saved workspace", () => {
    const ws = restoreWorkspace({ saved: saved(), open: null, data: data(["bk1"], []), ...z }, ids);
    expect(leaves(ws.root!)).toEqual(["pa"]);
    expect(ws.panes.pa.tabs.map((t) => t.id)).toEqual(["t1"]);
    expect(ws.panes.pa.active).toBe("t1");
  });
  it("gives the default (book pane beside note pane) when only an open state exists", () => {
    const ws = restoreWorkspace({ saved: null, open: { bookId: "bk1", pageIds: ["p1"], activePageId: "p1" }, data: data(["bk1"], ["p1"]), ...z }, ids);
    expect(leaves(ws.root!)).toHaveLength(2);
  });
  it("gives one book pane for one book and nothing else saved", () => {
    const ws = restoreWorkspace({ saved: null, open: null, data: data(["bk1"], []), ...z }, ids);
    const l = leaves(ws.root!);
    expect(l).toHaveLength(1);
    expect(ws.panes[l[0]].tabs[0]).toMatchObject({ kind: "book", bookId: "bk1" });
  });
  it("treats garbage (null from loadWorkspace) like no saved workspace", () => {
    const ws = restoreWorkspace({ saved: parseWorkspace({ v: 9 }), open: null, data: data(["bk1"], []), ...z }, ids);
    expect(leaves(ws.root!)).toHaveLength(1);
  });
  it("returns an empty workspace when every saved tab was dropped", () => {
    const ws = restoreWorkspace({ saved: saved(), open: null, data: data([], []), ...z }, ids);
    expect(ws.root).toBeNull();
    expect(Object.keys(ws.panes)).toHaveLength(0);
  });
});

describe("parseWorkspace hardening", () => {
  it("rejects a pane id of __proto__", () => {
    const raw = JSON.parse(
      '{"v":1,"root":{"t":"pane","id":"__proto__"},"panes":{"__proto__":{"id":"__proto__","tabs":[],"active":""}},"focus":null,"target":null,"lastBook":null}',
    );
    expect(parseWorkspace(raw)).toBeNull();
  });
  it("collapses a split with one child to that child", () => {
    const ws = serializeWorkspace(saved()) as Record<string, unknown>;
    const raw = { ...ws, root: { t: "split", dir: "row", sizes: [1], kids: [{ t: "pane", id: "pa" }] }, panes: { pa: (ws.panes as Record<string, unknown>).pa } };
    const out = parseWorkspace(raw);
    expect(out?.root).toEqual({ t: "pane", id: "pa" });
  });
});
