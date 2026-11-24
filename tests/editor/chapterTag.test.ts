import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContentsEntry } from "../../src/core/toc";
import { chapterSuggestionItems } from "../../src/editor/chapterMention";
import { noteExtensions } from "../../src/editor/extensions";

const entries: ContentsEntry[] = [
  { id: "2:ligands:0", title: "Ligands and receptors", page: 2, level: 0 },
  { id: "4:receptor-kinases:0", title: "Receptor kinases", page: 4, level: 0 },
  { id: "14:disease:0", title: "Disease", page: 14, level: 0 },
];

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; document.body.replaceChildren(); });

const make = (opts: { entries?: ContentsEntry[]; onJump?: (p: { bookId: string; page: number; entryId: string }) => void; content?: object } = {}) =>
  (editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: noteExtensions({}, { onJump: opts.onJump ?? (() => {}), labelOf: (p) => String(p) }, {
      getBook: () => ({ bookId: "b1", entries: opts.entries ?? entries }),
      labelOf: (p) => String(p),
    }),
    content: opts.content,
  }));

describe("chapterTag node", () => {
  it("is inserted with its attributes and survives getJSON then setContent", () => {
    const e = make();
    e.commands.insertChapterTag({ bookId: "b1", entryId: "4:receptor-kinases:0", title: "Receptor kinases", page: 4 });
    const json = e.getJSON();
    const node = JSON.stringify(json);
    expect(node).toContain('"chapterTag"');
    expect(node).toContain('"entryId":"4:receptor-kinases:0"');
    e.commands.setContent(json);
    expect(e.getJSON()).toEqual(json);
  });

  it("renders a chip with the title and calls onJump with the cached book and page", () => {
    const onJump = vi.fn();
    const e = make({
      onJump,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "chapterTag", attrs: { bookId: "b1", entryId: "x", title: "Receptor kinases", page: 4 } }] }] },
    });
    const chip = e.view.dom.querySelector<HTMLElement>(".chapter-tag");
    expect(chip?.textContent).toContain("Receptor kinases");
    chip!.click();
    expect(onJump).toHaveBeenCalledWith({ bookId: "b1", page: 4, entryId: "x" });
  });
});

describe("chapterSuggestionItems", () => {
  it("filters and ranks the open textbook's entries", () => {
    expect(chapterSuggestionItems(() => ({ bookId: "b1", entries }), "rec").map((x) => x.title)).toEqual(["Receptor kinases", "Ligands and receptors"]);
  });
  it("returns no items when there is no open textbook or no entries", () => {
    expect(chapterSuggestionItems(() => null, "")).toEqual([]);
    expect(chapterSuggestionItems(() => ({ bookId: "b1", entries: [] }), "")).toEqual([]);
  });
});

describe("@ menu", () => {
  const type = (e: Editor, s: string) => {
    for (const ch of s) {
      const { from, to } = e.state.selection;
      const handled = e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)));
      if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to));
    }
  };

  // The suggestion plugin awaits its items, so the menu draws a microtask after typing.
  const settle = () => new Promise((r) => setTimeout(r, 20));

  it("opens with the entries when @ is typed, and choosing one replaces @query with a tag", async () => {
    const e = make();
    e.commands.focus();
    type(e, "@rec");
    await vi.waitFor(() => expect(document.querySelectorAll(".mention-row").length).toBe(2));
    const rows = document.querySelectorAll(".mention-row");
    expect(rows[0].textContent).toContain("Receptor kinases");
    rows[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    const json = JSON.stringify(e.getJSON());
    expect(json).toContain('"chapterTag"');
    expect(json).toContain('"bookId":"b1"');
    expect(json).not.toContain("@rec");
    expect(document.querySelector(".mention-popup")).toBeNull();
  });

  it("does not open for an @ in the middle of a word", async () => {
    const e = make();
    e.commands.focus();
    type(e, "mail@rec");
    await settle();
    expect(document.querySelector(".mention-popup")).toBeNull();
  });

  it("stays closed when there are no entries", async () => {
    const e = make({ entries: [] });
    e.commands.focus();
    type(e, "@");
    await settle();
    expect(document.querySelector(".mention-popup")).toBeNull();
  });
});
