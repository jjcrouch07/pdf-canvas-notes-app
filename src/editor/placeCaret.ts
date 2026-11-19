import type { Editor, JSONContent } from "@tiptap/core";
import { nextTabStop } from "./tabNode";

/** Where a double-click on empty page space puts the caret, and what it takes to get a line there. */
export type Placement =
  | { kind: "below"; paragraphs: number; tabs: number }
  | { kind: "eol"; pos: number; tabs: number }
  | { kind: "line"; pos: number };

const MAX_TABS = 40;
const MAX_LINES = 60;
/** A click this far (or nearer) before a stop still counts as reaching it. */
const TAB_REACH_SLACK = 8;

/** Blank lines needed to reach a click `gap` px below the last block, given its bottom margin and the pitch of one line. */
export function blankLinesBelow(gap: number, margin: number, pitch: number): number {
  if (gap <= margin || pitch <= 0) return 0;
  return Math.min(MAX_LINES, Math.ceil((gap - margin) / pitch));
}

/** How many tabs carry text that ends at `fromX` to the last stop at or just before `targetX` (all unzoomed px). */
export function tabsToReach(fromX: number, targetX: number, stops: readonly number[]): number {
  let x = fromX, n = 0;
  while (n < MAX_TABS) {
    const next = nextTabStop(x, stops);
    if (next > targetX + TAB_REACH_SLACK) break;
    x = next;
    n++;
  }
  return n;
}

/** Add `n` empty paragraphs at the end of the note, leaving the selection where it is. */
export function appendBlankLines(editor: Editor, n: number): void {
  if (n <= 0) return;
  const { from, to } = editor.state.selection; // inserting at the end would carry the caret there
  editor.commands.insertContentAt(editor.state.doc.content.size, Array.from({ length: n }, () => ({ type: "paragraph" })));
  editor.commands.setTextSelection({ from, to });
}

/**
 * Take back up to `max` empty paragraphs from the end of the note, stopping at the first line that has content (or at
 * the line numbered `keep`, which stays). Returns how many were removed. Used when a rail dragged below the text is pulled back.
 */
export function dropTrailingBlankLines(editor: Editor, keep: number, max: number): number {
  let removed = 0;
  while (removed < max) {
    const doc = editor.state.doc;
    const idx = doc.childCount - 1;
    const node = doc.child(idx);
    if (idx <= keep || node.type.name !== "paragraph" || node.content.size > 0) break;
    editor.commands.deleteRange({ from: doc.content.size - node.nodeSize, to: doc.content.size });
    removed++;
  }
  return removed;
}

/** Blank lines needed to reach a screen height below the last block of the note (0 when it is not below it). */
export function linesBelowLast(editor: Editor, clientY: number): number {
  const dom = editor.view.dom as HTMLElement;
  const box = dom.getBoundingClientRect();
  const scale = dom.offsetWidth ? box.width / dom.offsetWidth : 1;
  const last = dom.lastElementChild as HTMLElement | null;
  if (!last || !scale) return 0;
  const margin = (parseFloat(getComputedStyle(last).marginBottom) || 6) * scale;
  const line = (parseFloat(getComputedStyle(dom).lineHeight) || 26) * scale;
  return blankLinesBelow(clientY - last.getBoundingClientRect().bottom, margin, line + margin);
}

const tabs = (n: number): JSONContent[] => Array.from({ length: n }, () => ({ type: "tab" }));

/** Make a placement happen: one undo step for the edit, then the caret. */
export function applyPlacement(editor: Editor, p: Placement): void {
  if (p.kind === "line") { editor.chain().focus().setTextSelection(p.pos).run(); return; }
  if (p.kind === "eol") {
    if (p.tabs > 0) editor.commands.insertContentAt(p.pos, tabs(p.tabs));
    editor.chain().focus().setTextSelection(p.pos + p.tabs).run();
    return;
  }
  const blank: JSONContent[] = Array.from({ length: p.paragraphs }, () => ({ type: "paragraph" }));
  if (p.tabs > 0) blank[blank.length - 1] = { type: "paragraph", content: tabs(p.tabs) };
  editor.commands.insertContentAt(editor.state.doc.content.size, blank);
  editor.chain().focus().setTextSelection(editor.state.doc.content.size - 1).run();
}

/**
 * Work out what a double-click at the given screen point should do, or null to leave it to the browser (a double-click
 * on text selects a word). Below the last block it adds blank lines down to the click; right of a line's end it adds
 * tabs out to the click; in the page margins it moves the caret to the start or end of the line there.
 */
export function planPlacement(editor: Editor, clientX: number, clientY: number): Placement | null {
  const view = editor.view;
  const dom = view.dom as HTMLElement;
  const box = dom.getBoundingClientRect();
  const scale = dom.offsetWidth ? box.width / dom.offsetWidth : 1;
  const last = dom.lastElementChild as HTMLElement | null;
  if (!last || !scale) return null;
  const x = (clientX - box.left) / scale;

  const below = linesBelowLast(editor, clientY);
  if (below > 0) return { kind: "below", paragraphs: below, tabs: tabsToReach(0, x, []) };

  const hit = view.posAtCoords({ left: Math.min(Math.max(clientX, box.left + 2), box.right - 2), top: clientY });
  if (!hit) return null;
  const $pos = view.state.doc.resolve(hit.pos);
  if (!$pos.parent.isTextblock) return null;
  const end = view.coordsAtPos($pos.end());
  if (clientY < end.top - 2 || clientY > end.bottom + 2) return null;
  if (clientX < box.left) return { kind: "line", pos: $pos.start() };
  if (clientX > box.right) return { kind: "line", pos: $pos.end() };
  if (clientX <= end.right + 8 || $pos.depth !== 1) return null;
  const stops = ($pos.parent.attrs.tabStops as number[] | undefined) ?? [];
  const n = tabsToReach((end.right - box.left) / scale, x, stops);
  return { kind: "eol", pos: $pos.end(), tabs: n };
}

/**
 * Handle a double-click on the note page. Returns true when it placed the caret. With `force` (the click landed on an
 * overlay such as a tab rail, so the browser did nothing) a click on text puts the caret at the nearest character.
 */
export function placeCaretAt(editor: Editor, clientX: number, clientY: number, force = false): boolean {
  if (editor.isDestroyed) return false;
  let plan = planPlacement(editor, clientX, clientY);
  if (!plan && force) {
    const hit = editor.view.posAtCoords({ left: clientX, top: clientY });
    if (hit) plan = { kind: "line", pos: hit.pos };
  }
  if (!plan) return false;
  applyPlacement(editor, plan);
  return true;
}
