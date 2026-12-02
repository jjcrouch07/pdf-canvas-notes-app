import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/** Font attributes of the first text in a list item, as marker CSS variables (empty when that text has no font set). */
function firstTextStyle(item: PmNode): string {
  // Custom properties inherit, so every item states all three; `initial` keeps a nested item from taking its parent's font.
  let family = "initial", size = "initial", color = "initial";
  let done = false;
  item.descendants((node) => {
    if (done) return false;
    if (!node.isText) return;
    done = true;
    const mark = node.marks.find((m) => m.type.name === "textStyle");
    const a = (mark?.attrs ?? {}) as Record<string, string | null>;
    if (a.fontFamily) family = a.fontFamily;
    if (a.fontSize) size = a.fontSize;
    if (a.color) color = a.color;
    return false;
  });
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
            state.doc.descendants((node, pos) => {
              if (node.type.name !== "listItem") return;
              const style = firstTextStyle(node);
              out.push(Decoration.node(pos, pos + node.nodeSize, { style }));
            });
            return DecorationSet.create(state.doc, out);
          },
        },
      }),
    ];
  },
});
