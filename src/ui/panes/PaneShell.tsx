import { PanelLeft, PanelRight, Pin } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Animator } from "../../layout/animator";
import { CLOSE_MS, MIN_OPEN, PDF_DEFAULT, PDF_MIN, PDF_WIDE, RAIL } from "../../layout/constants";
import { maxBarWidth, maxPdfWidth, type PaneLayout } from "../../layout/layoutState";
import { clampVelocity, restingWidth, softClamp } from "../../layout/motion";
import { isTypingTarget, nudge, pointInside } from "../../layout/pointer";
import { beginDrag } from "./drag";
import { ResizeHandle } from "./ResizeHandle";
import { SIDES, paintSide, type Side, type SideEls } from "./sides";
import "./panes.css";

/** What a side bar receives from the shell: the pin button to put in its header. */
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
  /** Vertical label on the notebook bar's strip. */
  treeLabel: string;
  /** Count badge on the highlights strip. */
  hlCount?: number;
}

/** Lets a card inside the shell ask for a floating bar to close (for example when the Contents drawer opens). */
const PaneShellContext = createContext<{ closeFloating: (side: Side) => void }>({ closeFloating: () => {} });
export const usePaneShell = () => useContext(PaneShellContext);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const SIDE_KEYS: Side[] = ["tree", "hl"];

/**
 * The window of cards: notebook bar, PDF, notes, highlights. Widths live in an Animator and are written
 * straight to the elements, so a drag or a spring never re-renders React.
 */
