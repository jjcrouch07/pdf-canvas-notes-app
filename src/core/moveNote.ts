import type { JSONContent } from "@tiptap/core";
import { newId } from "./highlight";
import { deleteNote } from "./notebookOps";
import type { NotebookData, NotePage } from "./types";

/**
 * Chapter tags and highlight quotes point at textbooks and highlights of the notebook they were written in, so
 * they cannot follow a note elsewhere. A tag becomes its title as text; a quote becomes a plain block quote.
 */
export function stripLinks(doc: JSONContent): JSONContent {
  const walk = (node: JSONContent): JSONContent[] => {
    if (node.type === "chapterTag") {
      const title = String(node.attrs?.title ?? "");
      return title ? [{ type: "text", text: title }] : [];
    }
    if (node.type === "highlightQuote") {
      const t = String(node.attrs?.text ?? "");
      return [{ type: "blockquote", content: [{ type: "paragraph", ...(t ? { content: [{ type: "text", text: t }] } : {}) }] }];
    }
    if (!node.content) return [node];
    return [{ ...node, content: node.content.flatMap(walk) }];
  };
  return walk(structuredClone(doc))[0];
}

/** Appends the page to the target's order. A page id the target already uses gets a fresh one. */
export function insertNote(target: NotebookData, page: NotePage): NotebookData {
  const id = target.pages[page.id] ? newId() : page.id;
  return { ...target, order: [...target.order, id], pages: { ...target.pages, [id]: { ...page, id } } };
}

/** Moves a note between two notebooks' data (pure). Null when the note is not in the source. */
export function moveNote(source: NotebookData, target: NotebookData, id: string): { source: NotebookData; target: NotebookData; page: NotePage } | null {
  const page = source.pages[id];
  if (!page) return null;
  const moved: NotePage = { ...page, doc: stripLinks(page.doc) };
  const nextTarget = insertNote(target, moved);
  const placed = nextTarget.pages[nextTarget.order[nextTarget.order.length - 1]];
  return { source: deleteNote(source, id).data, target: nextTarget, page: placed };
}
