import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { kindAt, parseTabKinds, pruneKinds, type TabKind, type TabKinds } from "../core/tabKinds";

/** A line that can carry tab stops: a paragraph or heading, at any depth (lists included). */
export interface TabBlock { pos: number; size: number; stops: number[]; kinds: TabKinds; inTable: boolean }
/** Consecutive lines (indexes into the block list) that all have `stop` with the same kind: one rail. */
export interface TabRun { stop: number; kind: TabKind; a: number; b: number }

const isLine = (name: string): boolean => name === "paragraph" || name === "heading";
const isCell = (name: string): boolean => name === "tableCell" || name === "tableHeader";

/** Every paragraph and heading in document order. Lines in table cells are flagged: their stops are measured from the table, so rails skip them. */
export function tabBlocks(doc: PMNode): TabBlock[] {
  const out: TabBlock[] = [];
  doc.descendants((node, pos) => {
    if (!isLine(node.type.name)) return true;
    const $pos = doc.resolve(pos);
    let inTable = false;
    for (let d = $pos.depth; d > 0 && !inTable; d--) inTable = isCell($pos.node(d).type.name);
    const stops = (node.attrs.tabStops as number[] | undefined) ?? [];
    out.push({ pos, size: node.nodeSize, stops, kinds: pruneKinds(parseTabKinds(node.attrs.tabKinds), stops), inTable });
    return false;
  });
  return out;
}

/** Rails: for each stop, the runs of consecutive lines that have it with one kind. Sorted by stop, then position. */
export function tabRuns(blocks: readonly TabBlock[]): TabRun[] {
  const all = new Set<number>();
  for (const b of blocks) if (!b.inTable) for (const s of b.stops) all.add(s);
  const out: TabRun[] = [];
  for (const stop of [...all].sort((x, y) => x - y)) {
    let start = -1;
    let kind: TabKind = "left";
    for (let i = 0; i <= blocks.length; i++) {
      const has = i < blocks.length && !blocks[i].inTable && blocks[i].stops.includes(stop);
      const k: TabKind = has ? kindAt(blocks[i].kinds, stop) : kind;
      if (start >= 0 && (!has || k !== kind)) { out.push({ stop, kind, a: start, b: i - 1 }); start = -1; }
      if (has && start < 0) { start = i; kind = k; }
    }
  }
  return out;
}

/** The first and last line a selection touches, or null when it touches none (for example, it is in a table). */
export function blockRange(blocks: readonly TabBlock[], from: number, to: number): [number, number] | null {
  const end = Math.max(to, from + 1);
  let lo = -1, hi = -1;
  blocks.forEach((b, i) => {
    if (b.inTable || b.pos >= end || b.pos + b.size <= from) return;
    if (lo < 0) lo = i;
    hi = i;
  });
  return lo < 0 ? null : [lo, hi];
}

/** What a stop dropped on line `hit` applies to: the whole selection when the drop is inside it, otherwise just that line. */
export function pullRange(hit: number, selection: [number, number] | null): [number, number] {
  return selection && hit >= selection[0] && hit <= selection[1] ? selection : [hit, hit];
}

/** The lines a stop dropped at screen height `clientY` would land on, or null when nothing droppable is there. */
export function pullTarget(editor: Editor, clientY: number): [number, number] | null {
  const view = editor.view;
  const box = view.dom.getBoundingClientRect();
  const hit = view.posAtCoords({ left: box.left + 8, top: clientY });
  if (!hit) return null;
  const blocks = tabBlocks(editor.state.doc);
  const i = blocks.findIndex((b) => !b.inTable && hit.pos >= b.pos && hit.pos <= b.pos + b.size);
  if (i < 0) return null;
  const { from, to } = editor.state.selection;
  return pullRange(i, blockRange(blocks, from, to));
}

/** Which lines an edit to `stop` hits: a caret scopes the stop's whole column (its run), a selection only the selected lines. */
export interface StopScope { stop: number; mode: "column" | "selection"; a: number; b: number }

export function stopScope(blocks: readonly TabBlock[], from: number, to: number, stop: number): StopScope | null {
  const range = blockRange(blocks, from, to);
  if (!range) return null;
  if (to > from) return { stop, mode: "selection", a: range[0], b: range[1] };
  const run = tabRuns(blocks).find((r) => r.stop === stop && r.a <= range[0] && range[0] <= r.b);
  return run ? { stop, mode: "column", a: run.a, b: run.b } : null;
}

/** "Column · 5 lines", "Selection · lines 2–3" (line numbers start at 1). */
export function scopeLabel(s: StopScope): string {
  const n = s.b - s.a + 1;
  if (s.mode === "column") return `Column · ${n} ${n === 1 ? "line" : "lines"}`;
  return n === 1 ? `Selection · line ${s.a + 1}` : `Selection · lines ${s.a + 1}–${s.b + 1}`;
}
