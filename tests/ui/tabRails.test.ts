import { Editor, type JSONContent } from "@tiptap/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { tabBlocks } from "../../src/editor/tabRuns";
import { TabRails } from "../../src/ui/TabRails";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
});

let host: HTMLDivElement;
let root: Root;
let editor: Editor | null = null;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); editor?.destroy(); editor = null; });

const para = (t: string, attrs: Record<string, unknown>): JSONContent => ({ type: "paragraph", attrs, content: [{ type: "text", text: t }] });
const make = (content: JSONContent[]): Editor => (editor = new Editor({ element: document.body.appendChild(document.createElement("div")), extensions: noteExtensions(), content: { type: "doc", content } }));
const frame = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
const show = async (e: Editor) => { act(() => root.render(createElement(TabRails, { editor: e, zoom: 1, ghost: null, contentPx: 624 }))); await frame(); };

describe("TabRails", () => {
  it("shows the kind letter on both handles of a non-left rail", async () => {
    await show(make([para("one", { tabStops: [96], tabKinds: { "96": "center" } }), para("two", { tabStops: [96], tabKinds: { "96": "center" } })]));
    expect(Array.from(host.querySelectorAll(".tab-rail .h"), (n) => n.textContent)).toEqual(["C", "C"]);
  });

  it("shows S on both handles of a split rail", async () => {
    await show(make([para("one", { tabStops: [96], tabKinds: { "96": "split" } })]));
    expect(Array.from(host.querySelectorAll(".tab-rail .h"), (n) => n.textContent)).toEqual(["S", "S"]);
  });

  it("shows no letter on a left rail", async () => {
    await show(make([para("one", { tabStops: [96] })]));
    expect(Array.from(host.querySelectorAll(".tab-rail .h"), (n) => n.textContent)).toEqual(["", ""]);
  });

  it("Option-press on a rail removes the stop from its lines instead of dragging", async () => {
    const e = make([para("one", { tabStops: [96] }), para("two", { tabStops: [96] }), para("three", { tabStops: [120] })]);
    await show(e);
    act(() => { host.querySelector(".tab-rail .grab")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, altKey: true })); });
    expect(tabBlocks(e.state.doc).map((b) => b.stops)).toEqual([[], [], [120]]);
  });
});
