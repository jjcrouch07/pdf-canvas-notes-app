import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE_DELAY_MS, createCommentHover, OPEN_DELAY_MS } from "../../src/ui/commentHover";

const setup = () => {
  const opened: string[] = [];
  let closed = 0;
  const h = createCommentHover({ onOpen: (id) => opened.push(id), onClose: () => { closed++; } });
  return { h, opened, closes: () => closed };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createCommentHover", () => {
  it("enter opens only after OPEN_DELAY_MS", () => {
    const { h, opened } = setup();
    h.enter("a");
    vi.advanceTimersByTime(OPEN_DELAY_MS - 1);
    expect(opened).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(opened).toEqual(["a"]);
  });

  it("leave before the delay cancels the open", () => {
    const { h, opened } = setup();
    h.enter("a");
    h.leave();
    vi.advanceTimersByTime(OPEN_DELAY_MS + CLOSE_DELAY_MS);
    expect(opened).toEqual([]);
  });

  it("leave closes after CLOSE_DELAY_MS", () => {
    const { h, closes } = setup();
    h.enter("a");
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    h.leave();
    vi.advanceTimersByTime(CLOSE_DELAY_MS - 1);
    expect(closes()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(closes()).toBe(1);
  });

  it("re-entering before the close keeps it open", () => {
    const { h, closes } = setup();
    h.enter("a");
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    h.leave();
    vi.advanceTimersByTime(CLOSE_DELAY_MS - 10);
    h.enter("a");
    vi.advanceTimersByTime(CLOSE_DELAY_MS + OPEN_DELAY_MS);
    expect(closes()).toBe(0);
  });

  it("hold blocks closing until release", () => {
    const { h, closes } = setup();
    h.enter("a");
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    h.leave();
    h.hold();
    vi.advanceTimersByTime(CLOSE_DELAY_MS * 4);
    expect(closes()).toBe(0);
    h.release();
    vi.advanceTimersByTime(CLOSE_DELAY_MS);
    expect(closes()).toBe(1);
  });

  it("entering another id switches after the open delay", () => {
    const { h, opened } = setup();
    h.enter("a");
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    h.enter("b");
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    expect(opened).toEqual(["a", "b"]);
  });

  it("dispose clears timers", () => {
    const { h, opened, closes } = setup();
    h.enter("a");
    h.dispose();
    vi.advanceTimersByTime(OPEN_DELAY_MS + CLOSE_DELAY_MS);
    expect(opened).toEqual([]);
    expect(closes()).toBe(0);
  });
});
