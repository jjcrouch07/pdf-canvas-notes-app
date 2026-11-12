import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animator, type AnimKey } from "../../layout/animator";
import { stepZoom, wheelZoom, type ZoomLimits } from "../../layout/zoom";

export interface ZoomApi {
  /** The zoom being shown or headed to; what the percentage readout displays. */
  shown: number;
  step(dir: 1 | -1): void;
  /** Animate to an absolute zoom (clamped to the limits). */
  to(z: number): void;
  /** Ctrl/Cmd + wheel (and Chromium pinch): direct, committed 150 ms after the last event. */
  wheel(e: WheelEvent): void;
  /** WebKit pinch: `gesturestart`, `gesturechange` and `gestureend` events carrying a `scale`. */
  gesture(e: Event): void;
}

interface Options {
  key: Extract<AnimKey, "zoomPdf" | "zoomNotes">;
  /** The committed zoom: what the content is actually rendered at. Never 0. */
  committed: number;
  limits: ZoomLimits;
  /** Called when a zoom move has finished. */
  onCommit: (z: number) => void;
  /** Called every frame with the live zoom and the committed zoom, to preview the move cheaply. */
  paint: (live: number, committed: number) => void;
}

const WHEEL_SETTLE_MS = 150;

/**
 * Zoom with a preview: button and Fit changes spring to the new value, wheel changes follow the gesture,
 * and the expensive render at the new zoom happens once, when the motion has settled.
 */
export function useZoom(o: Options): ZoomApi {
  const [shown, setShown] = useState(o.committed);
  const opts = useRef(o);
  opts.current = o;
  const anim = useRef<Animator | null>(null);
  const wheelActive = useRef(false);
  const wheelTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const a = new Animator({
      onFrame: () => {
        const { key, onCommit, paint, committed } = opts.current;
        const live = a.get(key);
        paint(live, committed);
        if (!wheelActive.current && a.target(key) === live && a.velocity(key) === 0 && live !== committed) onCommit(live);
      },
      reduceMotion: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      initial: { [opts.current.key]: opts.current.committed },
    });
    anim.current = a;
    return () => { window.clearTimeout(wheelTimer.current); a.dispose(); anim.current = null; };
  }, []);

  // The committed zoom changed (our own commit arriving, or an outside change): line the animator up with it.
  useLayoutEffect(() => {
    const a = anim.current;
    if (!a || wheelActive.current) return;
    if (a.target(o.key) === a.get(o.key) || a.target(o.key) === o.committed) {
      if (a.get(o.key) !== o.committed) a.set(o.key, o.committed);
      setShown(o.committed);
    }
    o.paint(a.get(o.key), o.committed);
  }, [o.committed, o.key]); // eslint-disable-line react-hooks/exhaustive-deps -- paint is read through the latest options

  const to = useCallback((z: number) => {
    const a = anim.current;
    if (!a) return;
    const [lo, hi] = opts.current.limits;
    const target = Math.min(hi, Math.max(lo, z));
    setShown(target);
    a.go(opts.current.key, target);
  }, []);

  const step = useCallback((dir: 1 | -1) => {
    const a = anim.current;
    if (a) to(stepZoom(a.target(opts.current.key), dir, opts.current.limits));
  }, [to]);

  const wheel = useCallback((e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const a = anim.current;
    if (!a) return;
    const { key, limits, onCommit } = opts.current;
    const z = wheelZoom(a.get(key), e.deltaY, limits);
    wheelActive.current = true;
    a.set(key, z);
    setShown(z);
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => { wheelActive.current = false; onCommit(z); }, WHEEL_SETTLE_MS);
  }, []);

  const gestureBase = useRef(1);
  const gesture = useCallback((e: Event) => {
    e.preventDefault();
    const a = anim.current;
    if (!a) return;
    const { key, limits, onCommit } = opts.current;
    if (e.type === "gesturestart") {
      gestureBase.current = a.get(key);
      wheelActive.current = true;
      return;
    }
    const scale = (e as Event & { scale?: number }).scale;
    const z = Math.min(limits[1], Math.max(limits[0], gestureBase.current * (Number.isFinite(scale) && scale ? (scale as number) : 1)));
    a.set(key, z);
    setShown(z);
    if (e.type === "gestureend") { wheelActive.current = false; onCommit(z); }
  }, []);

  return { shown, step, to, wheel, gesture };
}
