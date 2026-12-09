import { useCallback, useMemo, useRef, useState } from "react";
import { kindAt, kindLetter, type TabKind, type TabKinds } from "../../core/tabKinds";
import type { StopScope } from "../../editor/tabRuns";
import { TabKindMenu } from "../TabKindMenu";
import { INDENT_PX } from "../../editor/indent";
import { inchTicks, indentToX, rulerLayout, snapTabStop, xToIndent } from "./rulerGeometry";

interface Props {
  /** Notes zoom, 1 = 100%. */
  zoom: number;
  /** Client width of the notes work area, in screen px. */
  viewPx: number;
  /** How far the work area is scrolled sideways, in screen px. */
  scrollLeft?: number;
  indent: number;
  tabStops: readonly number[];
  /** How each stop lines text up (a stop with no entry is a left stop). */
  tabKinds?: TabKinds;
  disabled: boolean;
  onIndent: (level: number) => void;
  onAddTab: (px: number, kind?: TabKind) => void;
  /** A click on a marker: the kind it should change to. */
  onKind?: (px: number, kind: TabKind) => void;
  onRemoveTab: (px: number) => void;
  /** A stop is being pulled off the ruler onto the page (null when it goes back). */
  onPull?: (at: { px: number; clientY: number } | null) => void;
  /** A pulled stop was dropped on the page at this screen height. */
  onPullDrop?: (px: number, clientY: number) => void;
  /** Which lines a change to `stop` hits (null when none). */
  scopeOf?: (stop: number) => StopScope | null;
  hasSelection?: boolean;
  /** The caret's line, 0-based. */
  caretLine?: number | null;
  canMatchAbove?: boolean;
  /** Largest stop position, unzoomed px. */
  max?: number;
  onRemoveScope?: (stop: number) => void;
  onRemoveLine?: (stop: number) => void;
  onPosition?: (stop: number, px: number) => void;
  onMatchAbove?: () => void;
  /** A remove item is hovered: the lines it would touch (null when it is left). */
  onPreview?: (p: { stop: number; a: number; b: number } | null) => void;
  /** A stop's menu opened (the stop) or closed (null). */
  onActive?: (stop: number | null) => void;
}

/** Screen px a marker may move between press and release and still count as a click. */
const CLICK_SLOP = 4;

const inches = (px: number): string => (px / 96).toFixed(2).replace(/\.?0+$/, "");

