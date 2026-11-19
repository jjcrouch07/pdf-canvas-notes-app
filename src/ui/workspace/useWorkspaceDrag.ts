import { useCallback, useEffect, useMemo, useRef } from "react";
import { dropZoneAt, zoneBox } from "../../workspace/dropZone";
import type { Dest, Item, Workspace } from "../../workspace/model";

/** The slice of a (React or DOM) pointer event the drag needs. */
export interface PointerLike { clientX: number; clientY: number; button?: number }
type What = Item | { tabId: string };

export interface WorkspaceDragOptions {
  ws: Workspace;
  onDrop: (what: What, dest: Dest) => void;
}

const THRESHOLD = 6;
const FALLBACK_STRIP = 40;

/**
 * Pointer-event drags (HTML5 drag and drop is unreliable in the Tauri webview). A drag starts after 6 px, shows a
 * floating label and a zone highlight in the pane under the pointer, and calls `onDrop` on pointer-up. Anything that
 * is not a pane (the tree, modals, the highlight bar) is not a target. All DOM work is imperative: no re-renders per move.
 */
export function useWorkspaceDrag(opts: WorkspaceDragOptions) {
  const latest = useRef(opts);
  latest.current = opts;
  const cancelRef = useRef<(() => void) | null>(null);

  const begin = useCallback((e: PointerLike, what: What, text: string) => {
    if (e.button !== undefined && e.button !== 0) return;
    cancelRef.current?.();
    const sx = e.clientX;
    const sy = e.clientY;
    let started = false;
    let label: HTMLElement | null = null;
    let zoneEl: HTMLElement | null = null;
    let zoneHost: Element | null = null;

    const hideZone = () => { zoneEl?.remove(); zoneEl = null; zoneHost = null; };
    const resolve = (x: number, y: number): { dest: Dest; pane?: Element; zone?: "tab" | "left" | "right" | "top" | "bottom"; rect?: DOMRect; strip?: number } | null => {
      const at = document.elementFromPoint(x, y);
      if (!at || (label && label.contains(at))) return null;
      const pane = at.closest("[data-pane]");
      if (pane) {
        const paneId = pane.getAttribute("data-pane");
        if (!paneId) return null;
        const rect = pane.getBoundingClientRect();
        const strip = pane.querySelector(".ptabs")?.getBoundingClientRect().height || FALLBACK_STRIP;
        const zone = dropZoneAt(rect, { x, y }, strip);
        return { dest: { paneId, zone }, pane, zone, rect, strip };
      }
      if (!latest.current.ws.root && at.closest(".ws-empty")) return { dest: { empty: true } };
      return null;
    };
    const showZone = (r: ReturnType<typeof resolve>) => {
      if (!r || !r.pane || !r.zone || !r.rect || r.strip === undefined) { hideZone(); return; }
      if (zoneHost !== r.pane) {
        hideZone();
        zoneEl = document.createElement("div");
        zoneEl.className = "zone";
        zoneEl.setAttribute("aria-hidden", "true");
        r.pane.appendChild(zoneEl);
        zoneHost = r.pane;
      }
      const b = zoneBox(r.rect, r.zone, r.strip);
      const s = zoneEl!.style;
      s.left = `${b.left - r.rect.left}px`;
      s.top = `${b.top - r.rect.top}px`;
      s.width = `${b.width}px`;
      s.height = `${b.height}px`;
    };

    const teardown = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("keydown", onKey, true);
      hideZone();
      label?.remove();
      label = null;
      document.body.classList.remove("dragging-item");
      if (cancelRef.current === cancel) cancelRef.current = null;
    };
    /** A click that ends a drag would also activate the row or tab under the pointer. */
    const swallowClick = () => {
      const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener("click", stop, true);
      window.setTimeout(() => window.removeEventListener("click", stop, true), 0);
    };
    const cancel = () => { const was = started; teardown(); if (was) swallowClick(); };

    function onMove(ev: MouseEvent) {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
        started = true;
        label = document.createElement("div");
        label.className = "drag-label";
        label.setAttribute("aria-hidden", "true");
        label.textContent = text;
        document.body.appendChild(label);
        document.body.classList.add("dragging-item");
      }
      label!.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
      showZone(resolve(ev.clientX, ev.clientY));
    }
    function onUp(ev: MouseEvent) {
      const r = started ? resolve(ev.clientX, ev.clientY) : null;
      const was = started;
      teardown();
      if (was) swallowClick();
      if (r) latest.current.onDrop(what, r.dest);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key !== "Escape") return;
      ev.stopPropagation();
      cancel();
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("keydown", onKey, true);
    cancelRef.current = cancel;
  }, []);

  useEffect(() => () => cancelRef.current?.(), []);

  return useMemo(() => ({
    beginTreeDrag: (e: PointerLike, item: Item, label: string) => begin(e, item, label),
    beginTabDrag: (e: PointerLike, tabId: string, label: string) => begin(e, { tabId }, label),
  }), [begin]);
}
