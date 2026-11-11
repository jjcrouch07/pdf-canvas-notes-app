import { mergeAttributes, Node } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    highlightQuote: {
      insertHighlightQuote: (attrs: { highlightId: string; text: string; page: number; bookId?: string | null }) => ReturnType;
    };
  }
}

export interface HighlightQuoteOptions {
  /** Called with the highlight id when the page pill is clicked. */
  onJump: (highlightId: string) => void;
  /** Printed page label for a file page of the quote's textbook (null for older quotes with no book). */
  labelOf: (page: number, bookId: string | null) => string;
}

/**
 * A block quote that references a highlight by id and keeps a cached copy of its text, so the
 * notes survive the highlight being deleted. A quote whose highlight is gone has no pill.
 */
export const HighlightQuote = Node.create<HighlightQuoteOptions>({
  name: "highlightQuote",
  group: "block",
  atom: true,
  selectable: true,

  addOptions() {
    return { onJump: () => {}, labelOf: (p) => String(p) };
  },

  addAttributes() {
    return {
      highlightId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-highlight-id"),
        renderHTML: (a: Record<string, unknown>) => (a.highlightId ? { "data-highlight-id": a.highlightId } : {}),
      },
      text: {
        default: "",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-text") ?? el.textContent ?? "",
        renderHTML: (a: Record<string, unknown>) => ({ "data-text": a.text }),
      },
      bookId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-book-id"),
        renderHTML: (a: Record<string, unknown>) => (a.bookId ? { "data-book-id": a.bookId } : {}),
      },
      page: {
        default: 1,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute("data-page")) || 1,
        renderHTML: (a: Record<string, unknown>) => ({ "data-page": a.page }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "blockquote[data-highlight-quote]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["blockquote", mergeAttributes({ "data-highlight-quote": "" }, HTMLAttributes), String(node.attrs.text)];
  },

  addNodeView() {
    const { onJump, labelOf } = this.options;
    return ({ node: initial }) => {
      const dom = document.createElement("blockquote");
      dom.setAttribute("data-highlight-quote", "");
      dom.className = "highlight-quote";
      const render = (attrs: Record<string, unknown>) => {
        dom.replaceChildren();
        if (attrs.highlightId) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "quote-pill";
          pill.contentEditable = "false";
          pill.textContent = `p.${labelOf(Number(attrs.page), (attrs.bookId as string | null) ?? null)}`;
          pill.addEventListener("click", (event) => {
            event.preventDefault();
            onJump(String(attrs.highlightId));
          });
          dom.append(pill, " ");
        }
        dom.append(String(attrs.text));
      };
      render(initial.attrs);
      return {
        dom,
        update: (updated) => {
          if (updated.type !== initial.type) return false;
          render(updated.attrs);
          return true;
        },
        stopEvent: (event) => event.target instanceof HTMLElement && event.target.classList.contains("quote-pill"),
      };
    };
  },

  addCommands() {
    return {
      insertHighlightQuote: (attrs) => ({ commands }) => commands.insertContent({ type: this.name, attrs }),
    };
  },
});