/** The strip under the ribbon: inch ticks, the paragraph's indent marker, and its tab stops. */
export function Ruler({ zoom, viewPx, scrollLeft = 0, indent, tabStops, tabKinds, disabled, onIndent, onAddTab, onKind, onRemoveTab, onPull, onPullDrop, scopeOf, hasSelection, caretLine, canMatchAbove, max, onRemoveScope, onRemoveLine, onPosition, onMatchAbove, onPreview, onActive }: Props) {
  const { left, widthPx, contentPx } = rulerLayout(viewPx, zoom, scrollLeft);
  const track = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ stop: number; left: number; top: number } | null>(null);
  const ticks = useMemo(() => inchTicks(widthPx, 96 * zoom), [widthPx, zoom]);
  
  const dragIndent = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    let level = indent;
    const move = (ev: PointerEvent) => {
      const next = xToIndent(ev.clientX - (track.current?.getBoundingClientRect().left ?? 0), zoom);
      if (next !== level) { level = next; onIndent(next); }
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const openMenu = (m: { stop: number; left: number; top: number } | null) => { setMenu(m); onActive?.(m ? m.stop : null); };
  const closeMenu = useCallback(() => { setMenu(null); onPreview?.(null); onActive?.(null); }, [onPreview, onActive]);

  const dragTab = (e: React.PointerEvent<HTMLSpanElement>, stop: number) => {
    if (disabled) return;
    const box = e.currentTarget.getBoundingClientRect();
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY;
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointerup", up);
      if (Math.abs(ev.clientY - sy) > 20) return onRemoveTab(stop);
      // A click (the pointer barely moved) opens the menu. Checked first so an exact, off-grid stop is not snapped by a click.
      if (Math.abs(ev.clientX - sx) <= CLICK_SLOP) { openMenu({ stop, left: box.left, top: box.bottom + 4 }); return; }
      const to = snapTabStop(stop + (ev.clientX - sx) / zoom, contentPx);
      if (to !== null && to !== stop) { onRemoveTab(stop); onAddTab(to, kindAt(tabKinds, stop)); }
    };
    window.addEventListener("pointerup", up);
  };

  /**
   * Pressing the bare ruler either adds a stop (a click) or pulls one onto the page (drag down past the ruler): the stop
   * follows the pointer as a ghost rail and, on release, lands on the lines under it.
   */
  const press = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.target !== e.currentTarget) return;
    const bottom = outer.current?.getBoundingClientRect().bottom ?? 0;
    const pxAt = (ev: { clientX: number }) => snapTabStop((ev.clientX - (track.current?.getBoundingClientRect().left ?? 0)) / zoom, contentPx);
    const first = pxAt(e);
    let pulled = false;
    const outside = (ev: PointerEvent) => !!onPull && ev.clientY > bottom + 4;
    const move = (ev: PointerEvent) => {
      if (outside(ev)) { pulled = true; const px = pxAt(ev); onPull?.(px === null ? null : { px, clientY: ev.clientY }); }
      else if (pulled) { pulled = false; onPull?.(null); }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (pulled) {
        onPull?.(null);
        const px = pxAt(ev);
        if (px !== null) onPullDrop?.(px, ev.clientY);
      } else if (first !== null) onAddTab(first);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="ruler" aria-label="Ruler" ref={outer}>
      <div className="r" ref={track} style={{ left, width: widthPx }} onPointerDown={press} onMouseDown={(e) => e.preventDefault()}>
        {ticks.map((t) => (
          <span key={t.x} className={"tick" + (t.major ? " major" : "")} style={{ left: t.x }} aria-hidden>
            {t.label !== undefined && <span className="num">{t.label}</span>}
          </span>
        ))}
        <span className="ind top" style={{ left: indentToX(indent, zoom) }} onPointerDown={dragIndent} role="slider" aria-label="Left indent" aria-valuemin={0} aria-valuenow={indent * INDENT_PX} title="Left indent" />
        <span className="ind bot" style={{ left: indentToX(indent, zoom) }} onPointerDown={dragIndent} aria-hidden />
        {tabStops.map((s) => (
          <span key={s} className={`mk k-${kindAt(tabKinds, s)}`} style={{ left: s * zoom }} role="button" aria-label={`${kindAt(tabKinds, s)} tab stop at ${inches(s)} inches. Click to change the kind, double-click to remove`} title={`${kindAt(tabKinds, s)} tab stop (click to change, double-click to remove)`}
            onPointerDown={(e) => dragTab(e, s)} onDoubleClick={() => onRemoveTab(s)}>
            <span className="mk-l" aria-hidden>{kindLetter(kindAt(tabKinds, s))}</span>
          </span>
        ))}
      </div>
      {menu && (() => {
        const scope = scopeOf?.(menu.stop) ?? null;
        const preview = (which: "scope" | "line") => {
          const line = caretLine ?? 0;
          return which === "scope" && scope ? { stop: menu.stop, a: scope.a, b: scope.b } : { stop: menu.stop, a: line, b: line };
        };
        return (
          <TabKindMenu stop={menu.stop} kind={kindAt(tabKinds, menu.stop)} left={menu.left} top={menu.top} scope={scope}
            hasSelection={hasSelection} caretLine={caretLine} canMatchAbove={canMatchAbove} max={max}
            onKind={(k) => onKind?.(menu.stop, k)}
            onRemoveScope={() => (onRemoveScope ? onRemoveScope(menu.stop) : onRemoveTab(menu.stop))}
            onRemoveLine={onRemoveLine ? () => onRemoveLine(menu.stop) : undefined}
            onPosition={onPosition ? (px) => { onPosition(menu.stop, px); closeMenu(); } : undefined}
            onMatchAbove={onMatchAbove}
            onPreview={onPreview ? (on, which) => onPreview(on ? preview(which) : null) : undefined}
            onClose={closeMenu} />
        );
      })()}
    </div>
  );
}
