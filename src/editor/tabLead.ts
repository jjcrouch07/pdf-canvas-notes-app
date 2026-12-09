import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { parseTabKinds } from "../core/tabKinds";

const lead = (): HTMLElement => {
  const el = document.createElement("span");
  el.className = "tab-lead";
  el.setAttribute("contenteditable", "false");
  el.setAttribute("aria-hidden", "true");
  return el;
};

/**
 * A zero-width spacer at the start of every segment (the line start, and right after each tab or line break) of a line that has a right
 * stop. The tab layout (tabNode.ts) widens the one before a label so the label ends on the right stop. Display only: it
 * is a decoration, so it is never saved, copied, or part of undo.
 */
export const TabLead = Extension.create({
  name: "tabLead",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("tabLead"),
        props: {
          decorations: (state) => {
            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (!node.isTextblock) return true;
              if (Object.values(parseTabKinds(node.attrs.tabKinds)).includes("right")) {
                const widget = (at: number) => decos.push(Decoration.widget(at, lead, { side: -1, key: "tab-lead" }));
                widget(pos + 1);
                node.forEach((child, offset) => { if (child.type.name === "tab" || child.type.name === "hardBreak") widget(pos + 1 + offset + child.nodeSize); });
              }
              return false;
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
