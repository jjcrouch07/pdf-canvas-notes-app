import { useMemo, useRef } from "react";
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
  disabled: boolean;
  onIndent: (level: number) => void;
  onAddTab: (px: number) => void;
  onRemoveTab: (px: number) => void;
}

const inches = (px: number): string => (px / 96).toFixed(2).replace(/\.?0+$/, "");

/** The strip under the ribbon: inch ticks, the paragraph's indent marker, and its tab stops. */
export function Ruler({ zoom, viewPx, scrollLeft = 0, indent, tabStops, disabled, onIndent, onAddTab, onRemoveTab }: Props) {
  const { left, widthPx, contentPx } = rulerLayout(viewPx, zoom, scrollLeft);
  const track = useRef<HTMLDivElement>(null);
  const ticks = useMemo(() => inchTicks(widthPx, 96 * zoom), [widthPx, zoom]);
  const xOf = (e: React.PointerEvent) => e.clientX - (track.current?.getBoundingClientRect().left ?? 0);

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

  const dragTab = (e: React.PointerEvent<HTMLSpanElement>, stop: number) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY;
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointerup", up);
      if (Math.abs(ev.clientY - sy) > 20) return onRemoveTab(stop);
      const to = snapTabStop(stop + (ev.clientX - sx) / zoom, contentPx);
      if (to !== null && to !== stop) { onRemoveTab(stop); onAddTab(to); }
    };
    window.addEventListener("pointerup", up);
  };

  const addTab = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.target !== e.currentTarget) return;
    const px = snapTabStop(xOf(e) / zoom, contentPx);
    if (px !== null) onAddTab(px);
  };

  return (
    <div className="ruler" aria-label="Ruler">
      <div className="r" ref={track} style={{ left, width: widthPx }} onPointerDown={addTab} onMouseDown={(e) => e.preventDefault()}>
        {ticks.map((t) => (
          <span key={t.x} className={"tick" + (t.major ? " major" : "")} style={{ left: t.x }} aria-hidden>
            {t.label !== undefined && <span className="num">{t.label}</span>}
          </span>
        ))}
        <span className="ind top" style={{ left: indentToX(indent, zoom) }} onPointerDown={dragIndent} role="slider" aria-label="Left indent" aria-valuemin={0} aria-valuenow={indent * INDENT_PX} title="Left indent" />
        <span className="ind bot" style={{ left: indentToX(indent, zoom) }} onPointerDown={dragIndent} aria-hidden />
        {tabStops.map((s) => (
          <span key={s} className="mk" style={{ left: s * zoom }} role="button" aria-label={`Tab stop at ${inches(s)} inches. Double-click to remove`} title="Tab stop (double-click to remove)"
            onPointerDown={(e) => dragTab(e, s)} onDoubleClick={() => onRemoveTab(s)} />
        ))}
      </div>
    </div>
  );
}
