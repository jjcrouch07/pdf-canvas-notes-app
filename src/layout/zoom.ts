export type ZoomLimits = readonly [number, number];

/** Button steps (1 = 100%). */
export const ZOOM_STEPS: readonly number[] = [0.25, 0.33, 0.5, 0.6, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

const clamp = (v: number, [lo, hi]: ZoomLimits) => Math.min(hi, Math.max(lo, v));
const EPS = 0.001;

/** The next button step up or down from `z`, held inside `limits` (so `z` may sit between steps). */
export function stepZoom(z: number, dir: 1 | -1, limits: ZoomLimits): number {
  const next = dir === 1
    ? ZOOM_STEPS.find((s) => s > z + EPS)
    : [...ZOOM_STEPS].reverse().find((s) => s < z - EPS);
  return clamp(next ?? z, limits);
}

/** Largest wheel delta that counts for one event: a mouse-wheel notch reports 100, which would leap x2.7. */
const WHEEL_CAP = 50;

/** Smooth zoom for a wheel or pinch event: scroll up (negative delta) zooms in. */
export function wheelZoom(z: number, deltaY: number, limits: ZoomLimits): number {
  const d = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, deltaY));
  return clamp(z * Math.exp(-d * 0.01), limits);
}

const usable = (n: number) => Number.isFinite(n) && n > 0;

/** The zoom at which a page `pageWidth` wide fills `availableWidth`; 100% if either is not a usable width. */
export function fitZoom(availableWidth: number, pageWidth: number, limits: ZoomLimits): number {
  if (!usable(availableWidth) || !usable(pageWidth)) return clamp(1, limits);
  return clamp(availableWidth / pageWidth, limits);
}

export function formatZoom(z: number): string {
  return `${Math.round(z * 100)}%`;
}
