import { mergeAttributes, Node } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    chapterTag: {
      insertChapterTag: (attrs: { bookId: string; entryId: string; title: string; page: number }) => ReturnType;
    };
  }
}

export interface ChapterTagOptions {
  /** Called with the cached book, file page and contents entry id when the chip is clicked. */
  onJump: (target: { bookId: string; page: number; entryId: string }) => void;
  /** Printed page label for a file page of the tag's textbook. */
  labelOf: (page: number, bookId: string) => string;
}

/**
 * Inline chip such as "@4 Receptor kinases p.4". It stores the book id and contents entry id plus
 * cached title and file page (like quotes), so it still reads and jumps if the outline changes.
 */
export const ChapterTag = Node.create<ChapterTagOptions>({
  name: "chapterTag",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { onJump: () => {}, labelOf: (p) => String(p) };
  },

  addAttributes() {
    const attr = (name: string, fallback: string | number, number = false) => ({
      default: fallback,
      parseHTML: (el: HTMLElement) => {
        const v = el.getAttribute(`data-${name}`);
        return number ? Number(v) || 1 : (v ?? fallback);
      },
      renderHTML: (a: Record<string, unknown>) => ({ [`data-${name}`]: a[name === "entry-id" ? "entryId" : name === "book-id" ? "bookId" : name] }),
    });
    return {
      bookId: attr("book-id", ""),
      entryId: attr("entry-id", ""),
      title: attr("title", ""),
      page: attr("page", 1, true),
    };
  },

  parseHTML() {
    return [{ tag: "span[data-chapter-tag]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes({ "data-chapter-tag": "" }, HTMLAttributes), `@${node.attrs.title}`];
  },

  addNodeView() {
    const { onJump, labelOf } = this.options;
    return ({ node: initial }) => {
      const dom = document.createElement("span");
      dom.setAttribute("data-chapter-tag", "");
      dom.className = "chapter-tag";
      let attrs: Record<string, unknown> = initial.attrs;
      const render = () => {
        dom.textContent = `@${attrs.title} p.${labelOf(Number(attrs.page), String(attrs.bookId))}`;
      };
      render();
      dom.addEventListener("click", (event) => {
        event.preventDefault();
        onJump({ bookId: String(attrs.bookId), page: Number(attrs.page), entryId: String(attrs.entryId) });
      });
      return {
        dom,
        update: (updated) => {
          if (updated.type !== initial.type) return false;
          attrs = updated.attrs;
          render();
          return true;
        },
        stopEvent: () => true,
      };
    };
  },

  addCommands() {
    return {
      insertChapterTag: (attrs) => ({ commands }) => commands.insertContent([{ type: this.name, attrs }, { type: "text", text: " " }]),
    };
  },
});
