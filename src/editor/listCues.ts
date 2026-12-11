import { Extension } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

interface CueState { /** Start position of the item whose marker is highlighted, waiting for a second Backspace. */ armed: number | null }
const key = new PluginKey<CueState>("listCues");

/** The innermost list item around the caret: its start position and size, or null outside lists. */
function activeItem(state: EditorState): { pos: number; size: number } | null {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d);
    if (node.type.name === "listItem") return { pos: $from.before(d), size: node.nodeSize };
  }
  return null;
}

/**
 * Visual cues for lists, as decorations only: a side bar on the item the caret is in (including the paragraphs
 * under it), so it is clear whether you are in a list, under an item, or outside. Also, Backspace at the very start of
 * a non-empty item first highlights its marker; a second Backspace takes the marker off (the item keeps its place,
 * its sub-items and the items below stay where they are, and Tab puts the marker back). Typing or moving the caret
 * cancels the highlight.
 */
export const ListCues = Extension.create({
  name: "listCues",
  priority: 210,
  addGlobalAttributes() {
    return [
      {
        types: ["listItem"],
        attributes: {
          // The item's number or bullet is hidden (Backspace at its start); the item stays where it is in the list.
          noMarker: {
            default: false,
            parseHTML: (el) => el.hasAttribute("data-no-marker"),
            renderHTML: (attrs) => (attrs.noMarker ? { "data-no-marker": "" } : {}),
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: (): CueState => ({ armed: null }),
          apply(tr, value): CueState {
            const meta = tr.getMeta(key) as CueState | undefined;
            if (meta) return meta;
            if (tr.getMeta("blur")) return { armed: null }; // the highlight must not outlive the editor's focus
            return tr.docChanged || tr.selectionSet ? { armed: null } : value;
          },
        },
        props: {
          decorations(state) {
            const item = activeItem(state);
            if (!item) return null;
            const armed = key.getState(state)?.armed === item.pos;
            const cls = armed ? "li-active li-marker-armed" : "li-active";
            return DecorationSet.create(state.doc, [Decoration.node(item.pos, item.pos + item.size, { class: cls })]);
          },
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { state } = editor;
        const { $from, empty } = state.selection;
        // An empty bullet with a sibling next to it: Backspace deletes it. The stock behaviour lifts it a level at a
        // time and drags the siblings below it along as its children, so it never goes away.
        if (empty && $from.parent.type.name === "paragraph" && $from.parent.content.size === 0 && $from.depth >= 3) {
          const item = $from.node($from.depth - 1);
          const list = $from.node($from.depth - 2);
          if (item.type.name === "listItem" && item.childCount === 1 && $from.index($from.depth - 1) === 0 && list.childCount > 1 && (list.type.name === "orderedList" || list.type.name === "bulletList")) {
            const from = $from.before($from.depth - 1);
            const tr = state.tr.delete(from, $from.after($from.depth - 1));
            // To the end of the line above; the first of a list's items has only its parent's line above it.
            const target = from > 0 ? Math.max(0, from - 1) : 0;
            editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(target)), -1)).scrollIntoView());
            return true;
          }
        }
        // The empty first line of a marker-less item, with more lines under it: delete just that line. The next line
        // becomes the item's first, and the rest of the item (its lines and nested items) stays where it is.
        if (empty && $from.parent.type.name === "paragraph" && $from.parent.content.size === 0 && $from.depth >= 2) {
          const item = $from.node($from.depth - 1);
          if (item.type.name === "listItem" && item.attrs.noMarker && $from.index($from.depth - 1) === 0 && item.childCount > 1 && item.child(1).type.name === "paragraph") {
            const tr = state.tr.delete($from.before(), $from.after());
            editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.before() + 1)).scrollIntoView());
            return true;
          }
        }
        if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== "paragraph" || $from.parent.content.size === 0) return false;
        if ($from.depth < 2 || $from.node($from.depth - 1).type.name !== "listItem" || $from.index($from.depth - 1) !== 0) return false;
        const item = $from.node($from.depth - 1);
        if (item.attrs.noMarker) return false; // no marker left to take off: the normal Backspace
        const pos = $from.before($from.depth - 1);
        if (key.getState(state)?.armed === pos) {
          // Second press: only the marker goes. Nothing is lifted, so what is nested under the item stays nested.
          editor.view.dispatch(state.tr.setNodeMarkup(pos, undefined, { ...item.attrs, noMarker: true }));
          return true;
        }
        editor.view.dispatch(state.tr.setMeta(key, { armed: pos }));
        return true;
      },
    };
  },
});
