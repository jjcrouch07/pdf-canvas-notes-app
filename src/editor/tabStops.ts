import { Extension, type CommandProps } from "@tiptap/core";

/** Tab stops sit on an eighth-inch grid (12 px at 96 dpi). */
export const TAB_SNAP_PX = 12;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabStops: {
      addTabStop: (px: number) => ReturnType;
      removeTabStop: (px: number) => ReturnType;
    };
  }
}

/** The grid position for a requested stop, or null when it cannot be a stop. */
const onGrid = (px: number): number | null => {
  if (!Number.isFinite(px)) return null;
  const g = Math.round(px / TAB_SNAP_PX) * TAB_SNAP_PX;
  return g >= TAB_SNAP_PX ? g : null;
};

const parse = (raw: string | null): number[] => {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isFinite(n)) : [];
  } catch { return []; }
};

/** Per-paragraph tab stops, in unzoomed px from the text's left edge. Left tabs only. */
export const TabStops = Extension.create({
  name: "tabStops",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          tabStops: {
            default: [],
            parseHTML: (el) => parse(el.getAttribute("data-tab-stops")),
            renderHTML: (attrs) => ((attrs.tabStops as number[]).length ? { "data-tab-stops": JSON.stringify(attrs.tabStops) } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const edit = (change: (stops: number[]) => number[]) => ({ state, tr, dispatch }: CommandProps) => {
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
        if (node.type.name !== "paragraph" && node.type.name !== "heading") return;
        const before = (node.attrs.tabStops as number[]) ?? [];
        const after = change(before);
        if (after.length !== before.length || after.some((n, i) => n !== before[i])) tr.setNodeMarkup(pos, undefined, { ...node.attrs, tabStops: after });
      });
      if (dispatch && tr.docChanged) dispatch(tr);
      return true;
    };
    return {
      addTabStop: (px: number) => {
        const g = onGrid(px);
        return g === null ? () => false : edit((s) => (s.includes(g) ? s : [...s, g].sort((a, b) => a - b)));
      },
      removeTabStop: (px: number) => edit((s) => s.filter((n) => n !== px)),
    };
  },
});
