import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { TEXT_W_PX } from "../../src/ui/ribbon/rulerGeometry";
import { TABLE_MIME } from "../../src/editor/noteTable/clipboard";

Object.assign(globalThis, { ClipboardEvent: class extends Event {} });
(document as unknown as { elementFromPoint: () => null }).elementFromPoint = () => null;

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const para = (t: string): JSONContent => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const cell = (w: number, text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "noteCell", attrs: { w, ...attrs }, content: [para(text)] });
const row = (...c: JSONContent[]): JSONContent => ({ type: "noteRow", content: c });
const make = (content: JSONContent[]): Editor => {
  const host = document.createElement("div");
  document.body.append(host);
  return (editor = new Editor({ element: host, extensions: noteExtensions(), content: { type: "doc", content } }));
};
const cellOf = (e: Editor, text: string): number => {
  let at = -1;
  e.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === "noteCell" && n.textContent === text) at = pos; });
  return at;
};
const select = (e: Editor, a: string, b: string): void => { e.commands.setCellSelection(cellOf(e, a), cellOf(e, b)); };
const cellText = (e: Editor): string[] => { const out: string[] = []; e.state.doc.descendants((n) => { if (n.type.name === "noteCell") out.push(n.textContent); }); return out; };
const cellAttrs = (e: Editor): Record<string, unknown>[] => { const out: Record<string, unknown>[] = []; e.state.doc.descendants((n) => { if (n.type.name === "noteCell") out.push(n.attrs); }); return out; };

type Data = Record<string, string>;
/** Copy or cut through the real DOM event; returns what the handler put on the clipboard. */
const clip = (e: Editor, type: "copy" | "cut"): { data: Data; prevented: boolean } => {
  const data: Data = {};
  const ev = new Event(type, { cancelable: true, bubbles: true });
  Object.defineProperty(ev, "clipboardData", { value: { setData: (t: string, v: string) => { data[t] = v; }, getData: (t: string) => data[t] ?? "", clearData: () => undefined } });
  e.view.dom.dispatchEvent(ev);
  return { data, prevented: ev.defaultPrevented };
};
const paste = (e: Editor, data: Data): boolean => {
  const event = Object.assign(new Event("paste"), { clipboardData: { getData: (t: string) => data[t] ?? "" } });
  return !!e.view.someProp("handlePaste", (f) => f(e.view, event as unknown as ClipboardEvent, e.view.state.doc.slice(0, 0)));
};
const topTables = (e: Editor): number => e.state.doc.children.filter((n) => n.type.name === "noteTable").length;

const grid = (): JSONContent[] => [
  { type: "noteTable", content: [row(cell(200, "aa", { align: "center", fill: "#ffcc00" }), cell(200, "bb"), cell(200, "cc")), row(cell(200, "dd"), cell(200, "ee"), cell(200, "ff"))] },
  para("tail"),
];

describe("copy", () => {
  it("puts the in-app slice, html and tab text on the clipboard and keeps formatting", () => {
    const e = make(grid());
    select(e, "aa", "bb");
    const { data, prevented } = clip(e, "copy");
    expect(prevented).toBe(true);
    expect(data["text/plain"]).toBe("aa\tbb");
    expect(data["text/html"]).toContain("data-note-cell");
    const payload = JSON.parse(data[TABLE_MIME]);
    expect(JSON.stringify(payload)).toContain('"align":"center"');
    expect(JSON.stringify(payload)).toContain('"fill":"#ffcc00"');
    expect(JSON.stringify(payload)).toContain('"w":200');
  });

  it("a text selection inside one cell copies normally", () => {
    const e = make(grid());
    e.commands.setTextSelection({ from: cellOf(e, "aa") + 2, to: cellOf(e, "aa") + 4 });
    expect(clip(e, "copy").data[TABLE_MIME]).toBeUndefined();
  });
});

describe("cut", () => {
  it("copies, clears the cells and is one undo step", () => {
    const e = make(grid());
    select(e, "aa", "bb");
    const { data } = clip(e, "cut");
    expect(data["text/plain"]).toBe("aa\tbb");
    expect(cellText(e)).toEqual(["", "", "cc", "dd", "ee", "ff"]);
    e.commands.undo();
    expect(cellText(e)).toEqual(["aa", "bb", "cc", "dd", "ee", "ff"]);
  });
});

