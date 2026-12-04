import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";
import { liftTarget } from "@tiptap/pm/transform";

/** Where the caret sits in a list item: the item's paragraph at `index` (0 is the item's own text, above 0 is a continuation). */
function inItem(state: EditorState): { index: number } | null {
  const { $from, $to } = state.selection;
  if ($from.parent !== $to.parent || $from.parent.type.name !== "paragraph" || $from.depth < 2) return null;
  if ($from.node($from.depth - 1).type.name !== "listItem") return null;
  return { index: $from.index($from.depth - 1) };
}

const isList = (n: PmNode | null | undefined): n is PmNode => !!n && (n.type.name === "orderedList" || n.type.name === "bulletList");

/**
 * Selected top-level paragraphs sitting directly below a list move into that list's deepest last item, as
 * continuation paragraphs; a list that follows them joins the first. Returns null when the selection doesn't qualify.
 */
function moveBelowList(state: EditorState) {
  const { $from, $to, empty } = state.selection;
  if (empty || $from.depth !== 1 || $to.depth !== 1) return null; // a bare caret keeps the stock hard break
  const first = $from.index(0);
  const last = $to.index(0);
  const { doc } = state;
  const list = first > 0 ? doc.child(first - 1) : null;
  if (!isList(list)) return null;
  const paras: PmNode[] = [];
  for (let i = first; i <= last; i++) {
    if (doc.child(i).type.name !== "paragraph") return null;
    paras.push(doc.child(i).type.create({ ...doc.child(i).attrs, indent: 0 }, doc.child(i).content, doc.child(i).marks));
  }
  const start = $from.before(1);
  const end = $to.after(1);
  const listPos = start - list.nodeSize;
  // Walk down to the deepest last item; `insertAt` ends up at the end of its content.
  let node = list;
  let pos = listPos;
  let insertAt = 0;
  for (;;) {
    const item = node.lastChild;
    if (!item) return null;
    const itemEnd = pos + node.nodeSize - 2; // end of the item's content
    const tail = item.lastChild;
    if (isList(tail)) {
      node = tail;
      pos = itemEnd - tail.nodeSize;
    } else {
      insertAt = itemEnd;
      break;
    }
  }
  const tr = state.tr.delete(start, end).insert(insertAt, paras);
  const caret = insertAt + paras.reduce((n, para) => n + para.nodeSize, 0) - 1;
  const next = end < doc.content.size ? doc.nodeAt(end) : null;
  if (isList(next) && next.type === list.type) tr.join(listPos + list.nodeSize + (caret + 1 - insertAt));
  return tr.setSelection(TextSelection.create(tr.doc, caret));
}

/**
 * Continuation paragraphs: unnumbered paragraphs that live inside a list item, so the numbering never breaks.
 * Shift+Enter moves from an item's text to a continuation, and from a continuation on to the next item.
 */
export const ListContinuation = Extension.create({
  name: "listContinuation",
  priority: 210, // above StyledOrderedList's Enter (200), ListItem's Enter and HardBreak's Shift-Enter
  addKeyboardShortcuts() {
    return {
      "Shift-Enter": ({ editor }) => {
        const { state } = editor;
        const at = inItem(state);
        if (!at) {
          const moved = moveBelowList(state);
          if (moved) {
            editor.view.dispatch(moved.scrollIntoView());
            return true;
          }
          // A selection across several blocks would be replaced by a hard break, losing the text: leave it be.
          const { $from, $to, empty } = state.selection;
          return !empty && $from.parent !== $to.parent;
        }
        const from = state.selection.from;
        const marks = state.storedMarks ?? state.selection.$from.marks(); // so the next typed text keeps its formatting
        // Index 0: split the paragraph, staying in the item. Later: split the item too, so the next item starts here.
        const depth = at.index === 0 ? 1 : 2;
        const tr = state.tr.split(from, depth);
        tr.setSelection(TextSelection.create(tr.doc, from + depth * 2)).ensureMarks(marks);
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
      // A line under an item is plain text (often code): Tab types a tab character, as in any paragraph, instead of
      // nesting the whole item (or doing nothing when the item has nothing above it to nest under).
      Tab: ({ editor }) => {
        const at = inItem(editor.state);
        if (!at || at.index === 0) return false;
        return editor.commands.insertTab();
      },
      Enter: ({ editor }) => {
        const { state } = editor;
        const at = inItem(state);
        if (!at || at.index === 0) return false;
        const { $from } = state.selection;
        if (state.selection.empty && $from.parent.content.size === 0) {
          // Empty continuation: lift it out of the list (the lift splits the list and item if more follows).
          const range = $from.blockRange();
          const target = range ? liftTarget(range) : null;
          if (!range || target == null) return false;
          editor.view.dispatch(state.tr.lift(range, target).scrollIntoView());
          return true;
        }
        return editor.commands.splitBlock();
      },
    };
  },
});
