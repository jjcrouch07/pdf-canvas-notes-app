import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NotebookSwitcher, filterByTags } from "../../src/ui/NotebookSwitcher";
import type { RecentNotebook } from "../../src/core/recent";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => { document.body.innerHTML = ""; });

const LONG = "L".repeat(200);
const recent: RecentNotebook[] = [
  { folder: "/x/Sample Notebook", name: "Sample Notebook", books: 2, notes: 5, openedAt: 1000 },
  { folder: "/x/Other Sample", name: "Other Sample", customName: "Shown Name", books: 0, notes: 1, openedAt: 500 },
  { folder: "/x/Long", name: LONG, books: 1, notes: 0, openedAt: 100 },
];

function mount(disabled = false, notebooksFolder: string | null = null, openElsewhere?: (folder: string) => boolean) {
  const fns = { onPick: vi.fn(), onNew: vi.fn(), onOpenFolder: vi.fn(), onSetNotebooksFolder: vi.fn(), onRename: vi.fn(), onRemove: vi.fn(), onReveal: vi.fn() };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(NotebookSwitcher, { name: "Sample Notebook", recent, currentFolder: "/x/Sample Notebook", disabled, notebooksFolder, openElsewhere, ...fns })));
  const q = (sel: string) => document.querySelector<HTMLElement>(sel);
  const byText = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);
  const click = (b: Element | null | undefined) => act(() => { (b as HTMLElement).click(); });
  const open = () => click(q(".dk-nb-switch"));
  const rowMenu = (name: string) => click(q(`button[aria-label="Actions for ${name}"]`));
  return { el, fns, q, byText, click, open, rowMenu, unmount: () => { act(() => root.unmount()); el.remove(); } };
}
const setValue = (input: HTMLInputElement, v: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("NotebookSwitcher notebooks folder", () => {
  it("offers to set the folder when none is saved, and shows its name once saved", () => {
    const a = mount();
    a.open();
    a.click(a.byText("Set notebooks folder…"));
    expect(a.fns.onSetNotebooksFolder).toHaveBeenCalledTimes(1);
    a.unmount();
    const b = mount(false, "/x/My Notebooks");
    b.open();
    expect(b.byText("Notebooks folder: My Notebooks")).toBeTruthy();
    b.unmount();
  });
});

describe("NotebookSwitcher fresh notebooks", () => {
  it("says a notebook found in the folder has not been opened yet", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const fns = { onPick: vi.fn(), onNew: vi.fn(), onOpenFolder: vi.fn(), onSetNotebooksFolder: vi.fn(), onRename: vi.fn(), onRemove: vi.fn(), onReveal: vi.fn() };
    const fresh: RecentNotebook[] = [{ folder: "/nb/New One", name: "New One", books: 0, notes: 0, openedAt: 0, fresh: true }];
    act(() => root.render(h(NotebookSwitcher, { name: "x", recent: fresh, currentFolder: null, disabled: false, notebooksFolder: "/nb", ...fns })));
    act(() => { document.querySelector<HTMLElement>(".dk-nb-switch")!.click(); });
    const text = document.querySelector(".dk-nb-panel")!.textContent!;
    expect(text).toContain("New One");
    expect(text).toContain("Not opened yet");
    expect(text).not.toContain("0 textbooks");
    act(() => root.unmount()); el.remove();
  });
});