describe("paste over a range", () => {
  it("pasting 2 cells over a 3-cell range fills the first two and leaves the third", () => {
    const e = make(grid());
    select(e, "aa", "bb");
    const { data } = clip(e, "copy");
    select(e, "dd", "ff");
    expect(paste(e, data)).toBe(true);
    expect(cellText(e)).toEqual(["aa", "bb", "cc", "aa", "bb", "ff"]);
    expect(cellAttrs(e)[3]).toMatchObject({ align: "center", fill: "#ffcc00" });
  });

  it("more cells than the range: extras are ignored", () => {
    const e = make(grid());
    select(e, "aa", "cc");
    const { data } = clip(e, "copy");
    select(e, "dd", "ee");
    paste(e, data);
    expect(cellText(e)).toEqual(["aa", "bb", "cc", "aa", "bb", "ff"]);
  });

  it("paste never changes widths or spans", () => {
    const e = make([
      { type: "noteTable", content: [row(cell(300, "aa"), cell(150, "bb", { rowspan: 2 }), cell(150, "cc")), row(cell(300, "dd"), cell(150, "ee"))] },
    ]);
    const widths = () => e.state.doc.firstChild!.children.map((r) => r.children.map((c) => [c.attrs.w, c.attrs.rowspan]));
    const before = widths();
    select(e, "aa", "bb");
    const { data } = clip(e, "copy");
    select(e, "cc", "ee");
    paste(e, data);
    expect(widths()).toEqual(before);
  });

  it("paste into a spanning-cell range keeps spans", () => {
    const e = make([{ type: "noteTable", content: [row(cell(300, "aa", { rowspan: 2 }), cell(300, "bb")), row(cell(300, "cc"))] }]);
    select(e, "aa", "cc");
    paste(e, { "text/plain": "1\t2\n3\t4" });
    expect(e.state.doc.firstChild!.child(0).child(0).attrs.rowspan).toBe(2);
    expect(cellText(e)).toEqual(["1", "2", "3"]);
  });

  it("plain text fills cells by tab and newline", () => {
    const e = make(grid());
    select(e, "aa", "ff");
    paste(e, { "text/plain": "1\t2\t3\n4\t5\t6\n" });
    expect(cellText(e)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(cellAttrs(e)[0]).toMatchObject({ align: "center" }); // plain text leaves formatting
  });

  it("copy then paste in the same table is one undo step", () => {
    const e = make(grid());
    select(e, "aa", "bb");
    const { data } = clip(e, "copy");
    select(e, "dd", "ee");
    paste(e, data);
    expect(cellText(e)).toEqual(["aa", "bb", "cc", "aa", "bb", "ff"]);
    e.commands.undo();
    expect(cellText(e)).toEqual(["aa", "bb", "cc", "dd", "ee", "ff"]);
  });
});

describe("paste outside a range", () => {
  it("inserts a new top-level table after the caret's block", () => {
    const e = make([...grid(), para("")]);
    select(e, "aa", "bb");
    const { data } = clip(e, "copy");
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    expect(paste(e, data)).toBe(true);
    expect(topTables(e)).toBe(2);
    expect(e.state.doc.child(3).type.name).toBe("noteTable"); // after the empty last paragraph the caret was in
    expect(e.state.doc.child(3).textContent).toBe("aabb");
    expect(e.state.doc.child(3).child(0).children.reduce((s, c) => s + Number(c.attrs.w), 0)).toBe(TEXT_W_PX); // stretched to the text width
    e.commands.undo();
    expect(topTables(e)).toBe(1);
  });

  it("pasting in a list item does not insert a table", () => {
    const e = make([...grid(), { type: "bulletList", content: [{ type: "listItem", content: [para("item")] }] }]);
    select(e, "aa", "bb");
    const { data } = clip(e, "copy");
    let at = 0;
    e.state.doc.descendants((n, pos) => { if (n.textContent === "item" && n.type.name === "paragraph") at = pos + 5; });
    e.commands.setTextSelection(at);
    paste(e, data);
    expect(topTables(e)).toBe(1);
    expect(e.state.doc.child(2).textContent).toMatch(/aa.*bb/); // pasted as text, a tab node between
  });

  it("malformed or hostile payloads fall back to plain text without throwing", () => {
    const e = make([...grid(), para("")]);
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    for (const bad of ["{not json", '{"v":1,"rows":"x"}', '{"v":1,"rows":[[{"type":"noteTable"}]]}', '{"v":1,"rows":[[{"type":"script","content":[]}]]}', "null"]) {
      expect(() => paste(e, { [TABLE_MIME]: bad, "text/plain": "fallback" })).not.toThrow();
    }
    expect(topTables(e)).toBe(1);
  });

  it("external table html does not throw and leaves no stock node", () => {
    const e = make([para("x")]);
    e.commands.setTextSelection(2);
    const html = "<table><tbody><tr><td>p</td><td>q</td></tr><tr><td>r</td><td>s</td></tr></tbody></table>";
    expect(() => paste(e, { "text/html": html, "text/plain": "p\tq\nr\ts" })).not.toThrow();
    const types = new Set<string>();
    e.state.doc.descendants((n) => { types.add(n.type.name); });
    expect([...types].some((t) => /^table/i.test(t))).toBe(false);
    expect(topTables(e)).toBe(0);
    expect(e.state.doc.textContent).toContain("pq");
  });
});
