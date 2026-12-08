import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { kindLetter } from "../core/tabKinds";
import { snapTabStop } from "./ribbon/rulerGeometry";
import { appendBlankLines, dropTrailingBlankLines, linesBelowLast } from "../editor/placeCaret";
import { pullTarget, tabBlocks, tabRuns, type TabRun } from "../editor/tabRuns";

interface Rail extends TabRun { top: number; height: number }

interface Props {
  editor: Editor | null;
  /** The notes zoom; changing it re-measures the rails. */
  zoom: number;
  /** A stop being pulled off the ruler: where it would land. */
  ghost: { px: number; clientY: number } | null;
  /** Width of the text column in unzoomed px, for snapping a rail that is dragged sideways. */
  contentPx: number;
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
export function TabRails({ editor, zoom, ghost, contentPx }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [rails, setRails] = useState<Rail[]>([]);
  const [originX, setOriginX] = useState(0);
  const [hover, setHover] = useState<TabRun | null>(null);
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
    for (const run of tabRuns(blocks)) {
      const top = rect(run.a), bottom = rect(run.b);
      if (top && bottom) out.push({ ...run, top: (top.top - wr.top) / scale, height: (bottom.bottom - top.top) / scale });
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
      if (added > 0) added -= dropTrailingBlankLines(editor, next.b, added);
      cur = next;
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  const dragSideways = (run: TabRun) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editor || e.button || e.target !== e.currentTarget) return;
    e.preventDefault(); e.stopPropagation();
    if (e.altKey) { setHover(null); editor.commands.removeTabStopFromBlocks({ stop: run.stop, a: run.a, b: run.b }); return; }
    let stop = run.stop;
    const move = (ev: PointerEvent) => {
      const left = box.current?.getBoundingClientRect().left ?? 0;
      const to = snapTabStop((ev.clientX - left) / scaleOf() - originX, contentPx);
      if (to === null || to === stop) return;
      editor.commands.moveTabStopInBlocks({ from: stop, to, a: run.a, b: run.b });
      stop = to;
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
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

  return (
    <div className="tab-rails" ref={box}>
      {rails.map((r) => {
        const on = hover && hover.stop === r.stop && hover.a === r.a;
        return (
          <div key={`${r.stop}-${r.a}`} className={"tab-rail" + (on ? " on" : "")} style={{ left: originX + r.stop, top: r.top - PAD, height: r.height + 2 * PAD }}
            onPointerEnter={() => setHover(r)} onPointerLeave={() => setHover(null)}>
            <span className="grab" title="Drag sideways to move this stop. Option-click removes it." onPointerDown={dragSideways(r)} />
            <span className="h t" onPointerDown={dragEnd(r, true)}>{r.kind === "left" ? null : kindLetter(r.kind)}</span>
            <span className="h b" onPointerDown={dragEnd(r, false)}>{r.kind === "left" ? null : kindLetter(r.kind)}</span>
            <span className="tag">
              {`${inches(r.stop)}″ · ${r.kind === "left" ? "" : `${r.kind} · `}${lines(r.b - r.a + 1)}`}
              <button type="button" className="x" aria-label={`Remove the ${inches(r.stop)} inch stop from ${lines(r.b - r.a + 1)}`} title="Remove this stop"
                onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setHover(null); editor?.commands.removeTabStopFromBlocks({ stop: r.stop, a: r.a, b: r.b }); }}>×</button>
            </span>
          </div>
        );
      })}
      {ghost && ghostBox && (
        <div className="tab-rail ghost" style={{ left: originX + ghost.px, top: ghostBox.top - PAD, height: ghostBox.height + 2 * PAD }}>
          <span className="tag">{`${inches(ghost.px)}″ · drop to apply to ${lines(ghostBox.count)}`}</span>
        </div>
      )}
    </div>
  );
}
