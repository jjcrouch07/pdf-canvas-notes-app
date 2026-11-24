import { describe, expect, it } from "vitest";
import { emptyNotebook } from "../../src/core/notebook";
import { deleteNote } from "../../src/core/notebookOps";
import type { NotebookData } from "../../src/core/types";
import { dropMissing, emptyWorkspace, openItem } from "../../src/workspace/model";

const page = (id: string, parentId?: string) => ({ id, title: id, created: 1, doc: { type: "doc" }, ...(parentId ? { parentId } : {}) });

describe("tabs after deleteNote", () => {
  it("no tab references a deleted parent or its sub-note", () => {
    const data: NotebookData = {
      ...emptyNotebook(),
      order: ["P", "P1", "Q"],
      pages: { P: page("P"), P1: page("P1", "P"), Q: page("Q") },
    };
    let ws = openItem(emptyWorkspace(), { kind: "note", pageId: "P" });
    ws = openItem(ws, { kind: "note", pageId: "P1" });
    ws = openItem(ws, { kind: "note", pageId: "Q" });
    const result = deleteNote(data, "P");
    const after = dropMissing(ws, { bookIds: new Set(), pageIds: new Set(Object.keys(result.data.pages)) });
    const tabs = Object.values(after.panes).flatMap((p) => p.tabs);
    const refs = tabs.flatMap((t) => (t.kind === "note" ? [t.pageId] : []));
    expect(refs).toEqual(["Q"]);
    for (const id of result.removed) expect(refs).not.toContain(id);
  });
});
