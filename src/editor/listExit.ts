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
    // `lifted`: the last change was a Shift+Tab lift. `liftedParas` is how many paragraphs the lifted item became
    // (its text plus continuation paragraphs) and `liftedCaret` which of them held the caret.
    return { lifted: false, liftedParas: 1, liftedCaret: 0 };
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
        const { $from } = editor.state.selection;
        let d = $from.depth;
        while (d > 0 && $from.node(d).type.name !== "listItem") d--;
        const item = $from.node(d);
        const plain = d > 0 && item.childCount > 0 && item.content.content.every((c) => c.type.name === "paragraph");
        this.storage.liftedParas = plain ? item.childCount : 1;
        this.storage.liftedCaret = plain ? $from.index(d) : 0;
        return editor.chain().liftListItem("listItem").setMeta(LIFTED, true).run();
      },
      Tab: ({ editor }) => {
        const lifted = this.storage.lifted as boolean;
        this.storage.lifted = false;
        const { state } = editor;
        if (!lifted || !state.selection.empty) return false;
        const { $from } = state.selection;
        if ($from.depth !== 1 || $from.parent.type.name !== "paragraph") return false;
        const count = this.storage.liftedParas as number;
        const caretIdx = this.storage.liftedCaret as number;
        const first = $from.index(0) - caretIdx; // the lifted item's paragraphs run from here
        const above = first > 0 ? state.doc.child(first - 1) : null;
        if (!above || !isList(above) || first + count > state.doc.childCount) return false;
        const paras: PmNode[] = [];
        for (let i = first; i < first + count; i++) {
          if (state.doc.child(i).type.name !== "paragraph") return false;
          paras.push(state.doc.child(i));
        }
        const paraStart = $from.before(1) - paras.slice(0, caretIdx).reduce((n, p) => n + p.nodeSize, 0);
        const paraEnd = paraStart + paras.reduce((n, p) => n + p.nodeSize, 0);
        const listEnd = paraStart; // the list ends where the paragraphs start
        const item = state.schema.nodes.listItem.create(null, paras);
        const tr = state.tr.delete(paraStart, paraEnd).insert(listEnd - 1, item);
        // The lift split the list in two when the item came from its middle: join the rest back on.
        const below = first + count < state.doc.childCount ? state.doc.child(first + count) : null;
        if (below && below.type === above.type) tr.join(paraStart + item.nodeSize);
        // Caret goes to the same place inside its paragraph (list end - 1, item open, earlier paragraphs, paragraph open).
        const before = paras.slice(0, caretIdx).reduce((n, p) => n + p.nodeSize, 0);
        tr.setSelection(TextSelection.create(tr.doc, listEnd - 1 + 1 + before + 1 + $from.parentOffset));
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },
});
