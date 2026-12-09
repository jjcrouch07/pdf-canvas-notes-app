import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { kindLetter } from "../core/tabKinds";
import { snapTabStop } from "./ribbon/rulerGeometry";
import { appendBlankLines, dropTrailingBlankLines, linesBelowLast } from "../editor/placeCaret";
import { blockRange, pullTarget, tabBlocks, tabRuns, type TabRun } from "../editor/tabRuns";
import { TabKindMenu } from "./TabKindMenu";

interface Rail extends TabRun { top: number; height: number; active: boolean }
/** A stop picked by clicking its rail: Delete removes it and the arrow keys nudge it until another key or click. */
interface Picked { stop: number; a: number; b: number }
/** Screen px a press may move and still count as a click. */
const CLICK_SLOP = 4;

interface Props {
  editor: Editor | null;
  /** The notes zoom; changing it re-measures the rails. */
  zoom: number;
  /** A stop being pulled off the ruler: where it would land. */
  ghost: { px: number; clientY: number } | null;
  /** Width of the text column in unzoomed px, for snapping a rail that is dragged sideways. */
  contentPx: number;
  /** Lines a hovered "remove" menu item would strip the stop from: drawn as red dashed pieces. */
  preview?: { stop: number; a: number; b: number } | null;
  /** Largest stop position, unzoomed px. */
  max?: number;
  /** The picked stop changed (null when none). */
  onActive?: (p: Picked | null) => void;
}

/** Space above and below a rail for its end handles, so everything a rail paints stays inside its own box (a removed rail then repaints completely). */
const PAD = 6;
const inches = (px: number): string => (px / 96).toFixed(2).replace(/\.?0+$/, "");
const lines = (n: number): string => `${n} ${n === 1 ? "line" : "lines"}`;

/**
 * Dotted rails drawn through the note, one per run of consecutive lines that share a tab stop, so the reader can see
 * exactly which lines a stop covers. They are an overlay and never enter the document. Everything is measured from
 * the DOM and divided by the live scale, so CSS zoom needs no special case.
 */