describe("NotebookSwitcher", () => {
  it("opening lists every notebook's full name and counts", () => {
    const m = mount();
    m.open();
    const text = m.q(".dk-nb-panel")!.textContent!;
    expect(text).toContain("Sample Notebook");
    expect(text).toContain("Shown Name");
    expect(text).toContain("2 textbooks · 5 notes");
    expect(text).toContain("0 textbooks · 1 note");
    m.unmount();
  });
  it("a 200-character name appears whole", () => {
    const m = mount();
    m.open();
    expect(m.q(".dk-nb-panel")!.textContent).toContain(LONG);
    m.unmount();
  });
  it("clicking another row picks it; the current row does not", () => {
    const m = mount();
    m.open();
    m.click(m.q('[data-folder="/x/Sample Notebook"] .dk-nb-main'));
    expect(m.fns.onPick).not.toHaveBeenCalled();
    expect(m.q(".dk-nb-panel")).not.toBeNull();
    m.click(m.q('[data-folder="/x/Other Sample"] .dk-nb-main'));
    expect(m.fns.onPick).toHaveBeenCalledWith("/x/Other Sample");
    expect(m.q(".dk-nb-panel")).toBeNull();
    m.unmount();
  });
  it("row menu Rename then typing and Enter renames", () => {
    const m = mount();
    m.open();
    m.rowMenu("Shown Name");
    m.click(m.byText("Rename"));
    const input = m.q("input.dk-rename") as HTMLInputElement;
    expect(input.value).toBe("Shown Name");
    setValue(input, "New name");
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(m.fns.onRename).toHaveBeenCalledWith("/x/Other Sample", "New name");
    m.unmount();
  });
  it("Remove from list is disabled on the current row and works on another", () => {
    const m = mount();
    m.open();
    m.rowMenu("Sample Notebook");
    expect(m.byText("Remove from list")!.disabled).toBe(true);
    m.click(m.byText("Remove from list"));
    expect(m.fns.onRemove).not.toHaveBeenCalled();
    act(() => { (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(m.q(".dk-menu")).toBeNull();
    m.rowMenu("Shown Name");
    m.click(m.byText("Remove from list"));
    expect(m.fns.onRemove).toHaveBeenCalledWith("/x/Other Sample");
    m.unmount();
  });
  it("Show in Finder reveals the row's folder", () => {
    const m = mount();
    m.open();
    m.rowMenu("Shown Name");
    m.click(m.byText("Show in Finder"));
    expect(m.fns.onReveal).toHaveBeenCalledWith("/x/Other Sample");
    m.unmount();
  });
  it("Edit this notebook menu: Rename opens the panel with the current row renaming", () => {
    const m = mount();
    m.click(m.q('button[aria-label="Edit this notebook"]'));
    m.click(m.byText("Rename notebook"));
    expect(m.q(".dk-nb-panel")).not.toBeNull();
    const input = m.q('[data-folder="/x/Sample Notebook"] input.dk-rename') as HTMLInputElement;
    expect(input.value).toBe("Sample Notebook");
    m.unmount();
  });
  it("Edit this notebook menu: Show in Finder and All notebooks", () => {
    const m = mount();
    m.click(m.q('button[aria-label="Edit this notebook"]'));
    m.click(m.byText("Show in Finder"));
    expect(m.fns.onReveal).toHaveBeenCalledWith("/x/Sample Notebook");
    m.click(m.q('button[aria-label="Edit this notebook"]'));
    m.click(m.byText("All notebooks"));
    expect(m.q(".dk-nb-panel")).not.toBeNull();
    m.unmount();
  });
  it("footer buttons call New and Open folder", () => {
    const m = mount();
    m.open();
    m.click(m.byText("New notebook"));
    expect(m.fns.onNew).toHaveBeenCalled();
    m.open();
    m.click(m.byText("Open a notebook folder"));
    expect(m.fns.onOpenFolder).toHaveBeenCalled();
    m.unmount();
  });
  it("Escape in a rename field only cancels the rename; a second Escape closes the panel", async () => {
    const m = mount();
    m.open();
    m.rowMenu("Shown Name");
    m.click(m.byText("Rename"));
    const input = m.q("input.dk-rename") as HTMLInputElement;
    setValue(input, "Nope");
    // outside act(), as in the browser: React flushes the state change and effects before the event reaches window
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    expect(m.q(".dk-nb-panel")).not.toBeNull();
    expect(m.q("input.dk-rename")).toBeNull();
    expect(m.fns.onRename).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(m.q(".dk-nb-panel")).toBeNull();
    m.unmount();
  });
  it("Escape closes the panel", () => {
    const m = mount();
    m.open();
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(m.q(".dk-nb-panel")).toBeNull();
    m.unmount();
  });
  it("disabled prevents opening", () => {
    const m = mount(true);
    m.open();
    expect(m.q(".dk-nb-panel")).toBeNull();
    expect(m.q('button[aria-label="Edit this notebook"]')!.hasAttribute("disabled")).toBe(true);
    m.unmount();
  });
});

describe("NotebookSwitcher sections", () => {
  const sectioned: RecentNotebook[] = [
    { folder: "/nb/Spring/Art", name: "Art", books: 0, notes: 0, openedAt: 3, section: "Spring 2027" },
    { folder: "/nb/Fall/Bio", name: "Bio", books: 1, notes: 2, openedAt: 2, section: "Fall 2026" },
    { folder: "/nb/Loose", name: "Loose", books: 0, notes: 0, openedAt: 1, section: null },
    { folder: "/nb/Fall/Math", name: "Math", books: 0, notes: 0, openedAt: 0, section: "Fall 2026" },
  ];
  const mountSections = (list: RecentNotebook[]) => {
    const onPick = vi.fn();
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => root.render(h(NotebookSwitcher, { name: "Bio", recent: list, currentFolder: "/nb/Fall/Bio", disabled: false, notebooksFolder: "/nb", onPick, onNew: vi.fn(), onOpenFolder: vi.fn(), onSetNotebooksFolder: vi.fn(), onRename: vi.fn(), onRemove: vi.fn(), onReveal: vi.fn() })));
    act(() => { document.querySelector<HTMLElement>(".dk-nb-switch")!.click(); });
    return { onPick, unmount: () => { act(() => root.unmount()); el.remove(); } };
  };

  it("groups notebooks under a heading per section, sections by name, loose notebooks last", () => {
    const m = mountSections(sectioned);
    const heads = [...document.querySelectorAll(".dk-nb-sec")].map((e) => e.textContent);
    expect(heads).toEqual(["Fall 2026", "Spring 2027", "No section"]);
    const rows = [...document.querySelectorAll<HTMLElement>(".dk-nb-row")].map((r) => r.dataset.folder);
    expect(rows).toEqual(["/nb/Fall/Bio", "/nb/Fall/Math", "/nb/Spring/Art", "/nb/Loose"]);
    m.unmount();
  });
  it("picking a row inside a section still opens that notebook", () => {
    const m = mountSections(sectioned);
    act(() => { document.querySelector<HTMLElement>('.dk-nb-row[data-folder="/nb/Spring/Art"] .dk-nb-main')!.click(); });
    expect(m.onPick).toHaveBeenCalledWith("/nb/Spring/Art");
    m.unmount();
  });
  it("shows no headings when no notebook has a section", () => {
    const m = mountSections(sectioned.map((r) => ({ ...r, section: null })));
    expect(document.querySelector(".dk-nb-sec")).toBeNull();
    m.unmount();
  });
});

describe("filterByTags", () => {
  const list: RecentNotebook[] = [
    { folder: "/a", name: "A", books: 0, notes: 0, openedAt: 1, tags: ["Major", "Gen-Ed"] },
    { folder: "/b", name: "B", books: 0, notes: 0, openedAt: 2 },
  ];
  it("keeps notebooks that have every active tag, ignoring case", () => {
    expect(filterByTags(list, ["major"]).map((r) => r.folder)).toEqual(["/a"]);
    expect(filterByTags(list, ["major", "gen-ed"]).map((r) => r.folder)).toEqual(["/a"]);
    expect(filterByTags(list, ["Major", "Nope"])).toEqual([]);
  });
  it("returns everything when no tag is active", () => {
    expect(filterByTags(list, [])).toEqual(list);
  });
});

describe("tag filter that no longer matches anything", () => {
  it("drops an active tag once no notebook has it, so the list is not stuck empty", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const fns = { onPick: vi.fn(), onNew: vi.fn(), onOpenFolder: vi.fn(), onSetNotebooksFolder: vi.fn(), onRename: vi.fn(), onRemove: vi.fn(), onReveal: vi.fn() };
    const tagged: RecentNotebook[] = [{ folder: "/a", name: "A", books: 0, notes: 0, openedAt: 2, tags: ["Major"] }, { folder: "/b", name: "B", books: 0, notes: 0, openedAt: 1 }];
    const render = (list: RecentNotebook[]) => act(() => root.render(h(NotebookSwitcher, { name: "A", recent: list, currentFolder: "/a", disabled: false, notebooksFolder: null, ...fns })));
    render(tagged);
    act(() => { document.querySelector<HTMLElement>(".dk-nb-switch")!.click(); });
    act(() => { [...document.querySelectorAll<HTMLElement>(".dk-tagchip--btn")].find((b) => b.textContent === "Major")!.click(); });
    expect(document.querySelectorAll(".dk-nb-row")).toHaveLength(1);
    render(tagged.map(({ tags: _t, ...r }) => (void _t, r)));
    expect(document.querySelectorAll(".dk-nb-row")).toHaveLength(2);
    act(() => root.unmount());
    el.remove();
  });
});

describe("NotebookSwitcher notebooks open in another window", () => {
  const elsewhere = (f: string) => f === "/x/Other Sample";
  it("marks the notebook and still lets it be picked (the app then brings that window forward)", () => {
    const a = mount(false, null, elsewhere);
    a.open();
    const row = a.q('[data-folder="/x/Other Sample"]')!;
    expect(row.textContent).toContain("Open in another window");
    expect(a.q('[data-folder="/x/Long"]')!.textContent).not.toContain("Open in another window");
    a.click(row.querySelector(".dk-nb-main"));
    expect(a.fns.onPick).toHaveBeenCalledWith("/x/Other Sample");
    a.unmount();
  });
  it("cannot be removed from the list while it is open in another window", () => {
    const a = mount(false, null, elsewhere);
    a.open();
    a.rowMenu("Shown Name");
    const remove = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent?.trim() === "Remove from list")!;
    expect(remove.hasAttribute("disabled") || remove.getAttribute("aria-disabled") === "true").toBe(true);
    a.unmount();
  });
});
