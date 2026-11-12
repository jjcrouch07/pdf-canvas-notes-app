import { describe, expect, it } from "vitest";
import { Animator } from "../../src/layout/animator";

/** A scheduler the test steps by hand: one pending callback at a time. */
function harness(reduce = false, initial: Record<string, number> = {}) {
  let pending: { id: number; cb: (ts: number) => void } | null = null;
  let nextId = 1;
  let ts = 0;
  const frames = { count: 0 };
  const a = new Animator({
    onFrame: () => { frames.count++; },
    reduceMotion: () => reduce,
    schedule: (cb) => { pending = { id: nextId, cb }; return nextId++; },
    cancel: (id) => { if (pending && pending.id === id) pending = null; },
    initial,
  });
  const advance = (n: number) => {
    for (let i = 0; i < n && pending; i++) {
      const { cb } = pending;
      pending = null;
      ts += 1000 / 60;
      cb(ts);
    }
  };
  return { a, advance, frames, hasPending: () => pending !== null };
}

describe("Animator", () => {
  it("animates to the target and settles exactly", () => {
    const { a, advance, hasPending } = harness();
    a.go("pdf", 100);
    advance(300);
    expect(a.get("pdf")).toBe(100);
    expect(a.velocity("pdf")).toBe(0);
    expect(hasPending()).toBe(false);
  });

  it("starts from its initial value", () => {
    const { a, frames } = harness(false, { pdf: 380 });
    expect(a.get("pdf")).toBe(380);
    expect(frames.count).toBe(0);
  });

  it("instant jumps and fires onFrame once", () => {
    const { a, frames, hasPending } = harness();
    a.go("tree", 40, 0, true);
    expect(a.get("tree")).toBe(40);
    expect(frames.count).toBe(1);
    expect(hasPending()).toBe(false);
  });

  it("behaves as instant when reduced motion is on", () => {
    const { a, hasPending } = harness(true);
    a.go("hl", 40);
    expect(a.get("hl")).toBe(40);
    expect(hasPending()).toBe(false);
  });

  it("a direct set cancels a running animation", () => {
    const { a, advance } = harness();
    a.go("pdf", 100);
    advance(5);
    a.set("pdf", 7);
    advance(20);
    expect(a.get("pdf")).toBe(7);
    expect(a.velocity("pdf")).toBe(0);
  });

  it("retargeting mid-flight keeps the velocity", () => {
    const { a, advance } = harness();
    a.set("pdf", 0);
    a.go("pdf", 100);
    advance(5);
    const before = a.get("pdf");
    expect(a.velocity("pdf")).toBeGreaterThan(0);
    a.go("pdf", 0);
    advance(1);
    expect(a.get("pdf")).toBeGreaterThan(before);
  });

  it("a seeded velocity starts the motion at that velocity", () => {
    const { a, advance } = harness();
    a.set("tree", 200);
    a.go("tree", 200, 1000);
    advance(1);
    expect(a.get("tree")).toBeGreaterThan(200);
  });

  it("reports the target", () => {
    const { a } = harness();
    a.go("zoomPdf", 1.5);
    expect(a.target("zoomPdf")).toBe(1.5);
  });

  it("schedules no more frames once every key has settled", () => {
    const { a, advance, hasPending } = harness();
    a.go("hlPeek", 1);
    a.go("hl", 290);
    advance(400);
    expect(hasPending()).toBe(false);
  });

  it("dispose cancels the pending frame", () => {
    const { a, advance, hasPending, frames } = harness();
    a.go("pdf", 100);
    a.dispose();
    expect(hasPending()).toBe(false);
    const before = frames.count;
    advance(10);
    expect(frames.count).toBe(before);
  });
});
