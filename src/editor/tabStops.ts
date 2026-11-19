import { Extension, type CommandProps } from "@tiptap/core";
import { tabBlocks } from "./tabRuns";

/** Tab stops sit on an eighth-inch grid (12 px at 96 dpi). */
export const TAB_SNAP_PX = 12;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabStops: {
      addTabStop: (px: number) => ReturnType;
      removeTabStop: (px: number) => ReturnType;
      /** Add `stop` to lines a..b (indexes into `tabBlocks`). */
      addTabStopToBlocks: (o: { stop: number; a: number; b: number }) => ReturnType;
      removeTabStopFromBlocks: (o: { stop: number; a: number; b: number }) => ReturnType;
      /** Move a stop to a new position on lines a..b. */
      moveTabStopInBlocks: (o: { from: number; to: number; a: number; b: number }) => ReturnType;
      /** A rail's ends moved: the stop now covers a..b instead of oldA..oldB. */
      resizeTabStop: (o: { stop: number; oldA: number; oldB: number; a: number; b: number }) => ReturnType;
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
    /** Edit the stops of lines lo..hi, skipping table cells. `change` gets a line's index and stops. */
    const editBlocks = (lo: number, hi: number, change: (stops: number[], i: number) => number[]) => ({ state, tr, dispatch }: CommandProps) => {
      const blocks = tabBlocks(state.doc);
      for (let i = Math.max(0, lo); i <= Math.min(hi, blocks.length - 1); i++) {
        const blk = blocks[i];
        if (blk.inTable) continue;
        const after = change(blk.stops, i);
        if (after.length === blk.stops.length && after.every((n, k) => n === blk.stops[k])) continue;
        const node = state.doc.nodeAt(blk.pos);
        if (node) tr.setNodeMarkup(blk.pos, undefined, { ...node.attrs, tabStops: after });
      }
      if (dispatch && tr.docChanged) dispatch(tr);
      return true;
    };
    const withStop = (s: number[], g: number): number[] => (s.includes(g) ? s : [...s, g].sort((x, y) => x - y));
    return {
      addTabStopToBlocks: ({ stop, a, b }) => {
        const g = onGrid(stop);
        return g === null ? () => false : editBlocks(a, b, (s) => withStop(s, g));
      },
      removeTabStopFromBlocks: ({ stop, a, b }) => editBlocks(a, b, (s) => s.filter((n) => n !== stop)),
      moveTabStopInBlocks: ({ from, to, a, b }) => {
        const g = onGrid(to);
        return g === null ? () => false : editBlocks(a, b, (s) => (s.includes(from) ? withStop(s.filter((n) => n !== from), g) : s));
      },
      resizeTabStop: ({ stop, oldA, oldB, a, b }) => editBlocks(Math.min(a, oldA), Math.max(b, oldB), (s, i) => (i >= a && i <= b ? withStop(s, stop) : s.filter((n) => n !== stop))),
      addTabStop: (px: number) => {
        const g = onGrid(px);
        return g === null ? () => false : edit((s) => (s.includes(g) ? s : [...s, g].sort((a, b) => a - b)));
      },
      removeTabStop: (px: number) => edit((s) => s.filter((n) => n !== px)),
    };
  },
});
