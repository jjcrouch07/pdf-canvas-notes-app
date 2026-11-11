import { describe, expect, it } from "vitest";
import { createQueue } from "../../src/core/queue";

describe("createQueue", () => {
  it("runs tasks one at a time, in order", async () => {
    const run = createQueue();
    const log: string[] = [];
    const slow = run(async () => { log.push("a-start"); await new Promise((r) => setTimeout(r, 20)); log.push("a-end"); });
    const fast = run(async () => { log.push("b"); });
    await Promise.all([slow, fast]);
    expect(log).toEqual(["a-start", "a-end", "b"]);
  });
  it("keeps going after a task fails, and still reports that failure to its caller", async () => {
    const run = createQueue();
    const bad = run(async () => { throw new Error("disk full"); });
    const good = run(async () => 42);
    await expect(bad).rejects.toThrow("disk full");
    await expect(good).resolves.toBe(42);
  });
});
