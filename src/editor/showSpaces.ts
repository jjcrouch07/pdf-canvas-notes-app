import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    showSpaces: {
      toggleShowSpaces: () => ReturnType;
    };
  }
}

/** Plugin state: whether the editing marks are on. A view setting only: never saved, never part of undo. */
export const showSpacesKey = new PluginKey<boolean>("showSpaces");

/**
 * "Show spaces": a dot over every space and an arrow on every tab, drawn by decorations and CSS only so no width or
 * position changes (the tab layout in tabNode.ts must read the same with the marks on or off).
 */
export const ShowSpaces = Extension.create({
  name: "showSpaces",
  addCommands() {
    return {
      toggleShowSpaces: () => ({ state, dispatch }) => {
        if (dispatch) dispatch(state.tr.setMeta(showSpacesKey, !showSpacesKey.getState(state)).setMeta("addToHistory", false));
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key: showSpacesKey,
        state: {
          init: () => false,
          apply: (tr, on) => (tr.getMeta(showSpacesKey) as boolean | undefined) ?? on,
        },
        props: {
          decorations: (state) => {
            if (!showSpacesKey.getState(state)) return DecorationSet.empty;
            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.isText) {
                const text = node.text ?? "";
                for (let i = 0; i < text.length; i++) if (text[i] === " " || text[i] === " ") decos.push(Decoration.inline(pos + i, pos + i + 1, { class: "show-space" }));
              } else if (node.type.name === "tab") decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "show-tab" }));
              return true;
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
