export const OPEN_DELAY_MS = 150;
export const CLOSE_DELAY_MS = 250;

export interface CommentHover {
  /** The pointer is on the commented text with this id. */
  enter(id: string): void;
  /** The pointer left the commented text or the box. */
  leave(): void;
  /** The pointer is on the box, or the box has focus: do not close. */
  hold(): void;
  release(): void;
  /** Forget the open box without calling `onClose` (the owner closed it itself). */
  reset(): void;
  dispose(): void;
}

/** Timing for the hover box: opens after a short pause, closes after a short grace so the pointer can cross onto the box. */
export function createCommentHover(cb: { onOpen(id: string): void; onClose(): void }): CommentHover {
  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let current: string | null = null;
  let held = false;

  const clearOpen = () => { if (openTimer) clearTimeout(openTimer); openTimer = null; };
  const clearClose = () => { if (closeTimer) clearTimeout(closeTimer); closeTimer = null; };
  const scheduleClose = () => {
    clearClose();
    closeTimer = setTimeout(() => { closeTimer = null; current = null; cb.onClose(); }, CLOSE_DELAY_MS);
  };

  return {
    enter(id) {
      clearClose();
      if (current === id) { clearOpen(); return; }
      clearOpen();
      openTimer = setTimeout(() => { openTimer = null; current = id; cb.onOpen(id); }, OPEN_DELAY_MS);
    },
    leave() {
      clearOpen();
      if (current === null || held) return;
      scheduleClose();
    },
    hold() { held = true; clearClose(); },
    release() { held = false; if (current !== null) scheduleClose(); },
    reset() { clearOpen(); clearClose(); current = null; held = false; },
    dispose() { clearOpen(); clearClose(); },
  };
}
