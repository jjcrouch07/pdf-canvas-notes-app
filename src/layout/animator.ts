import { isSettled, springStep, type Spring } from "./motion";

export type AnimKey = "tree" | "hl" | "pdf" | "treePeek" | "hlPeek" | "zoomPdf" | "zoomNotes";

const KEYS: AnimKey[] = ["tree", "hl", "pdf", "treePeek", "hlPeek", "zoomPdf", "zoomNotes"];
/** Unit-less keys settle on a much finer scale than pixel widths. */
const FINE = new Set<AnimKey>(["treePeek", "hlPeek", "zoomPdf", "zoomNotes"]);

export interface AnimatorOptions {
  /** Called after every change to any value, including direct sets. */
  onFrame: () => void;
  reduceMotion: () => boolean;
  /** Frame scheduler; defaults to requestAnimationFrame. Injected by tests. */
  schedule?: (cb: (ts: number) => void) => number;
  cancel?: (id: number) => void;
  /** Starting values (no onFrame call). Keys left out start at 0. */
  initial?: Partial<Record<AnimKey, number>>;
}

/**
 * Drives a set of springs from one frame loop. Dragging writes values directly with set();
 * everything else retargets with go(), which keeps the live position and velocity so motion can be
 * interrupted at any moment without a jump.
 */
export class Animator {
  private springs = {} as Record<AnimKey, Spring>;
  private handle: number | null = null;
  private last = 0;
  private disposed = false;
  private readonly schedule: (cb: (ts: number) => void) => number;
  private readonly cancelFrame: (id: number) => void;

  constructor(private readonly opts: AnimatorOptions) {
    for (const k of KEYS) {
      const x = opts.initial?.[k] ?? 0;
      this.springs[k] = { x, v: 0, t: x };
    }
    this.schedule = opts.schedule ?? ((cb) => requestAnimationFrame(cb));
    this.cancelFrame = opts.cancel ?? ((id) => cancelAnimationFrame(id));
  }

  get(key: AnimKey): number { return this.springs[key].x; }
  velocity(key: AnimKey): number { return this.springs[key].v; }
  target(key: AnimKey): number { return this.springs[key].t; }

  /** Direct write: cancels any motion on this key and stops it dead at x. */
  set(key: AnimKey, x: number): void {
    this.springs[key] = { x, v: 0, t: x };
    this.opts.onFrame();
  }

  /** Stops a key where it is. */
  stop(key: AnimKey): void {
    const s = this.springs[key];
    this.springs[key] = { x: s.x, v: 0, t: s.x };
  }

  /**
   * Heads for `target`. A seeded `velocity` replaces the current one (release of a drag); leaving it out
   * keeps the live velocity (retargeting mid-flight). `instant`, or reduced motion, jumps.
   */
  go(key: AnimKey, target: number, velocity?: number, instant = false): void {
    if (instant || this.opts.reduceMotion()) {
      this.springs[key] = { x: target, v: 0, t: target };
      this.opts.onFrame();
      return;
    }
    const s = this.springs[key];
    this.springs[key] = { x: s.x, v: velocity === undefined ? s.v : velocity, t: target };
    this.start();
  }

  dispose(): void {
    this.disposed = true;
    if (this.handle !== null) this.cancelFrame(this.handle);
    this.handle = null;
  }

  private start(): void {
    if (this.handle !== null || this.disposed) return;
    this.last = 0;
    this.handle = this.schedule((ts) => this.tick(ts));
  }

  private tick(ts: number): void {
    this.handle = null;
    const dt = this.last ? (ts - this.last) / 1000 : 1 / 60; /* first frame of a run: assume 60 Hz */
    this.last = ts;
    let moved = false;
    let live = false;
    for (const k of KEYS) {
      const s = this.springs[k];
      if (s.x === s.t && s.v === 0) continue;
      moved = true;
      const next = springStep(s, dt);
      const fine = FINE.has(k);
      if (isSettled(next, fine ? 0.002 : 0.3, fine ? 0.05 : 8)) this.springs[k] = { x: s.t, v: 0, t: s.t };
      else { this.springs[k] = next; live = true; }
    }
    if (moved) this.opts.onFrame();
    if (live && !this.disposed) this.handle = this.schedule((t) => this.tick(t));
  }
}
