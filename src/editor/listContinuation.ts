import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";
import { liftTarget } from "@tiptap/pm/transform";
import { MAX_INDENT } from "./indent";

/** Where the caret sits in a list item: the item's paragraph at `index` (0 is the item's own text, above 0 is a continuation). */
function inItem(state: EditorState): { index: number } | null {
  const { $from, $to } = state.selection;
  if ($from.parent !== $to.parent || $from.parent.type.name !== "paragraph" || $from.depth < 2) return null;
  if ($from.node($from.depth - 1).type.name !== "listItem") return null;
  return { index: $from.index($from.depth - 1) };
}

/**
 * The new line gets no tab stops (its other attributes stay). Normally that is the paragraph holding the caret after the
 * split; when the split was at the start of existing text, the text stays put with its stops and the empty line above
 * (opening at `emptyAbove`) is the new one.
 */
function clearStops(tr: Transaction, emptyAbove?: number): void {
  const pos = emptyAbove ?? tr.doc.resolve(tr.selection.from).before();
  const node = tr.doc.nodeAt(pos)!;
  tr.setNodeMarkup(pos, undefined, { ...node.attrs, tabStops: [], tabKinds: {} });
}

/** A caret at offset 0 of a paragraph that has text: Shift+Enter then opens an empty line above it. */
const atTextStart = (state: EditorState): boolean => state.selection.empty && state.selection.$from.parentOffset === 0 && state.selection.$from.parent.content.size > 0;

const isList = (n: PmNode | null | undefined): n is PmNode => !!n && (n.type.name === "orderedList" || n.type.name === "bulletList");

/** Positions of the paragraphs a non-empty selection covers when every one is a continuation paragraph; otherwise null. */
function selectedContinuations(state: EditorState): { pos: number; indent: number }[] | null {
  const { from, to, empty } = state.selection;
  if (empty) return null;
  const found: { pos: number; indent: number }[] = [];
  let ok = true;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!ok || !node.isTextblock) return;
    const $pos = state.doc.resolve(pos);
    const inContinuation = node.type.name === "paragraph" && $pos.parent.type.name === "listItem" && $pos.index() > 0;
    if (inContinuation) found.push({ pos, indent: (node.attrs.indent as number | undefined) ?? 0 });
    else ok = false;
  });
  return ok && found.length > 0 ? found : null;
}

/** Indents (+1) or outdents (-1) the continuation paragraphs a selection covers, within 0..MAX_INDENT. */
function shiftContinuations(state: EditorState, delta: 1 | -1) {
  const paras = selectedContinuations(state);
  if (!paras) return null;
  const tr = state.tr;
  for (const { pos, indent } of paras) {
    const next = Math.max(0, Math.min(MAX_INDENT, indent + delta));
    if (next !== indent) tr.setNodeMarkup(pos, undefined, { ...state.doc.nodeAt(pos)!.attrs, indent: next });
  }
  return tr;
}

/** With a bare caret in an indented continuation paragraph, one indent level removed from it; otherwise null. */
function outdentCaretLine(state: EditorState, onlyAtStart: boolean) {
  const { $from, empty } = state.selection;
  const at = inItem(state);
  if (!empty || !at || at.index === 0) return null;
  if (onlyAtStart && $from.parentOffset !== 0) return null;
  const indent = ($from.parent.attrs.indent as number | undefined) ?? 0;
  if (indent <= 0) return null;
  return state.tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, indent: indent - 1 });
}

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
          if (!empty && (!$from.sameParent($to) || !$from.parent.isTextblock)) return true;
          if ($from.parent.type.name !== "paragraph") return false;
          // A new line below, with no tab stops (indent and typing format carry over).
          const marks = state.storedMarks ?? $from.marks();
          const above = atTextStart(state);
          const tr = state.tr.deleteSelection();
          tr.split(tr.mapping.map($to.pos));
          clearStops(tr, above ? $from.pos - 1 : undefined);
          tr.ensureMarks(marks);
          editor.view.dispatch(tr.scrollIntoView());
          return true;
        }
        const from = state.selection.from;
        const marks = state.storedMarks ?? state.selection.$from.marks(); // so the next typed text keeps its formatting
        // Index 0: split the paragraph, staying in the item. Later: split the item too, so the next item starts here.
        const depth = at.index === 0 ? 1 : 2;
        const tr = state.tr.split(from, depth);
        tr.setSelection(TextSelection.create(tr.doc, from + depth * 2));
        clearStops(tr, atTextStart(state) ? from - 1 : undefined);
        tr.ensureMarks(marks);
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
      // A line under an item is plain text (often code): Tab types a tab character, as in any paragraph, instead of
      // nesting the whole item (or doing nothing when the item has nothing above it to nest under).
      // With lines selected, Tab indents them all (the text is never replaced) and Shift+Tab outdents them.
      Tab: ({ editor }) => {
        const shifted = shiftContinuations(editor.state, 1);
        if (shifted) {
          if (shifted.docChanged) editor.view.dispatch(shifted);
          return true;
        }
        const at = inItem(editor.state);
        if (!at || at.index === 0) return false;
        return editor.commands.insertTab();
      },
      // Shift+Tab: outdent the selected lines, or the line the caret is on; only an unindented line leaves the list.
      "Shift-Tab": ({ editor }) => {
        const line = outdentCaretLine(editor.state, false);
        if (line) {
          editor.view.dispatch(line);
          return true;
        }
        const shifted = shiftContinuations(editor.state, -1);
        if (!shifted) return false;
        if (shifted.docChanged) editor.view.dispatch(shifted);
        return true;
      },
      // Backspace at the start of an indented line takes one indent level off instead of joining it to the line above.
      Backspace: ({ editor }) => {
        const line = outdentCaretLine(editor.state, true);
        if (!line) return false;
        editor.view.dispatch(line);
        return true;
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
