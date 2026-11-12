import { useCallback, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Animator } from "../../layout/animator";
import { PDF_DEFAULT, PDF_MIN, PDF_WIDE } from "../../layout/constants";
import { maxPdfWidth, type PaneLayout } from "../../layout/layoutState";
import { softClamp } from "../../layout/motion";
import { nudge } from "../../layout/pointer";
import { beginDrag } from "./drag";
import { ResizeHandle } from "./ResizeHandle";
import "./panes.css";

/** What a side bar receives from the shell. */
export interface BarSlot { pin: ReactNode }

export interface PaneShellProps {
  layout: PaneLayout;
  /** Called when a gesture ends or a setting changes, never per frame. */
  onLayoutChange: (l: PaneLayout) => void;
  tree: (bar: BarSlot) => ReactNode;
  hl?: (bar: BarSlot) => ReactNode;
  pdf?: ReactNode;
  notes?: ReactNode;
  /** When set, only the notebook bar and this card are shown. */
  welcome?: ReactNode;
  treeLabel: string;
  hlCount?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The window of cards: notebook bar, PDF, notes, highlights. Widths live in an Animator and are written
 * straight to the elements, so a drag or a spring never re-renders React.
 */
export function PaneShell(p: PaneShellProps) {
  const root = useRef<HTMLDivElement>(null);
  const treeSlot = useRef<HTMLDivElement>(null);
  const pdfCard = useRef<HTMLDivElement>(null);
  const hlSlot = useRef<HTMLDivElement>(null);
  const anim = useRef<Animator | null>(null);
  const latest = useRef(p);
  latest.current = p;
  // Initial sizes come from the first render only; after that the animator owns these styles.
  const first = useRef(p.layout).current;

  const write = useCallback(() => {
    const a = anim.current;
    if (!a) return;
    if (treeSlot.current) treeSlot.current.style.width = `${a.get("tree")}px`;
    if (hlSlot.current) hlSlot.current.style.width = `${a.get("hl")}px`;
    if (pdfCard.current) pdfCard.current.style.flexBasis = `${a.get("pdf")}px`;
  }, []);

  useEffect(() => {
    const l = latest.current.layout;
    const a = new Animator({
      onFrame: write,
      reduceMotion: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      initial: { tree: l.tree.width, hl: l.hl.width, pdf: l.pdfWidth },
    });
    anim.current = a;
    return () => { a.dispose(); anim.current = null; };
  }, [write]);

  const commit = (patch: Partial<PaneLayout>) => latest.current.onLayoutChange({ ...latest.current.layout, ...patch });
  const maxPdf = () => maxPdfWidth(root.current?.clientWidth ?? 0, anim.current?.get("tree") ?? 0, anim.current?.get("hl") ?? 0);
  const pdfWidthNow = () => pdfCard.current?.getBoundingClientRect().width ?? latest.current.layout.pdfWidth;

  const setPdf = (target: number, instant: boolean) => {
    const a = anim.current;
    if (!a) return;
    const w = clamp(target, PDF_MIN, maxPdf());
    a.go("pdf", w, 0, instant);
    commit({ pdfWidth: w });
  };

  const pdfHandle = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const a = anim.current;
      if (!a) return;
      beginDrag(e, {
        begin: () => { a.stop("pdf"); return { w: pdfWidthNow() }; },
        move: (dx, s) => { const w = softClamp(s.w + dx, PDF_MIN, maxPdf()); a.set("pdf", w); return w; },
        end: () => setPdf(a.get("pdf"), false),
      });
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const d = nudge(e.key, e.shiftKey);
      if (d !== null) { e.preventDefault(); setPdf(pdfWidthNow() + d, true); }
    },
    onDoubleClick: () => {
      const w = pdfWidthNow();
      setPdf(Math.abs(w - PDF_DEFAULT) < 40 ? PDF_WIDE : PDF_DEFAULT, false);
    },
  };

  const slot: BarSlot = { pin: null };

  return (
    <div className="panes" ref={root}>
      <div className="pane-card bar-slot" ref={treeSlot} style={{ width: first.tree.width }}>{p.tree(slot)}</div>
      {p.welcome ? (
        <>
          <ResizeHandle label="" />
          <div className="pane-card pane-fill">{p.welcome}</div>
        </>
      ) : (
        <>
          <ResizeHandle label="Resize notebook bar" />
          <div className="pane-card pane-pdf" ref={pdfCard} style={{ flexBasis: first.pdfWidth }}>{p.pdf}</div>
          <ResizeHandle label="Resize PDF and notes" valueNow={Math.round(p.layout.pdfWidth)} {...pdfHandle} />
          <div className="pane-card pane-notes">{p.notes}</div>
          <ResizeHandle label="Resize highlights" />
          <div className="pane-card bar-slot" ref={hlSlot} style={{ width: first.hl.width }}>{p.hl?.(slot)}</div>
        </>
      )}
    </div>
  );
}
