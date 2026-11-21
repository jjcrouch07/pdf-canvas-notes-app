# Notebooks folder (design, small change)

**Intent.** New notebook asks "where does the folder go" every time, and Open a notebook folder starts the picker with no location. The owner wants to set one folder for notebooks once. Owner confirmed both prompts bother them.

**What changes**
- A saved **notebooks folder** (localStorage `pdfnotes.notebooksFolder`, next to the other prefs).
- **New notebook** creates the folder inside it with no picker. If none is saved, the first New notebook asks once and saves the choice.
- **Open a notebook folder** starts its dialog inside the saved folder (`defaultPath`).
- The notebook switcher gets **Set notebooks folder…** to change it, and shows the current one.
- If the saved folder is gone or unreadable, New notebook falls back to the picker and re-saves.

**Non-goals.** Scanning the folder for notebooks (the app never scans the disk), a full settings screen, syncing the setting between machines.

**Approaches.** (1) Setting plus switcher item: chosen. (2) Reuse the last-picked parent automatically: rejected, hidden and can't be changed. (3) Settings screen: rejected, none exists and it is far bigger.

**Builder calls (mine).** Access after restart relies on the existing `tauri-plugin-persisted-scope`. Stored path only, no PII beyond a local path. No deploy; `main` only on "go live".
