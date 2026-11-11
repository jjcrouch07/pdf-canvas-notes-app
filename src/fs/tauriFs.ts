import { exists, readTextFile, rename, writeTextFile } from "@tauri-apps/plugin-fs";
import type { NotebookFs } from "../core/notebook";

/** NotebookFs backed by Tauri's fs plugin, rooted at a folder the user picked. */
export function tauriFs(folder: string): NotebookFs {
  const at = (rel: string) => `${folder.replace(/\/$/, "")}/${rel}`;
  return {
    readText: async (rel) => ((await exists(at(rel))) ? readTextFile(at(rel)) : null),
    writeText: (rel, text) => writeTextFile(at(rel), text),
    rename: (from, to) => rename(at(from), at(to)),
  };
}
