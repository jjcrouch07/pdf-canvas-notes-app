import { Menu, MenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";

const sep = () => PredefinedMenuItem.new({ item: "Separator" });
const std = (item: "Undo" | "Redo" | "Cut" | "Copy" | "Paste" | "SelectAll" | "Hide" | "HideOthers" | "ShowAll" | "Quit" | "CloseWindow" | "Minimize" | "About") => PredefinedMenuItem.new({ item: item === "About" ? { About: null } : item });

/**
 * Sets the app menu with File > New Window (Cmd+N). A custom menu replaces the default one, so the standard
 * app, Edit and Window items are rebuilt here; without Edit, Cmd+C/V/X/Z/A would stop working in the editor.
 */
let built: Promise<Menu> | null = null;

export async function installAppMenu(onNewWindow: () => void): Promise<void> {
  // Built once per window; calling again (on focus) only makes this window's menu the app menu again.
  built ??= buildMenu(onNewWindow);
  try { await (await built).setAsAppMenu(); } catch (err) { built = null; throw err; }
}

async function buildMenu(onNewWindow: () => void): Promise<Menu> {
  const newWindow = await MenuItem.new({ id: "new-window", text: "New Window", accelerator: "CmdOrCtrl+N", action: onNewWindow });
  return Menu.new({
    items: [
      await Submenu.new({ text: "PDF Notes", items: [await std("About"), await sep(), await std("Hide"), await std("HideOthers"), await std("ShowAll"), await sep(), await std("Quit")] }),
      await Submenu.new({ text: "File", items: [newWindow, await sep(), await std("CloseWindow")] }),
      await Submenu.new({ text: "Edit", items: [await std("Undo"), await std("Redo"), await sep(), await std("Cut"), await std("Copy"), await std("Paste"), await std("SelectAll")] }),
      await Submenu.new({ text: "Window", items: [await std("Minimize")] }),
    ],
  });
}
