import { createElement as h, act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NotebookTree } from "../../src/ui/NotebookTree";
import type { NotebookData, NotePage } from "../../src/core/types";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => { document.body.innerHTML = ""; window.localStorage.clear(); }); // Group by tag is remembered in localStorage

const LONG = "W".repeat(300);
const page = (id: string, title: string): NotePage => ({ id, title, created: 1, doc: { type: "doc", content: [] } });
const data: NotebookData = {
  books: [
    { id: "b1", file: "a.pdf", title: "Calculus", pageOffset: null, manualEntries: [] },
    { id: "b2", file: "b.pdf", title: "Physics", pageOffset: null, manualEntries: [] },
  ],
  order: ["p1", "c1", "c2", "p2", "p3"],
  pages: { p1: page("p1", "Limits"), c1: page("c1", "Epsilon delta"), c2: page("c2", "Squeeze"), p2: page("p2", "Loose"), p3: page("p3", LONG) },
  highlights: [],
  removedFiles: [],
};

function mount(over: Record<string, unknown> = {}) {
  const fns = {
    onPickNotebook: vi.fn(), onNewNotebook: vi.fn(), onOpenFolder: vi.fn(), onRenameNotebook: vi.fn(), onRemoveNotebook: vi.fn(), onRevealNotebook: vi.fn(),
    onOpenBook: vi.fn(), onOpenPage: vi.fn(), onNewNote: vi.fn(), onAddTextbook: vi.fn(), onRenameNote: vi.fn(), onRenameBook: vi.fn(),
    onDuplicateNote: vi.fn(), onDeleteNote: vi.fn(), onRevealBook: vi.fn(), onRemoveBook: vi.fn(), onDragStart: vi.fn(),
    onCreateNoteTag: vi.fn(), onRenameNoteTag: vi.fn(), onDeleteNoteTag: vi.fn(), onToggleNoteTag: vi.fn(),
  };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const props = (extra: Record<string, unknown> = {}) => ({
    pin: null, data, notebookName: "Nb", recent: [], currentFolder: "/x/Nb", openBookIds: new Set<string>(), openPageIds: new Set<string>(),
    busy: false, renameRequest: null, ...fns, ...over, ...extra,
  });
  const render = (extra: Record<string, unknown> = {}) => act(() => root.render(h(NotebookTree, props(extra) as never) as ReactElement));
  render();
  const q = (sel: string) => document.querySelector<HTMLElement>(sel);
  const click = (b: Element | null | undefined) => act(() => { (b as HTMLElement).click(); });
  const actions = (title: string) => q(`button[aria-label="Actions for ${title}"]`);
  const menuLabels = () => [...document.querySelectorAll(".dk-menu [role=menuitem]")].map((b) => b.textContent);
  const setValue = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const key = (target: Element, k: string) => act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
  const titleBtn = (t: string) => [...document.querySelectorAll<HTMLElement>(".dk-row-t")].find((b) => b.textContent === t)!;
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
  return { fns, q, click, actions, menuLabels, setValue, key, titleBtn, dbl, render, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("NotebookTree", () => {
  it("shows every full title, including a 300-character unbroken one", () => {
    const m = mount();
    const text = m.q(".dk-tree")!.textContent!;
    for (const t of ["Calculus", "Physics", "Limits", "Epsilon delta", "Squeeze", "Loose", LONG]) expect(text).toContain(t);
    m.unmount();
  });

  it("an empty-title note shows as Untitled, with a named actions button", () => {
    const m = mount({ data: { ...data, order: [...data.order, "p4"], pages: { ...data.pages, p4: page("p4", "  ") } } });
    expect(m.titleBtn("Untitled")).toBeTruthy();
    expect(m.actions("Untitled")).not.toBeNull();
    m.unmount();
  });

  it("notes are a flat list: no chevrons, no sub-note buttons, and the title opens", () => {
    const m = mount();
    expect(m.q('button[aria-label^="Collapse "], button[aria-label^="Expand "]')).toBeNull();
    expect(m.q('button[aria-label^="Add a sub-note"]')).toBeNull();
    expect(m.q(".dk-kids")).toBeNull();
    m.click(m.titleBtn("Limits"));
    expect(m.fns.onOpenPage).toHaveBeenCalledWith("p1");
    m.unmount();
  });

  it("the Edit toggle flips aria-pressed and the dk-edit class", () => {
    const m = mount();
    const tog = m.q(".dk-edtog")!;
    expect(tog.getAttribute("aria-pressed")).toBe("false");
    expect(m.q(".dk-tree")!.classList.contains("dk-edit")).toBe(false);
    m.click(tog);
    expect(tog.getAttribute("aria-pressed")).toBe("true");
    expect(m.q(".dk-tree")!.classList.contains("dk-edit")).toBe(true);
    m.unmount();
  });

  it("each actions button is named for its row, and menus list the right entries per kind", () => {
    const m = mount();
    expect(m.actions(LONG)).not.toBeNull();
    m.click(m.actions("Limits"));
    expect(m.menuLabels()).toEqual(["Rename", "Duplicate", "Delete note…"]);
    m.click(m.actions("Calculus"));
    expect(m.menuLabels()).toEqual(["Rename", "Show in Finder", "Remove from notebook…"]);
    m.unmount();
  });

  it("menu entries call their handlers", () => {
    const m = mount();
    const pick = (row: string, label: string) => {
      m.click(m.actions(row));
      m.click([...document.querySelectorAll<HTMLElement>(".dk-menu [role=menuitem]")].find((b) => b.textContent === label));
    };
    pick("Loose", "Duplicate");
    expect(m.fns.onDuplicateNote).toHaveBeenCalledWith("p2");
    pick("Loose", "Delete note…");
    expect(m.fns.onDeleteNote).toHaveBeenCalledWith("p2");
    pick("Calculus", "Show in Finder");
    expect(m.fns.onRevealBook).toHaveBeenCalledWith("b1");
    pick("Calculus", "Remove from notebook…");
    expect(m.fns.onRemoveBook).toHaveBeenCalledWith("b1");
    m.unmount();
  });

  it("the + buttons add a note and add a textbook", () => {
    const m = mount();
    m.click(m.q('.dk-gh button[aria-label="New note"]'));
    expect(m.fns.onNewNote).toHaveBeenCalledTimes(1);
    m.click([...document.querySelectorAll<HTMLElement>(".dk-foot button")].find((b) => b.textContent === "New note"));
    expect(m.fns.onNewNote).toHaveBeenCalledTimes(2);
    m.click(m.q('.dk-gh button[aria-label="Add a textbook"]'));
    m.click([...document.querySelectorAll<HTMLElement>(".dk-foot button")].find((b) => b.textContent === "Add textbook"));
    expect(m.fns.onAddTextbook).toHaveBeenCalledTimes(2);
    m.unmount();
  });

  it("double-click renames; Enter commits, Escape and blank do nothing", () => {
    const m = mount();
    m.dbl(m.titleBtn("Loose"));
    let input = m.q(".dk-rename") as HTMLInputElement;
    m.setValue(input, "x");
    m.key(input, "Enter");
    expect(m.fns.onRenameNote).toHaveBeenCalledWith("p2", "x");
    expect(m.q(".dk-rename")).toBeNull();

    m.fns.onRenameNote.mockClear();
    m.dbl(m.titleBtn("Loose"));
    input = m.q(".dk-rename") as HTMLInputElement;
    m.setValue(input, "changed");
    m.key(input, "Escape");
    expect(m.q(".dk-rename")).toBeNull();

    m.dbl(m.titleBtn("Loose"));
    input = m.q(".dk-rename") as HTMLInputElement;
    m.setValue(input, "   ");
    m.key(input, "Enter");
    expect(m.fns.onRenameNote).not.toHaveBeenCalled();
    expect(m.q(".dk-rename")).toBeNull();
    m.unmount();
  });

  it("F2 and the menu start a rename, and a textbook rename calls onRenameBook", () => {
    const m = mount();
    m.key(m.titleBtn("Loose"), "F2");
    expect(m.q(".dk-rename")).not.toBeNull();
    m.key(m.q(".dk-rename")!, "Escape");
    m.click(m.actions("Calculus"));
    m.click([...document.querySelectorAll<HTMLElement>(".dk-menu [role=menuitem]")].find((b) => b.textContent === "Rename"));
    const input = m.q(".dk-rename") as HTMLInputElement;
    m.setValue(input, "Calc 2");
    m.key(input, "Enter");
    expect(m.fns.onRenameBook).toHaveBeenCalledWith("b1", "Calc 2");
    m.unmount();
  });

  it("a renameRequest with a new nonce puts that row into rename", () => {
    const m = mount();
    expect(m.q(".dk-rename")).toBeNull();
    m.render({ renameRequest: { id: "p2", nonce: 1 } });
    expect((m.q(".dk-rename") as HTMLInputElement).value).toBe("Loose");
    m.key(m.q(".dk-rename")!, "Escape");
    m.render({ renameRequest: { id: "p2", nonce: 1 } });
    expect(m.q(".dk-rename")).toBeNull();
    m.render({ renameRequest: { id: "p2", nonce: 2 } });
    expect(m.q(".dk-rename")).not.toBeNull();
    m.unmount();
  });

  it("searching hides non-matches", () => {
    const m = mount();
    const search = m.q('input[aria-label="Search this notebook"]') as HTMLInputElement;
    m.setValue(search, "squeeze");
    const text = m.q(".dk-tree")!.textContent!;
    expect(text).toContain("Squeeze");
    expect(text).not.toContain("Limits");
    expect(text).not.toContain("Epsilon delta");
    expect(text).not.toContain("Loose");
    expect(text).not.toContain("Calculus");
    m.setValue(search, "zzz");
    expect(m.q(".dk-tree")!.textContent).toContain("No match.");
    m.unmount();
  });

  it("every button is disabled while busy", () => {
    const m = mount({ busy: true });
    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".dk-tree button")];
    expect(buttons.length).toBeGreaterThan(10);
    expect(buttons.filter((b) => !b.disabled)).toEqual([]);
    m.unmount();
  });

  it("open notes and textbooks render selected", () => {
    const m = mount({ openPageIds: new Set(["p2"]), openBookIds: new Set(["b2"]) });
    const on = [...document.querySelectorAll(".dk-row--on .dk-row-t")].map((e) => e.textContent);
    expect(on.sort()).toEqual(["Loose", "Physics"]);
    m.unmount();
  });

  it("pointer-down on a row starts a drag, but not on its buttons", () => {
    const m = mount();
    const down = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
    down(m.titleBtn("Squeeze"));
    expect(m.fns.onDragStart).toHaveBeenCalledTimes(1);
    expect(m.fns.onDragStart.mock.calls[0][1]).toEqual({ kind: "note", pageId: "c2" });
    expect(m.fns.onDragStart.mock.calls[0][2]).toBe("Squeeze");
    down(m.titleBtn("Calculus"));
    expect(m.fns.onDragStart.mock.calls[1][1]).toEqual({ kind: "book", bookId: "b1" });
    down(m.actions("Squeeze")!);
    expect(m.fns.onDragStart).toHaveBeenCalledTimes(2);
    m.unmount();
  });

  it("Escape and Enter in a row rename do not reach document or window listeners", () => {
    const m = mount();
    const spy = vi.fn();
    document.addEventListener("keydown", spy);
    window.addEventListener("keydown", spy);
    m.dbl(m.titleBtn("Loose"));
    m.key(m.q(".dk-rename")!, "Escape");
    expect(m.q(".dk-rename")).toBeNull();
    m.dbl(m.titleBtn("Loose"));
    const input = m.q(".dk-rename") as HTMLInputElement;
    m.setValue(input, "y");
    m.key(input, "Enter");
    expect(m.fns.onRenameNote).toHaveBeenCalledWith("p2", "y");
    expect(spy).not.toHaveBeenCalled();
    document.removeEventListener("keydown", spy);
    window.removeEventListener("keydown", spy);
    m.unmount();
  });
});

