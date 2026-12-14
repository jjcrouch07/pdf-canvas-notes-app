import { Extension, type Editor } from "@tiptap/core";
import { Fragment, type Node as PmNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";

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
 * Tab on an item that has sub-items moves only that line one level in: its sub-items stay where they are, now siblings of
 * it. The item goes under the item above it (joining the list right above first when it is the first of its list), or,
 * with nothing above to go under, into an invisible placeholder item that holds the extra level. Returns null when the
 * caret's item has no sub-items (the stock Tab then applies).
 */
function indentLineOnly(state: EditorState): Transaction | null {
  const { $from, empty } = state.selection;
  if (!empty) return null;
  let d = $from.depth;
  while (d > 1 && $from.node(d).type.name !== "listItem") d--;
  const item = $from.node(d);
  if (d < 2 || item.type.name !== "listItem" || $from.index(d) !== 0 || item.childCount < 2 || !isList(item.lastChild)) return null;
  const subs = item.lastChild;
  const own = item.copy(item.content.cut(0, item.content.size - subs.nodeSize));
  const moved = Fragment.from(own).append(subs.content);
  const tr = state.tr;
  let itemPos = $from.before(d);
  let list = $from.node(d - 1);
  let at = $from.index(d - 1);
  if (at === 0) {
    const aboveList = $from.index(d - 2) > 0 ? $from.node(d - 2).child($from.index(d - 2) - 1) : null;
    if (aboveList && isList(aboveList) && aboveList.type === list.type) {
      tr.join($from.before(d - 1)); // the item now has the list's last item above it
      itemPos = tr.mapping.map(itemPos);
      list = tr.doc.resolve(itemPos).parent;
      at = tr.doc.resolve(itemPos).index();
    } else {
      // Nothing to go under: one more level of indent inside an invisible placeholder item.
      const nodes = state.schema.nodes;
      const holder = nodes.listItem.create({ placeholder: true }, [nodes.paragraph.create(), list.type.create(list.attrs, moved)]);
      tr.replaceWith(itemPos, itemPos + item.nodeSize, holder);
      return tr.setSelection(TextSelection.create(tr.doc, itemPos + 4 + ($from.pos - itemPos))).scrollIntoView();
    }
  }
  const prev = list.child(at - 1);
  const tail = prev.lastChild;
  const joinTail = prev.childCount > 1 && !!tail && tail.type === list.type;
  const newPrev = joinTail
    ? prev.copy(prev.content.replaceChild(prev.childCount - 1, tail.copy(tail.content.append(moved))))
    : prev.copy(prev.content.addToEnd(list.type.create(list.attrs, moved)));
  const prevStart = itemPos - prev.nodeSize;
  tr.replaceWith(prevStart, itemPos + item.nodeSize, newPrev);
  const ownStart = prevStart + newPrev.nodeSize - 2 - moved.size; // prev's close and the inner list's close are the 2
  return tr.setSelection(TextSelection.create(tr.doc, ownStart + ($from.pos - $from.before(d)))).scrollIntoView();
}

/**
 * Shift+Tab on a nested item that has sub-items moves only that line out, to the level of the item it sat under. Its
 * sub-items keep their indent (an invisible placeholder holds the level they skip) and the items after it keep theirs
 * (they end up under it). Returns null when the caret's item is not nested or has no sub-items: the stock lift applies.
 */
function outdentLineOnly(state: EditorState): Transaction | null {
  const { $from, empty } = state.selection;
  if (!empty) return null;
  let d = $from.depth;
  while (d > 1 && $from.node(d).type.name !== "listItem") d--;
  if (d < 3 || $from.node(d).type.name !== "listItem" || $from.node(d - 2).type.name !== "listItem") return null;
  const item = $from.node(d);
  const subs = item.lastChild;
  if ($from.index(d) !== 0 || item.childCount < 2 || !isList(subs)) return null;
  const list = $from.node(d - 1); // the list the item sits in, inside the item it is nested under
  const parent = $from.node(d - 2);
  if (!isList(parent.lastChild) || parent.lastChild !== list) return null; // the list must be the parent item's last child
  const at = $from.index(d - 1);
  const before: PmNode[] = [];
  const after: PmNode[] = [];
  list.forEach((c, _o, i) => { if (i < at) before.push(c); else if (i > at) after.push(c); });
  const nodes = state.schema.nodes;
  const parentKids: PmNode[] = [];
  parent.forEach((c, _o, i) => { if (i < parent.childCount - 1) parentKids.push(c); });
  if (before.length) parentKids.push(list.type.create(list.attrs, before));
  const keptParent = parent.copy(Fragment.from(parentKids));
  const own = item.content.cut(0, item.content.size - subs.nodeSize);
  const holder = nodes.listItem.create({ placeholder: true }, [nodes.paragraph.create(), subs]);
  const below = [holder, ...after];
  const moved = item.type.create(item.attrs, own.append(Fragment.from(list.type.create(list.attrs, below))));
  const parentPos = $from.before(d - 2);
  const tr = state.tr.replaceWith(parentPos, $from.after(d - 2), Fragment.from([keptParent, moved]));
  return tr.setSelection(TextSelection.create(tr.doc, parentPos + keptParent.nodeSize + ($from.pos - $from.before(d)))).scrollIntoView();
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
    // Tab moves an item with everything under it (stock); Cmd+] moves only the line, its sub-items staying put.
    const tab = (editor: Editor, lineOnly: boolean): boolean => {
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
        const line = lineOnly ? indentLineOnly(editor.state) : null;
        if (line) {
          this.storage.lifted = false;
          editor.view.dispatch(line);
          return true;
        }
        const lifted = this.storage.lifted as boolean;
        this.storage.lifted = false;
        const { state } = editor;
        if (!lifted || !state.selection.empty) {
          if (!editor.isActive("listItem")) return false;
          if (editor.can().sinkListItem("listItem")) return lineOnly ? false : editor.commands.sinkListItem("listItem"); // lineOnly: the stock Tab does it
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
        // The lifted paragraphs sit directly in the document or in a table cell: `box` is that container.
        if ($from.depth < 1 || $from.parent.type.name !== "paragraph") return false;
        const bd = $from.depth - 1;
        const box = $from.node(bd);
        if (bd > 0 && box.type.name !== "noteCell") return false;
        const count = this.storage.liftedParas as number;
        const caretIdx = this.storage.liftedCaret as number;
        const first = $from.index(bd) - caretIdx; // the lifted item's paragraphs run from here
        const above = first > 0 ? box.child(first - 1) : null;
        if (first + count > box.childCount) return false;
        const belowList = first + count < box.childCount ? box.child(first + count) : null;
        // An item lifted from the top of its list has no list above: it goes back to the start of the list below.
        if (!isList(above) && !isList(belowList)) return false;
        const paras: PmNode[] = [];
        for (let i = first; i < first + count; i++) {
          if (box.child(i).type.name !== "paragraph") return false;
          paras.push(box.child(i));
        }
        const paraStart = $from.before(bd + 1) - paras.slice(0, caretIdx).reduce((n, p) => n + p.nodeSize, 0);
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
    };
    return {
      // Plain Tab and Shift+Tab move only the line the caret is on (sub-items keep their indent). Ctrl+Tab and
      // Ctrl+Shift+Tab move the item together with everything under it.
      "Shift-Tab": ({ editor }) => {
        if (!editor.isActive("listItem")) return false;
        const line = outdentLineOnly(editor.state);
        if (line) {
          editor.view.dispatch(line);
          return true;
        }
        return liftRemembering(editor, this.storage);
      },
      "Ctrl-Shift-Tab": ({ editor }) => (editor.isActive("listItem") ? liftRemembering(editor, this.storage) : false),
      // The second Backspace at an item's start (ListCues takes the first) lifts it out the same way, so Tab can
      // put the marker back. Mid-line carets and non-first paragraphs of an item keep the stock behaviour.
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== "paragraph" || $from.depth < 2) return false;
        const item = $from.node($from.depth - 1);
        if (item.type.name !== "listItem" || $from.index($from.depth - 1) !== 0) return false;
        return liftRemembering(editor, this.storage);
      },
      Tab: ({ editor }) => tab(editor, true),
      "Ctrl-Tab": ({ editor }) => tab(editor, false),
    };
  },
});
