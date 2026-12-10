import { Extension, type CommandProps } from "@tiptap/core";
import { exactStop, kindAt, parseTabKinds, pruneKinds, withKind, type TabKind, type TabKinds } from "../core/tabKinds";
import { blockRange, tabBlocks } from "./tabRuns";

/** Tab stops sit on an eighth-inch grid (12 px at 96 dpi). */
export const TAB_SNAP_PX = 12;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabStops: {
      /** Add a stop to the selected lines; `kind` sets how text lines up on it (a stop the line already has keeps its kind when none is given). */
      addTabStop: (px: number, kind?: TabKind) => ReturnType;
      removeTabStop: (px: number) => ReturnType;
      /** Add a stop at exactly `px` (whole px, no grid snap, at most `max`) to the selected lines. */
      addTabStopExact: (px: number, max: number, kind?: TabKind) => ReturnType;
      /** Change the kind of `stop` on the selected lines that have it. */
      setTabStopKind: (o: { stop: number; kind: TabKind }) => ReturnType;
      /** Add `stop` to lines a..b (indexes into `tabBlocks`). */
      addTabStopToBlocks: (o: { stop: number; a: number; b: number; kind?: TabKind }) => ReturnType;
      removeTabStopFromBlocks: (o: { stop: number; a: number; b: number }) => ReturnType;
      /** Move a stop to a new position on lines a..b; it keeps its kind. */
      moveTabStopInBlocks: (o: { from: number; to: number; a: number; b: number }) => ReturnType;
      /** A rail's ends moved: the stop now covers a..b instead of oldA..oldB. Lines that gain it get `kind`; only lines with that same kind lose it, so a neighbouring rail on the same stop is never touched. */
      /** Change the kind of `stop` on lines a..b. */
      setTabStopKindInBlocks: (o: { stop: number; kind: TabKind; a: number; b: number }) => ReturnType;
      /** Move `from` to exactly `to` (whole px, 1..max) on lines a..b, keeping its kind; false when `to` is not a valid position. */
      moveTabStopExact: (o: { from: number; to: number; a: number; b: number; max: number }) => ReturnType;
      /** The selected lines take the stops and kinds of the line above them; false when there is none to copy. */
      matchStopsAbove: () => ReturnType;
      resizeTabStop: (o: { stop: number; oldA: number; oldB: number; a: number; b: number; kind?: TabKind }) => ReturnType;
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

interface Stops { stops: number[]; kinds: TabKinds }
const same = (a: Stops, b: Stops): boolean =>
  a.stops.length === b.stops.length && a.stops.every((n, i) => n === b.stops[i]) && JSON.stringify(a.kinds) === JSON.stringify(b.kinds);
const read = (attrs: Record<string, unknown>): Stops => {
  const stops = (attrs.tabStops as number[] | undefined) ?? [];
  return { stops, kinds: pruneKinds(parseTabKinds(attrs.tabKinds), stops) };
};
const withStop = (s: number[], g: number): number[] => (s.includes(g) ? s : [...s, g].sort((x, y) => x - y));

/** Per-paragraph tab stops, in unzoomed px from the text's left edge, each with a kind (left unless `tabKinds` says otherwise). */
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
          /** px -> "center" | "right" | "decimal"; a stop with no entry is a left stop (so notes from before kinds load unchanged). */
          tabKinds: {
            default: {},
            parseHTML: (el) => parseTabKinds(el.getAttribute("data-tab-kinds")),
            renderHTML: (attrs) => (Object.keys(parseTabKinds(attrs.tabKinds)).length ? { "data-tab-kinds": JSON.stringify(parseTabKinds(attrs.tabKinds)) } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const edit = (change: (s: Stops) => Stops, skipTables = false) => ({ state, tr, dispatch }: CommandProps) => {
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
        if (skipTables && (node.type.name === "table" || node.type.name === "tableCell" || node.type.name === "tableHeader")) return false;
        if (node.type.name !== "paragraph" && node.type.name !== "heading") return;
        const before = read(node.attrs);
        const after = change(before);
        if (!same(before, after)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, tabStops: after.stops, tabKinds: pruneKinds(after.kinds, after.stops) });
      });
      if (dispatch && tr.docChanged) dispatch(tr);
      return true;
    };
    /** Edit the stops of lines lo..hi, skipping table cells. `change` gets a line's index and stops. */
    const editBlocks = (lo: number, hi: number, change: (s: Stops, i: number) => Stops) => ({ state, tr, dispatch }: CommandProps) => {
      const blocks = tabBlocks(state.doc);
      for (let i = Math.max(0, lo); i <= Math.min(hi, blocks.length - 1); i++) {
        const blk = blocks[i];
        if (blk.inTable) continue;
        const before = { stops: blk.stops, kinds: blk.kinds };
        const after = change(before, i);
        if (same(before, after)) continue;
        const node = state.doc.nodeAt(blk.pos);
        if (node) tr.setNodeMarkup(blk.pos, undefined, { ...node.attrs, tabStops: after.stops, tabKinds: pruneKinds(after.kinds, after.stops) });
      }
      if (dispatch && tr.docChanged) dispatch(tr);
      return true;
    };
    /** Add `g`; `kind` (when given) sets its kind, otherwise a stop the line already has keeps its own. */
    const add = (s: Stops, g: number, kind?: TabKind): Stops => ({ stops: withStop(s.stops, g), kinds: kind ? withKind(s.kinds, g, kind) : s.kinds });
    const drop = (s: Stops, stop: number): Stops => ({ stops: s.stops.filter((n) => n !== stop), kinds: withKind(s.kinds, stop, "left") });
    return {
      addTabStopToBlocks: ({ stop, a, b, kind }) => {
        const g = onGrid(stop);
        return g === null ? () => false : editBlocks(a, b, (s) => add(s, g, kind));
      },
      removeTabStopFromBlocks: ({ stop, a, b }) => editBlocks(a, b, (s) => drop(s, stop)),
      moveTabStopInBlocks: ({ from, to, a, b }) => {
        const g = onGrid(to);
        return g === null ? () => false : editBlocks(a, b, (s) => (s.stops.includes(from) ? add(drop(s, from), g, kindAt(s.kinds, from)) : s));
      },
      setTabStopKindInBlocks: ({ stop, kind, a, b }) => editBlocks(a, b, (s) => (s.stops.includes(stop) ? { stops: s.stops, kinds: withKind(s.kinds, stop, kind) } : s)),
      moveTabStopExact: ({ from, to, a, b, max }) => {
        const g = exactStop(to, max);
        if (g === null) return () => false;
        // Landing on a stop a line already has would merge the two and lose one.
        const taken = (props: CommandProps) => tabBlocks(props.state.doc).slice(Math.max(0, a), b + 1).some((blk) => !blk.inTable && blk.stops.includes(from) && g !== from && blk.stops.includes(g));
        return (props) => !taken(props) && editBlocks(a, b, (s) => (s.stops.includes(from) ? add(drop(s, from), g, kindAt(s.kinds, from)) : s))(props);
      },
      matchStopsAbove: () => (props) => {
        const blocks = tabBlocks(props.state.doc);
        const range = blockRange(blocks, props.state.selection.from, props.state.selection.to);
        if (!range || range[0] === 0) return false;
        const above = blocks[range[0] - 1];
        if (above.inTable || above.stops.length === 0) return false;
        return editBlocks(range[0], range[1], () => ({ stops: above.stops, kinds: above.kinds }))(props);
      },
      resizeTabStop: ({ stop, oldA, oldB, a, b, kind }) =>
        editBlocks(Math.min(a, oldA), Math.max(b, oldB), (s, i) => (i >= a && i <= b ? (s.stops.includes(stop) ? s : add(s, stop, kind ?? "left")) : s.stops.includes(stop) && kindAt(s.kinds, stop) === (kind ?? "left") ? drop(s, stop) : s)),
      addTabStop: (px: number, kind?: TabKind) => {
        const g = onGrid(px);
        return g === null ? () => false : edit((s) => add(s, g, kind));
      },
      addTabStopExact: (px: number, max: number, kind?: TabKind) => {
        const g = exactStop(px, max);
        return g === null ? () => false : edit((s) => add(s, g, kind), true);
      },
      removeTabStop: (px: number) => edit((s) => drop(s, px)),
      setTabStopKind: ({ stop, kind }) => edit((s) => (s.stops.includes(stop) ? { stops: s.stops, kinds: withKind(s.kinds, stop, kind) } : s)),
    };
  },
});
