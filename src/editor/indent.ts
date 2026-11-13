import { Extension, type CommandProps } from "@tiptap/core";

/** One indent level, in unzoomed CSS px (a quarter inch). */
export const INDENT_PX = 24;
export const MAX_INDENT = 8;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    indent: {
      indentMore: () => ReturnType;
      indentLess: () => ReturnType;
      setIndent: (level: number) => ReturnType;
    };
  }
}

const clamp = (n: number): number => Math.max(0, Math.min(MAX_INDENT, Math.round(n)));

/** Paragraph and heading indent as a level attribute; inside a list, indenting nests the item instead. */
export const Indent = Extension.create({
  name: "indent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => clamp((parseFloat(el.style.marginLeft) || 0) / INDENT_PX),
            renderHTML: (attrs) => (attrs.indent > 0 ? { style: `margin-left: ${attrs.indent * INDENT_PX}px` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const shift = (delta: 1 | -1) => () => ({ editor, commands, state, tr, dispatch }: CommandProps) => {
      if (editor.isActive("listItem")) return delta === 1 ? commands.sinkListItem("listItem") : commands.liftListItem("listItem");
      const { from, to } = state.selection;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.name !== "paragraph" && node.type.name !== "heading") return;
        const next = clamp((node.attrs.indent as number) + delta);
        if (next !== node.attrs.indent) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      });
      if (dispatch && tr.docChanged) dispatch(tr);
      return true;
    };
    const setIndent = (level: number) => ({ state, tr, dispatch }: CommandProps) => {
      const next = clamp(Number.isFinite(level) ? level : 0);
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
        if ((node.type.name === "paragraph" || node.type.name === "heading") && node.attrs.indent !== next) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      });
      if (dispatch && tr.docChanged) dispatch(tr);
      return true;
    };
    return { indentMore: shift(1), indentLess: shift(-1), setIndent };
  },
});
