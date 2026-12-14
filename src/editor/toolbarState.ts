import type { Editor } from "@tiptap/core";
import { pruneKinds, type TabKinds } from "../core/tabKinds";
import { showSpacesKey } from "./showSpaces";
import { cellFormat, type CellFormat } from "./noteTable/format";
import { cellOps, type CellOps } from "./noteTable/structure";
import { tabBlocks, blockRange } from "./tabRuns";

/** The stops every selected line has, so the ruler only shows what is true of the whole selection. */
function selectionStops(e: Editor | null): number[] {
  if (!e) return [];
  const blocks = tabBlocks(e.state.doc);
  const range = blockRange(blocks, e.state.selection.from, e.state.selection.to);
  if (!range) return [];
  const [lo, hi] = range;
  return blocks[lo].stops.filter((s) => blocks.slice(lo, hi + 1).every((b) => b.inTable || b.stops.includes(s)));
}

/** The kinds of the first selected line's stops that the ruler shows (when lines disagree, the first line decides). */
function selectionKinds(e: Editor | null, stops: readonly number[]): TabKinds {
  if (!e) return {};
  const blocks = tabBlocks(e.state.doc);
  const range = blockRange(blocks, e.state.selection.from, e.state.selection.to);
  return range ? pruneKinds(blocks[range[0]].kinds, stops) : {};
}

/**
 * True when the selected text does not all share one value of a mark attribute (some unmarked, or two different values).
 * A caret is never mixed. A mark with no value counts as its own value, distinct from no mark.
 */
function markMixed(e: Editor | null, markName: "textStyle" | "highlight", attr: "fontFamily" | "fontSize" | "color"): boolean {
  if (!e || e.state.selection.empty) return false;
  const { from, to } = e.state.selection;
  const seen = new Set<string | null>();
  e.state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const mark = node.marks.find((m) => m.type.name === markName);
    seen.add(mark ? ((mark.attrs[attr] as string | null | undefined) ?? "") : null);
  });
  return seen.size > 1;
}

export interface ToolbarState {
  bold: boolean; italic: boolean; underline: boolean; strike: boolean; bullets: boolean; numbers: boolean;
  style: "h1" | "h2" | "h3" | "p"; words: number;
  align: "left" | "center" | "right";
  fontFamily: string | null; fontMixed: boolean; fontSize: number | null; sizeMixed: boolean; color: string | null; colorMixed: boolean; highlight: string | null; highlightMixed: boolean;
  indent: number; tabStops: number[]; tabKinds: TabKinds; inTable: boolean; cell: CellFormat | null; cellOps: CellOps | null; showSpaces: boolean; canUndo: boolean; canRedo: boolean;
}

/**
 * What the toolbar shows for the current selection. useEditorState can hand this a destroyed editor
 * (its snapshot keeps the old one after the editor is replaced), and a destroyed editor has no schema,
 * so treat it like no editor.
 */
export function toolbarState(editor: Editor | null): ToolbarState {
  const e = editor && !editor.isDestroyed ? editor : null;
  const text = e?.getAttributes("textStyle") ?? {};
  const size = parseFloat(String(text.fontSize ?? ""));
  const tabStops = selectionStops(e);
  return {
    bold: !!e?.isActive("bold"), italic: !!e?.isActive("italic"), underline: !!e?.isActive("underline"), strike: !!e?.isActive("strike"),
    bullets: !!e?.isActive("bulletList"), numbers: !!e?.isActive("orderedList"),
    style: e?.isActive("heading", { level: 1 }) ? "h1" : e?.isActive("heading", { level: 2 }) ? "h2" : e?.isActive("heading", { level: 3 }) ? "h3" : "p",
    words: (e?.getText().trim().match(/\S+/g) ?? []).length,
    align: e?.isActive({ textAlign: "center" }) ? "center" : e?.isActive({ textAlign: "right" }) ? "right" : "left",
    fontFamily: (text.fontFamily as string | undefined) ?? null,
    fontMixed: markMixed(e, "textStyle", "fontFamily"),
    fontSize: Number.isFinite(size) ? size : null,
    sizeMixed: markMixed(e, "textStyle", "fontSize"),
    color: (text.color as string | undefined) ?? null,
    colorMixed: markMixed(e, "textStyle", "color"),
    highlight: (e?.getAttributes("highlight").color as string | undefined) ?? null,
    highlightMixed: markMixed(e, "highlight", "color"),
    indent: Number(e?.state.selection.$from.parent.attrs.indent ?? 0) || 0,
    tabStops,
    tabKinds: selectionKinds(e, tabStops),
    inTable: !!e?.isActive("noteTable"), cell: e ? cellFormat(e.state) : null, cellOps: e ? cellOps(e.state) : null, showSpaces: !!(e && showSpacesKey.getState(e.state)),
    canUndo: !!e?.can().undo(), canRedo: !!e?.can().redo(),
  };
}
