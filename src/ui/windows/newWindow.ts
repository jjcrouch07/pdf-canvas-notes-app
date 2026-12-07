import { WebviewWindow } from "@tauri-apps/api/webviewWindow";

/** Opens another app window (it starts on the notebook picker, like any window). Rejects if it cannot be created. */
export function openNewWindow(): Promise<void> {
  return new Promise((resolve, reject) => {
    // Distinct per window; "win-" matches the capability that gives new windows the main window's permissions.
    const w = new WebviewWindow(`win-${Date.now()}`, {
      url: "index.html",
      title: "PDF Notes",
      width: 1440,
      height: 900,
      minWidth: 1280,
      minHeight: 640,
    });
    void w.once("tauri://created", () => resolve());
    void w.once<string>("tauri://error", (e) => reject(new Error(typeof e.payload === "string" ? e.payload : "The window could not be opened.")));
  });
}
