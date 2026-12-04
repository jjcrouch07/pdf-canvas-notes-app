import { Extension } from "@tiptap/core";
import type { Mark, Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * Font attributes of the first text in a list item, as marker CSS variables (empty when that text has no font set).
 * An item with no text yet takes `pending`, the marks the next typed character will get (a new item inherits them on Enter).
 */
function firstTextStyle(item: PmNode, pending: readonly Mark[] | null): string {
  // Custom properties inherit, so every item states all three; `initial` keeps a nested item from taking its parent's font.
  let family = "initial", size = "initial", color = "initial";
  let done = false;
  const apply = (marks: readonly Mark[]) => {
    const a = (marks.find((m) => m.type.name === "textStyle")?.attrs ?? {}) as Record<string, string | null>;
    if (a.fontFamily) family = a.fontFamily;
    if (a.fontSize) size = a.fontSize;
    if (a.color) color = a.color;
  };
  item.descendants((node) => {
    if (done) return false;
    if (!node.isText) return;
    done = true;
    apply(node.marks);
    return false;
  });
  if (!done && pending) apply(pending);
  return `--marker-font-family: ${family};--marker-font-size: ${size};--marker-color: ${color};`;
}

/**
 * The marker (number or bullet) belongs to the list item, not to its text, so it ignores the font set on the text.
 * The item carries the first text's font, size and colour as CSS variables that `li::marker` reads (see styles.css), so the marker matches without restyling the item's other text.
 */
export const ListItemFont = Extension.create({
  name: "listItemFont",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("listItemFont"),
        props: {
          decorations(state) {
            const out: Decoration[] = [];
            const { from, empty } = state.selection;
            state.doc.descendants((node, pos) => {
              if (node.type.name !== "listItem") return;
              // Only the item holding the caret can have a pending font.
              const pending = empty && from > pos && from < pos + node.nodeSize ? state.storedMarks : null;
              const style = firstTextStyle(node, pending);
              out.push(Decoration.node(pos, pos + node.nodeSize, { style }));
            });
            return DecorationSet.create(state.doc, out);
          },
        },
      }),
    ];
  },
});
