import { COLLAPSE_BELOW, MAX_RELEASE_VELOCITY, MIN_OPEN, PROJECTION, RAIL, SPRING_RESPONSE } from "./constants";

/** One animated number: current value, velocity (units per second) and the value it is heading to. */
export interface Spring { x: number; v: number; t: number }

const MAX_DT = 1 / 30;

/**
 * Advances a critically damped spring by one frame. Frame time is clamped so a stalled frame cannot
 * throw the value, and integrated in two sub-steps for stability.
 */
export function springStep(s: Spring, dt: number, response: number = SPRING_RESPONSE): Spring {
  const step = Math.min(Math.max(dt, 0), MAX_DT);
  const k = (2 * Math.PI / response) ** 2;
  const c = 2 * Math.sqrt(k);
  let { x, v } = s;
  const h = step / 2;
  for (let i = 0; i < 2; i++) {
    v += (k * (s.t - x) - c * v) * h;
    x += v * h;
  }
  return { x, v, t: s.t };
}

/** True once the value is within `tol` of the target and slower than `speed`. */
export function isSettled(s: Spring, tol: number, speed: number): boolean {
  return Math.abs(s.t - s.x) < tol && Math.abs(s.v) < speed;
}

/** Resistance past an edge: the further past, the less the value follows. */
export function rubberBand(over: number, dimension = 300): number {
  return (over * dimension * 0.55) / (dimension + 0.55 * Math.abs(over));
}

/** Follows `w` inside [lo, hi]; past either limit it gives way slowly instead of stopping dead. */
export function softClamp(w: number, lo: number, hi: number): number {
  if (w > hi) return hi + rubberBand(w - hi) * 0.5;
  if (w < lo) return lo - rubberBand(lo - w) * 0.5;
  return w;
}

/**
 * Where a side bar comes to rest after a drag released at width `w` moving `v` px/s (positive = widening):
 * project the flick forward; under COLLAPSE_BELOW it collapses to the strip, otherwise it keeps its
 * width clamped to [MIN_OPEN, max].
 */
export function restingWidth(w: number, v: number, max: number): number {
  const projected = w + v * PROJECTION;
  if (projected < COLLAPSE_BELOW) return RAIL;
  return Math.min(max, Math.max(MIN_OPEN, w));
}

/** Caps a release velocity (px/s) at MAX_RELEASE_VELOCITY in both directions; NaN becomes 0. */
export function clampVelocity(v: number): number {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 0 : Math.sign(v) * MAX_RELEASE_VELOCITY;
  return Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, v));
}
