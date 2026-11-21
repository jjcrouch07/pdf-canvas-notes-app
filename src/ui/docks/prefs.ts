import type { KeyValueStore } from "../../core/recent";

const KEY = "pdfnotes.hlLayout";
export type HlLayout = "cards" | "compact";

/** The saved highlights layout; cards unless the store says compact. */
export function loadHlLayout(store: KeyValueStore): HlLayout {
  try { return store.getItem(KEY) === "compact" ? "compact" : "cards"; } catch { return "cards"; }
}

export function saveHlLayout(store: KeyValueStore, v: HlLayout): void {
  try { store.setItem(KEY, v); } catch { /* a full or blocked store only loses the preference */ }
}
