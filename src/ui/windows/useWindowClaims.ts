import { emit, listen } from "@tauri-apps/api/event";
import { getAllWebviewWindows, getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useMemo, useState } from "react";
import { createClaimsController, type ClaimsBus } from "./claimsController";

/** Tauri events reach every window including the sender, so drop our own (each payload carries the sender's label). */
function tauriBus(self: string): ClaimsBus {
  return {
    emit: (event, payload) => { void emit(event, payload).catch(() => {}); },
    listen: (event, cb) => {
      let off: (() => void) | undefined;
      let stopped = false;
      void listen<{ label?: string }>(event, (e) => { if (e.payload?.label !== self) cb(e.payload); })
        .then((f) => { if (stopped) f(); else off = f; })
        .catch(() => {});
      return () => { stopped = true; off?.(); };
    },
  };
}

/**
 * Brings another window to the front (used when a notebook is already open there).
 * A plain focus call makes it the key window, but window managers (Stage Manager and similar apps) can leave it behind,
 * so it is also pinned on top for a moment, which orders it in front of every other window.
 */
export async function focusWindow(label: string): Promise<void> {
  const w = await WebviewWindow.getByLabel(label);
  if (!w) return;
  await w.unminimize().catch(() => {});
  await w.show().catch(() => {});
  await w.setFocus().catch(() => {});
  await w.setAlwaysOnTop(true).catch(() => {});
  await w.setFocus().catch(() => {});
  await w.setAlwaysOnTop(false).catch(() => {});
}

/** Which notebook is open in which window. Re-renders its caller when another window's claim changes. */
export function useWindowClaims() {
  const [, bump] = useState(0);
  const controller = useMemo(() => {
    const label = getCurrentWebviewWindow().label;
    return createClaimsController({
      label,
      bus: tauriBus(label),
      liveLabels: async () => (await getAllWebviewWindows()).map((w) => w.label),
      onChange: () => bump((n) => n + 1),
    });
  }, []);
  useEffect(() => {
    controller.start();
    // Windows closing changes who is alive without any event, so look again now and then and when this window gets focus.
    const look = () => void controller.refresh().then((changed) => { if (changed) bump((n) => n + 1); }).catch(() => {});
    const timer = window.setInterval(look, 2000);
    window.addEventListener("focus", look);
    look();
    return () => { window.clearInterval(timer); window.removeEventListener("focus", look); controller.stop(); };
  }, [controller]);
  return controller;
}
