import type { PDFDocumentProxy } from "pdfjs-dist";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ContentsEntry } from "../../src/core/toc";

vi.mock("../../src/ui/PdfPane", () => ({ PdfPane: () => null }));
import { PdfColumn } from "../../src/ui/PdfColumn";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = () => {};
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {} disconnect() {} unobserve() {}
  };
});

const pdf = { numPages: 3, getPage: () => new Promise(() => {}) } as unknown as PDFDocumentProxy;
const entries: ContentsEntry[] = [
  { id: "e1", title: "Cells", page: 1, level: 0 } as ContentsEntry,
  { id: "e2", title: "Energy", page: 2, level: 1 } as ContentsEntry,
];

function mount(rail: "off" | "pages" | "toc") {
  const calls = { rail: [] as string[], goto: [] as string[] };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const noop = () => {};
  const props = {
    fileName: "Biology.pdf", pdf, highlights: [], entries, currentEntryId: "e1", taggedIds: new Set<string>(["e2"]),
    flashEntryId: null, currentPage: 1, labelOf: (n: number) => String(n), offset: null, hasLabels: false, travel: false,
    canClip: false, paneRef: { current: null }, zoom: 1, onZoomCommit: noop, tool: "select", color: "yellow",
    onTool: noop, onColor: noop, onGoto: noop, onSelect: noop, onPageClick: noop, onHighlightClick: noop,
    onPageChange: noop, onStep: noop, onTravel: noop, onClip: noop,
    onGotoEntry: (e: ContentsEntry) => calls.goto.push(e.id),
    onSetOffset: noop, onAddEntry: noop,
    rail, onRail: (r: string) => calls.rail.push(r),
  };
  act(() => root.render(h(PdfColumn, props as never)));
  return { el, calls, unmount: () => { act(() => root.unmount()); el.remove(); } };
}
const btn = (el: HTMLElement, name: string) =>
  Array.from(el.querySelectorAll("button")).find((b) => b.textContent === name || b.getAttribute("aria-label") === name) as HTMLButtonElement | undefined;

describe("Contents in the pages rail", () => {
  it("toc shows the entries and no thumbnails", () => {
    const { el, unmount } = mount("toc");
    expect(el.textContent).toContain("Cells");
    expect(el.querySelectorAll("[data-thumb]").length).toBe(0);
    expect(btn(el, "Contents")?.getAttribute("aria-pressed")).toBe("true");
    unmount();
  });
  it("pages shows thumbnails and no entries", () => {
    const { el, unmount } = mount("pages");
    expect(el.querySelectorAll("[data-thumb]").length).toBe(3);
    expect(el.textContent).not.toContain("Cells");
    expect(btn(el, "Pages")?.getAttribute("aria-pressed")).toBe("true");
    unmount();
  });
  it("pressing Contents asks for the toc view", () => {
    const { el, calls, unmount } = mount("pages");
    act(() => btn(el, "Contents")!.click());
    expect(calls.rail).toEqual(["toc"]);
    unmount();
  });
  it("clicking an entry jumps and keeps the rail open", () => {
    const { el, calls, unmount } = mount("toc");
    act(() => btn(el, "Energy2")!.click());
    expect(calls.goto).toEqual(["e2"]);
    expect(calls.rail).toEqual([]);
    unmount();
  });
  it("the rail toggle goes off and back to the last view", () => {
    const { el, calls, unmount } = mount("toc");
    act(() => (el.querySelector('[aria-label="Pages rail"]') as HTMLButtonElement).click());
    expect(calls.rail).toEqual(["off"]);
    unmount();
    const m = mount("off");
    act(() => (m.el.querySelector('[aria-label="Pages rail"]') as HTMLButtonElement).click());
    expect(m.calls.rail).toEqual(["pages"]);
    m.unmount();
  });
  it("the strip has no Contents button", () => {
    const { el, unmount } = mount("off");
    expect(btn(el, "Contents")).toBeUndefined();
    unmount();
  });
});
