import { Extension, type Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

const LIFTED = "listExit.lifted";
const isList = (n: PmNode | null | undefined): n is PmNode => !!n && (n.type.name === "orderedList" || n.type.name === "bulletList");

/** Lifts the caret's item out of its list and notes what it became, so a Tab right after can put it back. */
function liftRemembering(editor: Editor, storage: Record<string, unknown>): boolean {
  const { $from } = editor.state.selection;
  let d = $from.depth;
  while (d > 0 && $from.node(d).type.name !== "listItem") d--;
  const item = $from.node(d);
  const plain = d > 0 && item.childCount > 0 && item.content.content.every((c) => c.type.name === "paragraph");
  storage.liftedParas = plain ? item.childCount : 1;
  storage.liftedCaret = plain ? $from.index(d) : 0;
  return editor.chain().liftListItem("listItem").setMeta(LIFTED, true).run();
}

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
        return liftRemembering(editor, this.storage);
      },
      // The second Backspace at an item's start (ListCues takes the first) lifts it out the same way, so Tab can
      // put the marker back. Mid-line carets and non-first paragraphs of an item keep the stock behaviour.
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== "paragraph" || $from.depth < 2) return false;
        const item = $from.node($from.depth - 1);
        if (item.type.name !== "listItem" || $from.index($from.depth - 1) !== 0) return false;
        return liftRemembering(editor, this.storage);
      },
      Tab: ({ editor }) => {
        // A line whose marker was taken off (Backspace) gets its marker back before Tab does anything else.
        const sel = editor.state.selection;
        if (sel.empty && sel.$from.depth >= 2 && sel.$from.parent.type.name === "paragraph") {
          const d = sel.$from.depth - 1;
          const li = sel.$from.node(d);
          if (li.type.name === "listItem" && li.attrs.noMarker && sel.$from.index(d) === 0) {
            this.storage.lifted = false;
            editor.view.dispatch(editor.state.tr.setNodeMarkup(sel.$from.before(d), undefined, { ...li.attrs, noMarker: false }));
            return true;
          }
        }
        const lifted = this.storage.lifted as boolean;
        this.storage.lifted = false;
        const { state } = editor;
        if (!lifted || !state.selection.empty) {
          if (!editor.isActive("listItem") || editor.can().sinkListItem("listItem")) return false;
          // The first item of a list cannot nest. When another list of the same kind sits right above, join onto it
          // so the item nests under that list's last item; otherwise do nothing, since an unhandled Tab would move
          // focus to the toolbar buttons.
          const { $from } = state.selection;
          if (!state.selection.empty) return true; // a selection is never indented here
          for (let d = $from.depth; d > 1; d--) {
            if ($from.node(d).type.name !== "listItem") continue;
            const list = $from.node(d - 1);
            const at = $from.index(d - 1) === 0 ? $from.index(d - 2) : 0;
            const above = at > 0 ? $from.node(d - 2).child(at - 1) : null;
            if (above && isList(above) && above.type === list.type) {
              return editor.chain().command(({ tr }) => { tr.join($from.before(d - 1)); return true; }).sinkListItem("listItem").run() || true;
            }
            // Nothing to join: indent it one more level inside an invisible placeholder item.
            const itemNode = $from.node(d);
            const itemStart = $from.before(d);
            const nodes = state.schema.nodes;
            const holder = nodes.listItem.create({ placeholder: true }, [nodes.paragraph.create(), list.type.create(list.attrs, itemNode)]);
            const tr = state.tr.replaceWith(itemStart, itemStart + itemNode.nodeSize, holder);
            // Holder opens (1), its empty paragraph (2), the inner list opens (1): the item, and the caret in it, move in by 4.
            tr.setSelection(TextSelection.create(tr.doc, $from.pos + 4));
            editor.view.dispatch(tr.scrollIntoView());
            return true;
          }
          return true;
        }
        const { $from } = state.selection;
        if ($from.depth !== 1 || $from.parent.type.name !== "paragraph") return false;
        const count = this.storage.liftedParas as number;
        const caretIdx = this.storage.liftedCaret as number;
        const first = $from.index(0) - caretIdx; // the lifted item's paragraphs run from here
        const above = first > 0 ? state.doc.child(first - 1) : null;
        if (first + count > state.doc.childCount) return false;
        const belowList = first + count < state.doc.childCount ? state.doc.child(first + count) : null;
        // An item lifted from the top of its list has no list above: it goes back to the start of the list below.
        if (!isList(above) && !isList(belowList)) return false;
        const paras: PmNode[] = [];
        for (let i = first; i < first + count; i++) {
          if (state.doc.child(i).type.name !== "paragraph") return false;
          paras.push(state.doc.child(i));
        }
        const paraStart = $from.before(1) - paras.slice(0, caretIdx).reduce((n, p) => n + p.nodeSize, 0);
        const paraEnd = paraStart + paras.reduce((n, p) => n + p.nodeSize, 0);
        const item = state.schema.nodes.listItem.create(null, paras);
        const before = paras.slice(0, caretIdx).reduce((n, p) => n + p.nodeSize, 0);
        const tr = state.tr.delete(paraStart, paraEnd);
        let itemStart: number; // where the item opens in the new document
        if (isList(above)) {
          itemStart = paraStart - 1; // the list ends where the paragraphs started: the item goes at its end
          tr.insert(itemStart, item);
          // The lift split the list in two when the item came from its middle: join the rest back on.
          if (belowList && belowList.type === above.type) tr.join(paraStart + item.nodeSize);
        } else {
          itemStart = paraStart + 1; // the list below now opens where the paragraphs were: the item goes first
          tr.insert(itemStart, item);
        }
        // Caret goes to the same place inside its paragraph (item open, earlier paragraphs, paragraph open).
        tr.setSelection(TextSelection.create(tr.doc, itemStart + 1 + before + 1 + $from.parentOffset));
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },
});
