import { Extension } from "@tiptap/core";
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
        if (!at) return false;
        const from = state.selection.from;
        // Index 0: split the paragraph, staying in the item. Later: split the item too, so the next item starts here.
        const depth = at.index === 0 ? 1 : 2;
        const tr = state.tr.split(from, depth);
        tr.setSelection(TextSelection.create(tr.doc, from + depth * 2));
        editor.view.dispatch(tr.scrollIntoView());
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