describe("NotebookTree tags", () => {
  const tagged: NotebookData = {
    ...data,
    pages: { ...data.pages, p1: { ...data.pages.p1, tags: ["Test 1"] }, c1: { ...data.pages.c1, tags: ["Test 1", "Final"] } },
  };
  it("lists notes in their saved order until Group by tag is on, then under tag headings", () => {
    const m = mount({ data: tagged });
    expect(m.q(".dk-tag-h")).toBeNull();
    m.click(m.q('button[aria-label="Group notes by tag"]'));
    const heads = [...document.querySelectorAll(".dk-tag-h")].map((x) => x.textContent);
    expect(heads).toEqual(["Final", "Test 1", "No tag"]);
    m.unmount();
  });
  const listed: NotebookData = { ...tagged, noteTags: ["Test 1", "Final"] };
  const addTagBtns = (title: string) => [...document.querySelectorAll<HTMLButtonElement>(`button[aria-label="Tag ${title}"]`)];
  const addTagBtn = (title: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="Tag ${title}"]`);
  it("shows a note's tags as chips in its row", () => {
    const m = mount({ data: listed });
    const row = m.titleBtn("Limits").closest(".dk-row")!;
    expect([...row.querySelectorAll(".dk-tagchip")].map((c) => c.textContent)).toEqual(["Test 1"]);
    m.unmount();
  });
  it("+ tag opens a panel of the notebook's tags; a chip toggles it for that note", () => {
    const m = mount({ data: listed });
    m.click(addTagBtn("Limits"));
    const panel = m.q('[role="group"][aria-label="Tags for Limits"]')!;
    const chips = [...panel.querySelectorAll<HTMLButtonElement>("button")];
    expect(chips.map((c) => [c.textContent, c.getAttribute("aria-pressed")])).toEqual([["Test 1", "true"], ["Final", "false"]]);
    m.click(chips[1]);
    expect(m.fns.onToggleNoteTag).toHaveBeenCalledWith("p1", "Final");
    m.unmount();
  });
  it("tells you to add tags first when the notebook has none", () => {
    const m = mount();
    m.click(addTagBtn("Limits"));
    expect(m.q('[role="group"][aria-label="Tags for Limits"]')!.textContent).toContain("Add tags in the Tags section first.");
    m.unmount();
  });
  it("Escape and a click elsewhere close the panel", () => {
    const m = mount({ data: listed });
    m.click(addTagBtn("Limits"));
    m.key(document.body, "Escape");
    expect(m.q('[role="group"][aria-label="Tags for Limits"]')).toBeNull();
    m.click(addTagBtn("Limits"));
    act(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
    expect(m.q('[role="group"][aria-label="Tags for Limits"]')).toBeNull();
    m.unmount();
  });
  it("the note menu no longer has a Tags… entry", () => {
    const m = mount({ data: listed });
    m.click(m.actions("Limits"));
    expect(m.menuLabels()).not.toContain("Tags…");
    m.unmount();
  });
  it("the Tags section sits between Textbooks and Notes and manages the list", () => {
    const m = mount({ data: listed });
    const sec = m.q(".dk-notetags")!;
    const book = m.titleBtn("Calculus");
    const note = m.titleBtn("Limits");
    expect(book.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sec.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    m.click(sec.querySelector('button[aria-label="New tag"]'));
    const input = sec.querySelector<HTMLInputElement>('input[aria-label="New tag name"]')!;
    m.setValue(input, "Quiz");
    m.key(input, "Enter");
    expect(m.fns.onCreateNoteTag).toHaveBeenCalledWith("Quiz");
    m.unmount();
  });
  it("in group-by-tag mode a note listed under two tags opens one panel, not two", () => {
    const m = mount({ data: listed });
    m.click(m.q('button[aria-label="Group notes by tag"]'));
    m.click(addTagBtns("Epsilon delta")[0]);
    expect(document.querySelectorAll('[role="group"][aria-label="Tags for Epsilon delta"]').length).toBe(1);
    m.unmount();
  });
  it("disables + tag while busy", () => {
    const m = mount({ data: listed, busy: true });
    expect(addTagBtn("Limits")!.disabled).toBe(true);
    m.unmount();
  });
});

describe("NotebookTree move note", () => {
  it("offers Move to notebook… on a note and reports which note", () => {
    const onMoveNote = vi.fn();
    const m = mount({ onMoveNote });
    m.click(m.actions("Limits"));
    m.click([...document.querySelectorAll<HTMLElement>(".dk-menu [role=menuitem]")].find((b) => b.textContent === "Move to notebook…"));
    expect(onMoveNote).toHaveBeenCalledWith("p1");
    m.unmount();
  });
  it("does not offer it when no handler is given", () => {
    const m = mount();
    m.click(m.actions("Limits"));
    expect(m.menuLabels()).not.toContain("Move to notebook…");
    m.unmount();
  });
});