export function PaneShell(p: PaneShellProps) {
  const root = useRef<HTMLDivElement>(null);
  const pdfCard = useRef<HTMLDivElement>(null);
  const els = useRef<Record<Side, Partial<SideEls>>>({ tree: {}, hl: {} });
  const anim = useRef<Animator | null>(null);
  const latest = useRef(p);
  latest.current = p;
  // Initial sizes come from the first render only; after that the animator owns these styles.
  const first = useRef(p.layout).current;
  /** Width each bar opens to; remembered while it is collapsed. */
  const openW = useRef({ tree: first.tree.width, hl: first.hl.width });
  const closeTimers = useRef<Partial<Record<Side, number>>>({});
  /** A pointer button went down inside this floating bar and is still held: the bar stays open meanwhile. */
  const heldInside = useRef<Partial<Record<Side, boolean>>>({});

  const write = useCallback(() => {
    const a = anim.current;
    if (!a) return;
    if (pdfCard.current) pdfCard.current.style.flexBasis = `${a.get("pdf")}px`;
    for (const side of SIDE_KEYS) {
      const e = els.current[side];
      if (e.slot && e.railin && e.panel) paintSide(SIDES[side], e as SideEls, a, openW.current[side]);
    }
  }, []);

  useLayoutEffect(() => {
    const l = latest.current.layout;
    const a = new Animator({
      onFrame: write,
      reduceMotion: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      initial: { tree: l.tree.pinned ? l.tree.width : RAIL, hl: l.hl.pinned ? l.hl.width : RAIL, pdf: l.pdfWidth },
    });
    anim.current = a;
    write();
    return () => { a.dispose(); anim.current = null; };
  }, [write]);

  // Bars can mount after the first render (the welcome screen shows first). Paint them as soon as they do, and
  // make sure the open widths still fit this window.
  const hasBars = !p.welcome && !!p.hl;
  useLayoutEffect(() => {
    const a = anim.current;
    const el = root.current;
    if (!a || !el) return;
    let changed = false;
    for (const side of SIDE_KEYS) {
      if (side === "hl" && !hasBars) continue;
      const def = SIDES[side];
      const limit = maxBarWidth(el.clientWidth, otherSlot(side), def.max);
      if (openW.current[side] > limit) {
        openW.current[side] = limit;
        if (a.target(def.slot) > RAIL + 1) a.set(def.slot, limit);
        changed = true;
      }
    }
    write();
    if (changed) commitBars();
  }, [hasBars, write]); // eslint-disable-line react-hooks/exhaustive-deps -- commitBars and otherSlot read refs only

  const commit = (patch: Partial<PaneLayout>) => latest.current.onLayoutChange({ ...latest.current.layout, ...patch });
  const commitBars = () => {
    const a = anim.current;
    if (!a) return;
    commit({
      tree: { pinned: a.target("tree") > RAIL + 1, width: openW.current.tree },
      hl: { pinned: a.target("hl") > RAIL + 1, width: openW.current.hl },
    });
  };
  /** Width of the other bar's slot, which the open bar must leave room for. */
  const otherSlot = (side: Side) => {
    const a = anim.current;
    if (!a) return RAIL;
    return side === "tree" ? (latest.current.hl && !latest.current.welcome ? a.get("hl") : RAIL) : a.get("tree");
  };
  const barLimit = (side: Side) => maxBarWidth(root.current?.clientWidth ?? 0, otherSlot(side), SIDES[side].max);
  const maxPdf = () => maxPdfWidth(root.current?.clientWidth ?? 0, anim.current?.get("tree") ?? 0, anim.current?.get("hl") ?? 0);
  const pdfWidthNow = () => pdfCard.current?.getBoundingClientRect().width ?? latest.current.layout.pdfWidth;

  /* ---------- PDF / notes handle ---------- */
  const setPdf = (target: number, instant: boolean) => {
    const a = anim.current;
    if (!a) return;
    const w = clamp(target, PDF_MIN, maxPdf());
    a.go("pdf", w, 0, instant);
    commit({ pdfWidth: w });
  };
  const pdfHandle = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const a = anim.current;
      if (!a) return;
      beginDrag(e, {
        begin: () => { a.stop("pdf"); return { w: pdfWidthNow() }; },
        move: (dx, s) => { const w = softClamp(s.w + dx, PDF_MIN, maxPdf()); a.set("pdf", w); return w; },
        end: () => setPdf(a.get("pdf"), false),
      });
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "Enter") { e.preventDefault(); pdfHandle.onDoubleClick(); return; }
      const d = nudge(e.key, e.shiftKey);
      if (d !== null) { e.preventDefault(); setPdf(pdfWidthNow() + d, true); }
    },
    onDoubleClick: () => setPdf(Math.abs(pdfWidthNow() - PDF_DEFAULT) < 40 ? PDF_WIDE : PDF_DEFAULT, false),
  };

  /* ---------- side bars: pin, strip, floating ---------- */
  const isFloating = (side: Side) => {
    const a = anim.current;
    return !!a && a.target(SIDES[side].slot) <= RAIL + 1 && a.target(SIDES[side].peek) >= 0.5;
  };
  const openFloat = (side: Side) => {
    const a = anim.current;
    if (!a || a.target(SIDES[side].slot) > RAIL + 1 || document.body.classList.contains("dragging")) return;
    window.clearTimeout(closeTimers.current[side]);
    closeTimers.current[side] = undefined;
    a.go(SIDES[side].peek, 1, a.velocity(SIDES[side].peek));
  };
  const closeFloat = useCallback((side: Side, instant = false) => {
    const a = anim.current;
    if (!a) return;
    window.clearTimeout(closeTimers.current[side]);
    closeTimers.current[side] = undefined;
    if (a.target(SIDES[side].peek) > 0) a.go(SIDES[side].peek, 0, a.velocity(SIDES[side].peek), instant);
  }, []);

  /** Pinned bars unpin (collapse to the strip); anything else pins (docks beside its pane). */
  const togglePin = (side: Side, instant = false) => {
    const a = anim.current;
    if (!a) return;
    const def = SIDES[side];
    const docked = a.target(def.slot) > RAIL + 1;
    a.go(def.peek, 0, 0, instant);
    a.go(def.slot, docked ? RAIL : openW.current[side], 0, instant);
    commitBars();
  };

  const sideHandle = (side: Side) => {
    const def = SIDES[side];
    return {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const a = anim.current;
        if (!a) return;
        beginDrag(e, {
          begin: () => {
            closeFloat(side, true);
            a.stop(def.slot);
            return { w: a.get(def.slot) };
          },
          move: (dx, s) => {
            // follows the pointer 1:1, never narrower than the strip
            const limit = barLimit(side);
            const w = Math.max(RAIL, softClamp(s.w + def.dir * dx, RAIL, limit));
            a.set(def.slot, w);
            if (w >= MIN_OPEN) openW.current[side] = Math.min(w, limit + 40);
            return w;
          },
          end: (v) => {
            const w = a.get(def.slot);
            const target = restingWidth(w, v, barLimit(side));
            if (target > RAIL) openW.current[side] = target;
            a.go(def.slot, target, clampVelocity(v));
            commitBars();
          },
        });
      },
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const a = anim.current;
        if (e.key === "Enter") { e.preventDefault(); togglePin(side); return; }
        const d = nudge(e.key, e.shiftKey);
        if (d === null || !a) return;
        e.preventDefault();
        const w = clamp(a.get(def.slot) + def.dir * d, RAIL, barLimit(side));
        if (w >= MIN_OPEN) openW.current[side] = w;
        a.go(def.slot, w, 0, true);
        commitBars();
      },
      onDoubleClick: () => togglePin(side),
    };
  };

  // A floating bar closes by itself once the pointer has been outside it (and its strip) for a moment.
  useEffect(() => {
    const onMove = (e: globalThis.PointerEvent) => {
      if (document.body.classList.contains("dragging") || document.querySelector(".backdrop")) return;
      for (const side of SIDE_KEYS) {
        if (!isFloating(side)) continue;
        const { panel, slot } = els.current[side];
        if (!panel || !slot) continue;
        const inside = heldInside.current[side] || pointInside(e.clientX, e.clientY, panel.getBoundingClientRect(), 6) || pointInside(e.clientX, e.clientY, slot.getBoundingClientRect(), 0);
        if (inside) { window.clearTimeout(closeTimers.current[side]); closeTimers.current[side] = undefined; }
        else if (closeTimers.current[side] === undefined) closeTimers.current[side] = window.setTimeout(() => closeFloat(side), CLOSE_MS);
      }
    };
    const onDown = (e: globalThis.PointerEvent) => {
      for (const side of SIDE_KEYS) {
        const { panel, slot } = els.current[side];
        if (!isFloating(side)) continue;
        if (!panel?.contains(e.target as Node) && !slot?.contains(e.target as Node)) closeFloat(side);
        else heldInside.current[side] = true;
      }
    };
    const onUp = () => { heldInside.current = {}; };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") { for (const side of SIDE_KEYS) closeFloat(side, true); return; }
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      // [ and ] pin or unpin the left and right bar; keyboard actions are never animated
      if (e.key === "[") togglePin("tree", true);
      else if (e.key === "]" && latest.current.hl) togglePin("hl", true);
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers read refs only
  }, []);

  const pinButton = (side: Side, pinned: boolean) => {
    const def = SIDES[side];
    const label = pinned ? `Unpin ${def.noun}` : `Pin ${def.noun}`;
    return (
      <button
        type="button"
        className="pane-pin"
        aria-pressed={pinned}
        aria-label={label}
        title={pinned ? `${label} (float over the ${def.over})` : `${label} (dock beside the ${def.over})`}
        onClick={() => togglePin(side)}
      >
        <Pin size={18} strokeWidth={2} />
      </button>
    );
  };

  /** The strip (in flow) and the full bar (floating above), for one side. */
  const bar = (side: Side, content: ReactNode, label: string, badge?: number) => {
    const def = SIDES[side];
    // Inline widths come from the first render only: from then on the animator is the one writer, and React must not
    // overwrite them when the layout prop changes at the end of a gesture.
    const init = first[side];
    const Icon = side === "tree" ? PanelLeft : PanelRight;
    const reg = (key: keyof SideEls) => (el: HTMLElement | null) => { if (el) els.current[side][key] = el; else delete els.current[side][key]; };
    return (
      <>
        <div
          className={`pane-card bar-slot bar-${side}`}
          ref={reg("slot")}
          style={{ width: init.pinned ? init.width : RAIL }}
          onClick={() => { if (isFloating(side)) closeFloat(side); else openFloat(side); }}
        >
          <div className="rail-in" ref={reg("railin")}>
            <button type="button" className="rail-btn" aria-label={`Show ${def.noun}`} aria-expanded={false}><Icon size={18} strokeWidth={2} /></button>
            {badge !== undefined && <span className="rail-badge">{badge}</span>}
            <span className="rail-label">{label}</span>
          </div>
        </div>
        <div className={`pane-card bar-panel bar-panel-${side}`} ref={reg("panel")} style={{ width: init.width }} onClick={(e) => { if ((e.target as HTMLElement).closest(".row") && isFloating(side)) closeFloat(side); }}>
          {content}
        </div>
      </>
    );
  };

  const treeBar = bar("tree", p.tree({ pin: pinButton("tree", p.layout.tree.pinned) }), p.treeLabel);

  const shellApi = useMemo(() => ({ closeFloating: (side: Side) => closeFloat(side) }), [closeFloat]);

  return (
    <PaneShellContext.Provider value={shellApi}>
    <div className="panes" ref={root}>
      {treeBar}
      {p.welcome ? (
        <>
          <ResizeHandle label="" />
          <div className="pane-card pane-fill">{p.welcome}</div>
        </>
      ) : (
        <>
          <ResizeHandle label="Resize notebook bar" valueNow={Math.round(p.layout.tree.width)} {...sideHandle("tree")} />
          <div className="pane-card pane-pdf" ref={pdfCard} style={{ flexBasis: first.pdfWidth }}>{p.pdf}</div>
          <ResizeHandle label="Resize PDF and notes" valueNow={Math.round(p.layout.pdfWidth)} {...pdfHandle} />
          <div className="pane-card pane-notes">{p.notes}</div>
          <ResizeHandle label="Resize highlights" valueNow={Math.round(p.layout.hl.width)} {...sideHandle("hl")} />
          {p.hl && bar("hl", p.hl({ pin: pinButton("hl", p.layout.hl.pinned) }), "Highlights", p.hlCount)}
        </>
      )}
    </div>
    </PaneShellContext.Provider>
  );
}
