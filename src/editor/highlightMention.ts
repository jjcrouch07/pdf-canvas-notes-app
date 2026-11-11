import { Extension } from "@tiptap/core";
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import type { Highlight } from "../core/types";

export interface HighlightMentionOptions {
  getHighlights: () => Highlight[];
  labelOf: (page: number) => string;
}

/** Typing `@` opens a picker of highlights; Enter or click inserts it as a quote. */
export const HighlightMention = Extension.create<HighlightMentionOptions>({
  name: "highlightMention",

  addOptions() {
    return { getHighlights: () => [], labelOf: (p) => String(p) };
  },

  addProseMirrorPlugins() {
    const { getHighlights, labelOf } = this.options;
    return [
      Suggestion<Highlight, Highlight>({
        editor: this.editor,
        char: "@",
        items: ({ query }) => {
          const q = query.toLowerCase();
          return getHighlights()
            .filter((h) => h.text.toLowerCase().includes(q))
            .slice(0, 8);
        },
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertHighlightQuote({ highlightId: props.id, text: props.text, page: props.page })
            .run();
        },
        render: () => {
          let el: HTMLDivElement | null = null;
          let items: Highlight[] = [];
          let selected = 0;
          let pick: (h: Highlight) => void = () => {};

          const draw = (rect: DOMRect | null | undefined) => {
            if (!el) return;
            el.replaceChildren(
              ...(items.length
                ? items.map((h, i) => {
                    const row = document.createElement("div");
                    row.className = "mention-row" + (i === selected ? " on" : "");
                    row.textContent = `p.${labelOf(h.page)} · ${h.text.slice(0, 80)}`;
                    row.addEventListener("mousedown", (e) => { e.preventDefault(); pick(h); });
                    return row;
                  })
                : [Object.assign(document.createElement("div"), { className: "mention-row", textContent: "No highlights match" })]),
            );
            if (rect) {
              el.style.left = `${rect.left}px`;
              el.style.top = `${rect.bottom + 4}px`;
            }
          };
          const sync = (p: SuggestionProps<Highlight, Highlight>) => {
            items = p.items;
            pick = (h) => p.command(h);
            selected = 0;
            draw(p.clientRect?.());
          };

          return {
            onStart: (p) => {
              el = document.createElement("div");
              el.className = "mention-popup";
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
