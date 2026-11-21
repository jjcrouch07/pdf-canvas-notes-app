import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HIGHLIGHT_DRAG_TYPE, LibraryPane } from "../../src/ui/LibraryPane";
import type { Highlight, Textbook } from "../../src/core/types";

beforeAll(() => { (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });

const hl = (id: string, bookId: string, page: number, text: string, color?: Highlight["color"]): Highlight => ({ id, bookId, page, text, rects: [], created: page, color });
const books = [{ id: "b1", title: "Biology, a very long textbook title that must wrap in full" }, { id: "b2", title: "Chem" }] as Textbook[];
const LONG = "x".repeat(500);
const data = [hl("a", "b1", 1, "Short quote"), hl("b", "b1", 2, LONG, "teal"), hl("c", "b2", 3, "Chem quote", "pink")];

let el: HTMLDivElement; let root: ReturnType<typeof createRoot>;
const fns = () => ({ onGoToPage: vi.fn(), onAddToNote: vi.fn(), onJumpToNotes: vi.fn(), onDelete: vi.fn(), onChangeColor: vi.fn(), onCopyQuote: vi.fn() });
function mount(over: Record<string, unknown> = {}) {
  const f = fns();
  const props = { pin: null, notebookName: "My notebook with a long name", books, highlights: data, labelFor: (_b: string, p: number) => String(p), quotedIds: new Set<string>(), flashId: null, openBookId: "b1", currentPage: 1, canAddToNote: true, ...f, ...over };
  act(() => root.render(h(LibraryPane, props as never)));
  return f;
}
const q = (s: string) => el.querySelector<HTMLElement>(s)!;
const qa = (s: string) => Array.from(el.querySelectorAll<HTMLElement>(s));
const click = (e: HTMLElement) => act(() => { e.click(); });
const byText = (s: string, t: string) => qa(s).find((b) => b.textContent === t)!;
// the row menu is portaled into the body, outside the pane's container
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
const menuItem = (t: string) => menuItems().find((b) => b.textContent === t)!;

beforeEach(() => { localStorage.clear(); el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); });
afterEach(() => { act(() => root.unmount()); el.remove(); document.querySelectorAll(".dk-menu").forEach((m) => m.remove()); });

