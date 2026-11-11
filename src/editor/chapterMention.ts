import { Extension } from "@tiptap/core";
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { filterEntries, type ContentsEntry } from "../core/toc";

export interface ChapterMentionOptions {
  /** The open textbook and its contents entries, or null when no textbook is open. */
  getBook: () => { bookId: string; entries: ContentsEntry[] } | null;
  /** Printed page label for a file page. */
  labelOf: (page: number) => string;
}

export function chapterSuggestionItems(getBook: ChapterMentionOptions["getBook"], query: string): ContentsEntry[] {
  const book = getBook();
  return book ? filterEntries(book.entries, query).slice(0, 12) : [];
}

/** Typing `@` opens a menu of the open textbook's chapters; Enter or click inserts a chapter tag. */
export const ChapterMention = Extension.create<ChapterMentionOptions>({
  name: "chapterMention",

  addOptions() {
    return { getBook: () => null, labelOf: (p) => String(p) };
  },

  addProseMirrorPlugins() {
    const { getBook, labelOf } = this.options;
    return [
      Suggestion<ContentsEntry, ContentsEntry>({
        editor: this.editor,
        char: "@",
        allow: () => (getBook()?.entries.length ?? 0) > 0,
        items: ({ query }) => chapterSuggestionItems(getBook, query),
        command: ({ editor, range, props }) => {
          const book = getBook();
          if (!book) return;
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertChapterTag({ bookId: book.bookId, entryId: props.id, title: props.title, page: props.page })
            .run();
        },
        render: () => {
          let el: HTMLDivElement | null = null;
          let items: ContentsEntry[] = [];
          let selected = 0;
          let pick: (e: ContentsEntry) => void = () => {};

          const draw = (rect: DOMRect | null | undefined) => {
            if (!el) return;
            el.replaceChildren(
              ...(items.length
                ? items.map((entry, i) => {
                    const row = document.createElement("div");
                    row.className = "mention-row" + (i === selected ? " on" : "");
                    row.textContent = `${entry.title}  ·  p.${labelOf(entry.page)}`;
                    row.style.paddingLeft = `${8 + entry.level * 12}px`;
                    row.addEventListener("mousedown", (e) => { e.preventDefault(); pick(entry); });
                    return row;
                  })
                : [Object.assign(document.createElement("div"), { className: "mention-row", textContent: "No chapters match" })]),
            );
            if (rect) {
              el.style.left = `${rect.left}px`;
              el.style.top = `${rect.bottom + 4}px`;
            }
          };
          const sync = (p: SuggestionProps<ContentsEntry, ContentsEntry>) => {
            items = p.items;
            pick = (entry) => p.command(entry);
            selected = 0;
            draw(p.clientRect?.());
          };

          return {
            onStart: (p) => {
              el = document.createElement("div");
              el.className = "mention-popup";
              el.setAttribute("role", "listbox");
              document.body.append(el);
              sync(p);
            },
            onUpdate: sync,
            onKeyDown: ({ event }: SuggestionKeyDownProps) => {
              if (!items.length) return false;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                selected = (selected + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
                draw(null);
                return true;
              }
              if (event.key === "Enter" || event.key === "Tab") {
                pick(items[selected]);
                return true;
              }
              return false;
            },
            onExit: () => {
              el?.remove();
              el = null;
            },
          };
        },
      }),
    ];
  },
});
