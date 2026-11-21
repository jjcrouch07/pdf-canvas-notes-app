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
const marks = [{ id: "m1", page: 2, title: "Energy diagram" }];
const entries: ContentsEntry[] = [
  { id: "e1", title: "Cells", page: 1, level: 0 } as ContentsEntry,
  { id: "e2", title: "Energy", page: 2, level: 1 } as ContentsEntry,
];

function mount(rail: "off" | "pages" | "toc" | "marks") {
  const calls = { rail: [] as string[], goto: [] as string[], toggle: [] as string[], mark: [] as number[], remove: [] as string[] };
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
    onToggleBookmark: () => calls.toggle.push("t"),
    bookmarks: { marks, currentPage: 1, labelOf: (n: number) => String(n), chapterOf: () => "Cells", onGoto: (n: number) => calls.mark.push(n), onRemove: (id: string) => calls.remove.push(id), onRename: noop },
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
  it("Marks lists the bookmarks, jumps on click and removes with ×", () => {
    const { el, calls, unmount } = mount("marks");
    expect(el.textContent).toContain("Energy diagram");
    expect(btn(el, "Marks")?.getAttribute("aria-pressed")).toBe("true");
    act(() => (el.querySelector(".bm-go") as HTMLButtonElement).click());
    expect(calls.mark).toEqual([2]);
    act(() => (el.querySelector(".bm-x") as HTMLButtonElement).click());
    expect(calls.remove).toEqual(["m1"]);
    unmount();
  });
  it("pressing Marks asks for the marks view", () => {
    const { el, calls, unmount } = mount("toc");
    act(() => btn(el, "Marks")!.click());
    expect(calls.rail).toEqual(["marks"]);
    unmount();
  });
  it("the header star and ⌘D toggle a bookmark on the current page", () => {
    const { el, calls, unmount } = mount("off");
    act(() => (el.querySelector(".star") as HTMLButtonElement).click());
    act(() => { el.querySelector("section")!.dispatchEvent(new KeyboardEvent("keydown", { key: "d", metaKey: true, bubbles: true })); });
    expect(calls.toggle).toEqual(["t", "t"]);
    unmount();
  });
  it("folds a chapter's sub-entries and marks a bookmarked entry", () => {
    const { el, unmount } = mount("toc");
    expect(el.textContent).toContain("Energy");
    expect(el.querySelectorAll('[aria-label="bookmarked"]').length).toBe(1);
    act(() => (el.querySelector('[aria-label="Collapse Cells"]') as HTMLButtonElement).click());
    expect(el.textContent).not.toContain("Energy");
    expect(el.querySelectorAll('[aria-label="bookmarked"]').length).toBe(0);
    unmount();
  });
});
