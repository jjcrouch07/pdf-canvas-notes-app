import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

const LIFTED = "listExit.lifted";
const isList = (n: PmNode | null | undefined): boolean => !!n && (n.type.name === "orderedList" || n.type.name === "bulletList");

/**
 * Shift+Tab lifts a list item out of its list. If that left the text as a plain paragraph, Tab (with nothing typed
 * in between) puts it back at the end of the list it came from, instead of inserting a tab character.
 */
export const ListExit = Extension.create({
  name: "listExit",
  priority: 150, // before ListItem's own Shift-Tab and the Tab node's Tab
  addStorage() {
    return { lifted: false };
  },
  // The lift's own transaction carries the meta and raises the flag; any other change or caret move clears it.
  onTransaction({ transaction }) {
    if (transaction.getMeta(LIFTED)) this.storage.lifted = true;
    else if (transaction.docChanged || transaction.selectionSet) this.storage.lifted = false;
  },
  addKeyboardShortcuts() {
    return {
      "Shift-Tab": ({ editor }) => {
        if (!editor.isActive("listItem")) return false;
        return editor.chain().liftListItem("listItem").setMeta(LIFTED, true).run();
      },
      Tab: ({ editor }) => {
        const lifted = this.storage.lifted as boolean;
        this.storage.lifted = false;
        const { state } = editor;
        if (!lifted || !state.selection.empty) return false;
        const { $from } = state.selection;
        if ($from.depth !== 1 || $from.parent.type.name !== "paragraph") return false;
        const index = $from.index(0);
        const above = index > 0 ? state.doc.child(index - 1) : null;
        if (!above || !isList(above)) return false;
        const paraStart = $from.before(1);
        const paraEnd = $from.after(1);
        const listEnd = paraStart; // the list ends where the paragraph starts
        const item = state.schema.nodes.listItem.create(null, $from.parent);
        const tr = state.tr.delete(paraStart, paraEnd).insert(listEnd - 1, item);
        // The lift split the list in two when the item came from its middle: join the rest back on.
        const below = index + 1 < state.doc.childCount ? state.doc.child(index + 1) : null;
        if (below && below.type === above.type) tr.join(paraStart + item.nodeSize);
        // Caret goes to the same place inside the moved paragraph (list end - 1, then item open, paragraph open).
        const offset = $from.parentOffset;
        tr.setSelection(TextSelection.create(tr.doc, listEnd - 1 + 2 + offset));
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },
});
