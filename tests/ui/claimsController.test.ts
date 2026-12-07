import { describe, expect, it } from "vitest";
import { createClaimsController, type ClaimsBus } from "../../src/ui/windows/claimsController";

/** In-memory stand-in for Tauri events: every controller hears every other controller's emits, synchronously. */
function hub(manual = false) {
  const subs = new Set<{ from: string; event: string; cb: (p: unknown) => void }>();
  const queue: Array<() => void> = [];
  const flush = () => { for (const f of queue.splice(0)) f(); };
  const busFor = (from: string): ClaimsBus => ({
    emit: (event, payload) => {
      const deliver = () => { for (const s of [...subs]) if (s.from !== from && s.event === event) s.cb(payload); };
      if (manual) queue.push(deliver); else deliver();
    },
    listen: (event, cb) => { const s = { from, event, cb }; subs.add(s); return () => subs.delete(s); },
  });
  return { busFor, flush };
}
const make = (h: ReturnType<typeof hub>, label: string, live: string[], settleMs = 0) =>
  createClaimsController({ label, bus: h.busFor(label), liveLabels: async () => live, settleMs });

describe("claims controller", () => {
  it("a window opened later learns what an earlier window holds", async () => {
    const h = hub();
    const live = ["main", "win-2"];
    const a = make(h, "main", live); a.start();
    expect(await a.claimFolder("/nb/a")).toBe(true);
    const b = make(h, "win-2", live); b.start(); // hello, a answers with its claim
    await b.refresh();
    expect(b.ownerElsewhere("/nb/a")).toBe("main");
  });
  it("refuses a notebook another live window holds", async () => {
    const h = hub();
    const live = ["main", "win-2"];
    const a = make(h, "main", live); a.start();
    const b = make(h, "win-2", live); b.start();
    await a.claimFolder("/nb/a");
    expect(await b.claimFolder("/nb/a")).toBe(false);
    expect(await b.claimFolder("/nb/b")).toBe(true);
  });
  it("ignores a claim whose window is gone", async () => {
    const h = hub();
    const live = ["main"];
    const a = make(h, "win-1", ["main", "win-1"]); a.start();
    await a.claimFolder("/nb/a");
    const b = make(h, "main", live); b.start();
    await b.refresh();
    expect(b.ownerElsewhere("/nb/a")).toBeNull();
    expect(await b.claimFolder("/nb/a")).toBe(true);
  });
  it("release frees the notebook for the others", async () => {
    const h = hub();
    const live = ["main", "win-2"];
    const a = make(h, "main", live); a.start();
    const b = make(h, "win-2", live); b.start();
    await a.claimFolder("/nb/a");
    a.releaseFolder();
    expect(b.ownerElsewhere("/nb/a")).toBeNull();
  });
  it("when two windows claim at once the lower label keeps it and the other gives up", async () => {
    const h = hub(true); // events arrive late, so both windows think the notebook is free
    const live = ["main", "win-2"];
    const a = make(h, "main", live, 30); a.start();
    const b = make(h, "win-2", live, 30); b.start();
    h.flush();
    const both = Promise.all([a.claimFolder("/nb/a"), b.claimFolder("/nb/a")]);
    setTimeout(h.flush, 10); // the claims cross in flight
    const [ra, rb] = await both;
    h.flush(); // b's withdrawal reaches a
    expect(ra).toBe(true);
    expect(rb).toBe(false);
    expect(b.ownerElsewhere("/nb/a")).toBe("main");
    expect(a.ownerElsewhere("/nb/a")).toBeNull(); // the loser's claim was withdrawn, not left behind
  });
});