export function TabRails({ editor, zoom, ghost, contentPx, preview = null, max = 624, onActive }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [rails, setRails] = useState<Rail[]>([]);
  const [originX, setOriginX] = useState(0);
  const [hover, setHover] = useState<TabRun | null>(null);
  const [picked, setPickedState] = useState<Picked | null>(null);
  const pickedRef = useRef<Picked | null>(null);
  const pickedSel = useRef<{ from: number; to: number } | null>(null);
  /** Rails take the pointer only while Command or Option is held, so plain clicks and drags always reach the text. */
  const [armed, setArmed] = useState(false);
  const [menu, setMenu] = useState<{ run: Picked & { kind: TabRun["kind"] }; left: number; top: number } | null>(null);
  const setPicked = useCallback((p: Picked | null) => { pickedRef.current = p; setPickedState(p); onActive?.(p); }, [onActive]);
  const frame = useRef(0);

  const measure = useCallback(() => {
    frame.current = 0;
    const host = box.current;
    if (!editor || editor.isDestroyed || !host) { setRails([]); return; }
    const wr = host.getBoundingClientRect();
    const scale = host.offsetWidth ? wr.width / host.offsetWidth : 1;
    if (!scale) return;
    const blocks = tabBlocks(editor.state.doc);
    const rect = (i: number) => (editor.view.nodeDOM(blocks[i].pos) as HTMLElement | null)?.getBoundingClientRect();
    const out: Rail[] = [];
    const caret = blockRange(blocks, editor.state.selection.from, editor.state.selection.to);
    for (const run of tabRuns(blocks)) {
      const top = rect(run.a), bottom = rect(run.b);
      const active = !!caret && caret[0] >= run.a && caret[1] <= run.b;
      if (top && bottom) out.push({ ...run, top: (top.top - wr.top) / scale, height: (bottom.bottom - top.top) / scale, active });
    }
    setOriginX((editor.view.dom.getBoundingClientRect().left - wr.left) / scale);
    setRails(out);
  }, [editor]);

  const schedule = useCallback(() => { if (!frame.current) frame.current = requestAnimationFrame(measure); }, [measure]);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.on("transaction", schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(editor.view.dom);
    schedule();
    return () => { editor.off("transaction", schedule); ro.disconnect(); if (frame.current) cancelAnimationFrame(frame.current); frame.current = 0; };
  }, [editor, schedule]);
  useEffect(schedule, [zoom, schedule]);

  useEffect(() => {
    const sync = (e: KeyboardEvent) => setArmed(e.metaKey || e.altKey);
    const off = () => setArmed(false);
    window.addEventListener("keydown", sync); window.addEventListener("keyup", sync); window.addEventListener("blur", off);
    return () => { window.removeEventListener("keydown", sync); window.removeEventListener("keyup", sync); window.removeEventListener("blur", off); };
  }, []);

  // A picked stop owns Delete and the arrow keys until something else happens.
  useEffect(() => {
    if (!picked || !editor || editor.isDestroyed) return;
    const keys = (e: KeyboardEvent) => {
      const p = pickedRef.current;
      if (!p) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.closest?.(".mk-menu"))) return;
      if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(e.key)) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault(); e.stopPropagation();
        editor.commands.removeTabStopFromBlocks({ stop: p.stop, a: p.a, b: p.b });
        setPicked(null);
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); e.stopPropagation();
        const to = p.stop + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 1);
        if (to >= 1 && to <= max && editor.commands.moveTabStopExact({ from: p.stop, to, a: p.a, b: p.b, max })) setPicked({ ...p, stop: to });
      } else setPicked(null);
    };
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement | null)?.closest?.(".tab-rail")) setPicked(null); };
    const moved = () => {
      const s = editor.state.selection, was = pickedSel.current;
      if (!was || s.from !== was.from || s.to !== was.to) setPicked(null);
    };
    window.addEventListener("keydown", keys, true);
    window.addEventListener("pointerdown", away, true);
    editor.on("selectionUpdate", moved);
    return () => { window.removeEventListener("keydown", keys, true); window.removeEventListener("pointerdown", away, true); editor.off("selectionUpdate", moved); };
  }, [picked, editor, max, setPicked]);

  /** The line index under a screen height, clamped to the first and last line. */
  const indexAt = (clientY: number): number => {
    if (!editor) return 0;
    const blocks = tabBlocks(editor.state.doc);
    let best = 0, dist = Infinity;
    blocks.forEach((b, i) => {
      const r = (editor.view.nodeDOM(b.pos) as HTMLElement | null)?.getBoundingClientRect();
      if (!r || b.inTable) return;
      const d = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      if (d < dist) { dist = d; best = i; }
    });
    return best;
  };
  const scaleOf = () => { const h = box.current; return h && h.offsetWidth ? h.getBoundingClientRect().width / h.offsetWidth : 1; };

  const dragEnd = (run: TabRun, isTop: boolean) => (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!editor || e.button) return;
    e.preventDefault(); e.stopPropagation();
    let cur = { a: run.a, b: run.b };
    let added = 0; // blank lines this drag has added below the text, so pulling back can take them away again
    const move = (ev: PointerEvent) => {
      const count = tabBlocks(editor.state.doc).length;
      let t = indexAt(ev.clientY);
      const extra = isTop ? 0 : linesBelowLast(editor, ev.clientY);
      if (extra > 0) t = count - 1 + extra; // below the last line: the rail grows over new blank lines
      t = isTop ? Math.min(t, cur.b) : Math.max(t, cur.a);
      const next = isTop ? { a: t, b: cur.b } : { a: cur.a, b: t };
      if (next.a === cur.a && next.b === cur.b) return;
      if (next.b > count - 1) { appendBlankLines(editor, next.b - (count - 1)); added += next.b - (count - 1); }
      editor.commands.resizeTabStop({ stop: run.stop, oldA: cur.a, oldB: cur.b, a: next.a, b: next.b, kind: run.kind });
      if (pickedRef.current && pickedRef.current.stop === run.stop && pickedRef.current.a === cur.a && pickedRef.current.b === cur.b) setPicked({ stop: run.stop, a: next.a, b: next.b });
      if (added > 0) added -= dropTrailingBlankLines(editor, next.b, added);
      cur = next;
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  const dragSideways = (run: TabRun) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editor || e.button || e.target !== e.currentTarget || !(e.metaKey || e.altKey)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.altKey) { setHover(null); editor.commands.removeTabStopFromBlocks({ stop: run.stop, a: run.a, b: run.b }); return; }
    let stop = run.stop;
    const startX = e.clientX, startY = e.clientY;
    let dragged = false;
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > CLICK_SLOP) dragged = true;
      if (!dragged) return;
      const left = box.current?.getBoundingClientRect().left ?? 0;
      const to = snapTabStop((ev.clientX - left) / scaleOf() - originX, contentPx);
      if (to === null || to === stop) return;
      editor.commands.moveTabStopInBlocks({ from: stop, to, a: run.a, b: run.b });
      stop = to;
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      if (!dragged && Math.abs(ev.clientX - startX) <= CLICK_SLOP && Math.abs(ev.clientY - startY) <= CLICK_SLOP) pick({ stop, a: run.a, b: run.b });
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  /** Select the lines of a column and make its stop the picked one. */
  const pick = (p: Picked) => {
    if (!editor || editor.isDestroyed) return;
    const blocks = tabBlocks(editor.state.doc);
    const first = blocks[p.a], last = blocks[p.b];
    if (!first || !last) return;
    const from = first.pos + 1, to = last.pos + last.size - 1;
    pickedSel.current = { from, to };
    setPicked(p);
    editor.commands.setTextSelection({ from, to });
  };

  let ghostBox: { top: number; height: number; count: number } | null = null;
  if (ghost && editor && !editor.isDestroyed && box.current) {
    const t = pullTarget(editor, ghost.clientY);
    const blocks = tabBlocks(editor.state.doc);
    const r = (i: number) => (editor.view.nodeDOM(blocks[i].pos) as HTMLElement | null)?.getBoundingClientRect();
    const first = t && r(t[0]), last = t && r(t[1]);
    if (t && first && last) {
      const wr = box.current.getBoundingClientRect(), s = scaleOf();
      ghostBox = { top: (first.top - wr.top) / s, height: (last.bottom - first.top) / s, count: t[1] - t[0] + 1 };
    }
  }

  let previewBox: { top: number; height: number } | null = null;
  if (preview && editor && !editor.isDestroyed && box.current) {
    const blocks = tabBlocks(editor.state.doc);
    const r = (i: number) => (editor.view.nodeDOM(blocks[i]?.pos) as HTMLElement | null)?.getBoundingClientRect();
    const first = r(preview.a), last = r(preview.b);
    if (first && last) { const wr = box.current.getBoundingClientRect(), s = scaleOf(); previewBox = { top: (first.top - wr.top) / s, height: (last.bottom - first.top) / s }; }
  }

  return (
    <div className={"tab-rails" + (armed ? " armed" : "")} ref={box}>
      {rails.map((r) => {
        const on = hover && hover.stop === r.stop && hover.a === r.a;
        const isPicked = !!picked && picked.stop === r.stop && picked.a === r.a;
        return (
          <div key={`${r.stop}-${r.a}`} className={`tab-rail k-${r.kind}` + (on ? " on" : "") + (r.active ? " active" : "") + (isPicked ? " picked" : "")} style={{ left: originX + r.stop, top: r.top - PAD, height: r.height + 2 * PAD }}
            onPointerEnter={() => setHover(r)} onPointerLeave={() => setHover(null)}>
            <span className="grab" title="Command-click selects this column, Command-drag moves it, Command-double-click changes its kind, Option-click removes it." onPointerDown={dragSideways(r)}
              onDoubleClick={(e) => { if (!e.metaKey) return; e.stopPropagation(); setMenu({ run: { stop: r.stop, a: r.a, b: r.b, kind: r.kind }, left: e.clientX, top: e.clientY + 8 }); }} />
            {isPicked && <span className="h t" onPointerDown={dragEnd(r, true)}>{r.kind === "left" ? null : kindLetter(r.kind)}</span>}
            {isPicked && <span className="h b" onPointerDown={dragEnd(r, false)}>{r.kind === "left" ? null : kindLetter(r.kind)}</span>}
          </div>
        );
      })}
      {previewBox && preview && (
        <div className="tab-rail preview" style={{ left: originX + preview.stop, top: previewBox.top - PAD, height: previewBox.height + 2 * PAD }} />
      )}
      {menu && (
        <TabKindMenu stop={menu.run.stop} kind={menu.run.kind} left={menu.left} top={menu.top} max={max}
          scope={{ stop: menu.run.stop, mode: "column", a: menu.run.a, b: menu.run.b }}
          onKind={(k) => { editor?.commands.setTabStopKindInBlocks({ stop: menu.run.stop, kind: k, a: menu.run.a, b: menu.run.b }); }}
          onRemoveScope={() => { editor?.commands.removeTabStopFromBlocks({ stop: menu.run.stop, a: menu.run.a, b: menu.run.b }); }}
          onPosition={(px) => { editor?.commands.moveTabStopExact({ from: menu.run.stop, to: px, a: menu.run.a, b: menu.run.b, max }); setMenu(null); }}
          onClose={() => setMenu(null)} />
      )}
      {ghost && ghostBox && (
        <div className="tab-rail ghost" style={{ left: originX + ghost.px, top: ghostBox.top - PAD, height: ghostBox.height + 2 * PAD }}>
          <span className="tag">{`${inches(ghost.px)}″ · drop to apply to ${lines(ghostBox.count)}`}</span>
        </div>
      )}
    </div>
  );
}
