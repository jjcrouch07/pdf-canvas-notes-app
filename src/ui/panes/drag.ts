import type { PointerEvent as ReactPointerEvent } from "react";
import { releaseVelocity, type PointerSample } from "../../layout/pointer";

export interface DragCallbacks<S> {
  /** Called on pointer-down: capture whatever the drag needs. */
  begin(): S;
  /** Called on every pointer move with the distance from where the drag began. Returns the value being tracked. */
  move(dx: number, start: S): number;
  /** Called on release with the tracked value's velocity in px/s. */
  end(velocity: number, start: S): void;
}

/**
 * Starts a horizontal drag on the handle that received `e`. The pointer is captured, so the drag keeps
 * going when it leaves the handle; the body gets the `dragging` class (resize cursor, no text selection).
 */
export function beginDrag<S>(e: ReactPointerEvent<HTMLElement>, cb: DragCallbacks<S>): void {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  e.preventDefault();
  const handle = e.currentTarget;
  handle.setPointerCapture(e.pointerId);
  handle.classList.add("drag");
  document.body.classList.add("dragging");
  const x0 = e.clientX;
  const start = cb.begin();
  const samples: PointerSample[] = [];

  const onMove = (ev: PointerEvent) => {
    const x = cb.move(ev.clientX - x0, start);
    samples.push({ t: ev.timeStamp, x });
    if (samples.length > 12) samples.shift();
  };
  const finish = (ev: PointerEvent) => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", finish);
    handle.removeEventListener("pointercancel", finish);
    handle.classList.remove("drag");
    document.body.classList.remove("dragging");
    cb.end(releaseVelocity(samples, undefined, ev.timeStamp), start);
  };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
}