describe("LibraryPane", () => {
  it("shows the full notebook name and tabs with counts", () => {
    mount({ quotedIds: new Set(["a"]) });
    expect(el.textContent).toContain("My notebook with a long name");
    const tabs = qa('[role="tab"]').map((t) => t.textContent);
    expect(tabs).toEqual(["All3", "This page1", "Unused2"]);
  });

  it("a colour dot filters and a second click clears", () => {
    mount();
    const dot = q('button[aria-label="Teal only"]');
    click(dot);
    expect(dot.getAttribute("aria-pressed")).toBe("true");
    expect(qa("[data-hid]").map((c) => c.dataset.hid)).toEqual(["b"]);
    click(dot);
    expect(dot.getAttribute("aria-pressed")).toBe("false");
    expect(qa("[data-hid]").length).toBe(3);
  });

  it("More / Less only for quotes over 150 characters, quote kept whole in the DOM", () => {
    mount();
    expect(qa("button.dk-more").length).toBe(1);
    expect(el.textContent).toContain(LONG);
    const q1 = q('[data-hid="b"] .dk-hl-q');
    expect(q1.className).toContain("dk-hl-q--clamp");
    click(q('button.dk-more'));
    expect(q('button.dk-more').textContent).toBe("Less");
    expect(q('[data-hid="b"] .dk-hl-q').className).not.toContain("dk-hl-q--clamp");
    click(q('button.dk-more'));
    expect(q('[data-hid="b"] .dk-hl-q').className).toContain("dk-hl-q--clamp");
  });

  it("reads Add again for a quoted highlight and calls onAddToNote", () => {
    const f = mount({ quotedIds: new Set(["a"]) });
    const a = q('[data-hid="a"] .dk-add');
    expect(a.textContent).toBe("Add again");
    click(a);
    expect(f.onAddToNote).toHaveBeenCalledWith(data[0]);
    expect(q('[data-hid="c"] .dk-add').textContent).toBe("Add to note");
  });

  it("In note pill jumps to notes", () => {
    const f = mount({ quotedIds: new Set(["a"]) });
    click(byText("button", "In note"));
    expect(f.onJumpToNotes).toHaveBeenCalledWith(data[0]);
  });

  it("disables Add to note with a title when there is no target", () => {
    const f = mount({ canAddToNote: false });
    const b = q('[data-hid="a"] .dk-add') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("Open or create a note first");
    click(b);
    expect(f.onAddToNote).not.toHaveBeenCalled();
  });

  it("Go to page calls onGoToPage", () => {
    const f = mount();
    click(q('[data-hid="c"] button[aria-label^="Go to page"]'));
    expect(f.onGoToPage).toHaveBeenCalledWith(data[2]);
  });

  it("the menu offers Copy quote, Change colour and Delete highlight…", () => {
    const f = mount();
    click(q('[data-hid="a"] button[aria-label="More actions"]'));
    expect(menuItems().map((m) => m.textContent)).toEqual(["Copy quote", "Change colour", "Delete highlight…"]);
    click(menuItem("Copy quote"));
    expect(f.onCopyQuote).toHaveBeenCalledWith(data[0]);
    click(q('[data-hid="a"] button[aria-label="More actions"]'));
    click(menuItem("Change colour"));
    expect(f.onChangeColor).toHaveBeenCalledWith(data[0]);
    click(q('[data-hid="a"] button[aria-label="More actions"]'));
    click(menuItem("Delete highlight…"));
    expect(f.onDelete).toHaveBeenCalledWith("a");
  });

  it("Cards / Compact toggle flips aria-pressed and persists", () => {
    mount();
    const cards = q('button[aria-label="Cards"]'); const compact = q('button[aria-label="Compact list"]');
    expect(cards.getAttribute("aria-pressed")).toBe("true");
    click(compact);
    expect(compact.getAttribute("aria-pressed")).toBe("true");
    expect(cards.getAttribute("aria-pressed")).toBe("false");
    expect(localStorage.getItem("pdfnotes.hlLayout")).toBe("compact");
    expect(qa(".dk-cmp").length).toBe(3);
    expect(qa(".dk-cmp-q").length).toBe(3);
  });

  it("starts compact from the saved preference", () => {
    localStorage.setItem("pdfnotes.hlLayout", "compact");
    mount();
    expect(qa(".dk-cmp").length).toBe(3);
  });

  it("a compact row click shows its actions and a second click hides them", () => {
    localStorage.setItem("pdfnotes.hlLayout", "compact");
    mount();
    expect(qa(".dk-add").length).toBe(0);
    click(q('[data-hid="a"]'));
    expect(qa(".dk-add").length).toBe(1);
    expect(q('[data-hid="a"] .dk-cmp-q')).toBeNull();
    click(q('[data-hid="a"] .dk-cmp-top'));
    expect(qa(".dk-add").length).toBe(0);
  });

  it("collapsing a group hides its items", () => {
    mount();
    const head = qa("button.dk-hgh")[0];
    expect(head.textContent).toContain("Biology, a very long textbook title that must wrap in full");
    expect(head.getAttribute("aria-expanded")).toBe("true");
    click(head);
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(qa("[data-hid]").map((c) => c.dataset.hid)).toEqual(["c"]);
  });

  it("search filters, and Escape in the search field stays inside it", () => {
    mount();
    const input = q("input") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, "chem"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(qa("[data-hid]").map((c) => c.dataset.hid)).toEqual(["c"]);
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    document.removeEventListener("keydown", outer);
    expect(outer).not.toHaveBeenCalled();
  });

  it("every card stays draggable with the highlight type, and flashId adds the flash class", () => {
    mount({ flashId: "a" });
    const card = q('[data-hid="a"]');
    expect(card.getAttribute("draggable")).toBe("true");
    expect(card.className).toContain("dk-flash");
    expect(q('[data-hid="b"]').className).not.toContain("dk-flash");
    const setData = vi.fn();
    const ev = new Event("dragstart", { bubbles: true }) as Event & { dataTransfer: unknown };
    ev.dataTransfer = { setData, effectAllowed: "" };
    act(() => { card.dispatchEvent(ev); });
    expect(setData).toHaveBeenCalledWith(HIGHLIGHT_DRAG_TYPE, "a");
  });

  it("keeps the three empty states", () => {
    mount({ highlights: [] });
    expect(el.textContent).toContain("No highlights yet");
    mount({ quotedIds: new Set(["a", "b", "c"]) });
    click(byText('[role="tab"]', "Unused0"));
    expect(el.textContent).toContain("Everything is in a note");
    click(byText('[role="tab"]', "This page1"));
    mount({ currentPage: 9 });
    expect(el.textContent).toContain("No highlights on this page.");
    click(byText('[role="tab"]', "All3"));
    click(q('button[aria-label="Pink only"]'));
    const input = q("input") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, "nomatch"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(el.textContent).toContain("No highlight matches.");
  });
});
