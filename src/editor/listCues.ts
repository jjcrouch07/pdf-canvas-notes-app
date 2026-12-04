import { Extension } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const key = new PluginKey("listCues");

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
 * under it), so it is clear whether you are in a list, under an item, or outside.
 */
export const ListCues = Extension.create({
  name: "listCues",
  priority: 210,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        props: {
          decorations(state) {
            const item = activeItem(state);
            if (!item) return null;
            return DecorationSet.create(state.doc, [Decoration.node(item.pos, item.pos + item.size, { class: "li-active" })]);
          },
        },
      }),
    ];
  },
});
