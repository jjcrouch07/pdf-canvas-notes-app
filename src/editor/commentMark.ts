import { Mark, mergeAttributes } from "@tiptap/core";
import { Fragment, Slice, type MarkType, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/core";
import { Plugin, type EditorState } from "@tiptap/pm/state";
import { newId } from "../core/highlight";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    comment: {
      /** Comment on the selected text. Does nothing on an empty selection. */
      setComment: (attrs: { text: string; id?: string }) => ReturnType;
      /** Change a comment's text; whitespace-only text removes it. */
      updateComment: (id: string, text: string) => ReturnType;
      removeComment: (id: string) => ReturnType;
      /** Comment on the selection with empty text, then call `onAdd` with the new id so the box can open for typing. */
      addComment: () => ReturnType;
    };
  }
}

export interface CommentRange { id: string; text: string; from: number; to: number }

export interface CommentOptions {
  /** Called with the new comment's id after the Mod-Alt-m shortcut adds one. */
  onAdd: (id: string) => void;
}

/** The full extent of the comment `id`, across nodes and paragraphs; null if the text it covered is gone. */
export function commentById(state: EditorState, id: string): CommentRange | null {
  let found: CommentRange | null = null;
  state.doc.descendants((node, pos) => {
    const mark = node.marks.find((m) => m.type.name === "comment" && m.attrs.id === id);
    if (!mark) return;
    const to = pos + node.nodeSize;
    found = found ? { ...found, from: Math.min(found.from, pos), to: Math.max(found.to, to) } : { id, text: String(mark.attrs.text ?? ""), from: pos, to };
  });
  return found;
}

/** The comment on the character at `pos` (the one just after it), or null. */
export function commentAt(state: EditorState, pos: number): CommentRange | null {
  if (pos < 0 || pos >= state.doc.content.size) return null;
  const mark = state.doc.nodeAt(pos)?.marks.find((m) => m.type.name === "comment");
  return mark ? commentById(state, String(mark.attrs.id)) : null;
}

/**
 * Save what was typed in a comment's box. Blank text (including a new comment left empty) removes the comment; unchanged
 * text changes nothing. With `collapse`, the selection moves to the end of the commented text so the next keystroke
 * does not replace it (which would delete the comment).
 */
export function commitComment(editor: Editor, id: string, text: string, collapse: boolean): void {
  const r = commentById(editor.state, id);
  if (!r) return;
  if (text.trim() === "" || text !== r.text) editor.commands.updateComment(id, text);
  if (collapse) {
    const end = commentById(editor.state, id)?.to ?? r.to;
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, Math.min(end, editor.state.doc.content.size))));
  }
}

function stripMark(frag: Fragment, type: MarkType): Fragment {
  const out: PMNode[] = [];
  frag.forEach((n) => {
    if (n.isInline) out.push(n.mark(type.removeFromSet(n.marks)));
    else out.push(n.copy(stripMark(n.content, type)));
  });
  return Fragment.fromArray(out);
}

export const Comment = Mark.create<CommentOptions>({
  name: "comment",
  inclusive: false,

  addOptions() {
    return { onAdd: () => {} };
  },

  addAttributes() {
    return {
      id: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-comment-id") },
      text: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-comment-text") ?? "" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-comment]" }];
  },

  renderHTML({ mark, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-comment": "", "data-comment-id": mark.attrs.id, "data-comment-text": mark.attrs.text }), 0];
  },

  addCommands() {
    return {
      setComment: (attrs) => ({ state, tr, dispatch }) => {
        const { from, to, empty } = state.selection;
        if (empty) return false;
        if (dispatch) dispatch(tr.addMark(from, to, this.type.create({ id: attrs.id ?? newId(), text: attrs.text })));
        return true;
      },
      addComment: () => ({ commands, state }) => {
        if (state.selection.empty) return false;
        const id = newId();
        if (!commands.setComment({ text: "", id })) return false;
        this.options.onAdd(id);
        return true;
      },
      updateComment: (id, text) => ({ state, tr, dispatch }) => {
        const r = commentById(state, id);
        if (!r) return false;
        if (dispatch) {
          const blank = text.trim() === "";
          tr.doc.nodesBetween(r.from, r.to, (node, pos) => {
            const m = node.marks.find((x) => x.type === this.type && x.attrs.id === id);
            if (!m) return;
            const a = Math.max(pos, r.from), b = Math.min(pos + node.nodeSize, r.to);
            if (blank) tr.removeMark(a, b, m);
            else tr.addMark(a, b, this.type.create({ id, text }));
          });
          dispatch(tr);
        }
        return true;
      },
      removeComment: (id) => ({ state, tr, dispatch }) => {
        const r = commentById(state, id);
        if (!r) return false;
        if (dispatch) {
          tr.doc.nodesBetween(r.from, r.to, (node, pos) => {
            const m = node.marks.find((x) => x.type === this.type && x.attrs.id === id);
            if (m) tr.removeMark(Math.max(pos, r.from), Math.min(pos + node.nodeSize, r.to), m);
          });
          dispatch(tr);
        }
        return true;
      },
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Alt-m": () => this.editor.commands.addComment() };
  },

  addProseMirrorPlugins() {
    const type = this.type;
    return [
      new Plugin({
        props: {
          /** A comment is about the text it was made on, so pasted text arrives without it. */
          transformPasted: (slice) => new Slice(stripMark(slice.content, type), slice.openStart, slice.openEnd),
        },
      }),
    ];
  },
});
