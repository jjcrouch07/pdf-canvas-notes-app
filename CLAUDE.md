# pdf-canvas-notes-app

Mac-only Tauri 2 + React + TypeScript + PDF.js + TipTap notes app. Design and plans are in `docs/superpowers/`.

## Commands

- Test: `npm test` (Vitest, jsdom)
- Typecheck: `npm run typecheck`
- Run: `npm run tauri dev` (needs Rust)
- Build: `npm run tauri build -- --bundles app` (a local macOS `.app`; a plain `tauri build` also tries a .dmg, which fails without Finder automation permission)

## Rules

- No custom Rust; file access goes through Tauri fs and dialog plugins from the web layer.
- Pure logic lives in `src/core/` with tests in `tests/core/`. Keep it free of DOM and Tauri.
- The Obsidian plugin at `~/dev/Coding/Personal/obsidian-pdf-canvas-notes` is read-only reference. Never modify it or import from it.
- No `window.alert/confirm/prompt`; use in-app modals.

## Workflow

Branches: `main` (released) <- `dev` (integration) <- one worktree branch per task.

- Day to day: worktree off `dev`, test, merge `--no-ff` into `dev`, remove the worktree.
- `dev` is for testing (`npm run tauri dev`). Never install an app built from `dev` or a feature branch.
- The installed app is only ever built from `main`, and `main` only changes on "go live".
- Check currency any time: `npm run app-status` (compares the installed app to the last go-live, `main` and `dev`).

## Go live

"Go live" means `npm run golive` (`scripts/golive.sh`), run only when the owner says so. It:

1. checks `main` and `dev` are clean and not behind `origin`, then runs `npm test` and `npm run typecheck` on `dev`
   (`npm run golive -- --check` stops here),
2. merges `dev` into `main` with `--no-ff`,
3. builds from the `main` checkout (`npm run tauri build -- --bundles app`),
4. replaces `~/Applications/PDF Notes.app` (refuses if the app is running),
5. tags `vYYYY.MM.DD`, records the release in `~/.pdf-notes-release`,
6. pushes `main`, `dev` and the tag to `origin`.

The GitHub remote (private) is a backup. Nothing else is deployed. Pushing `dev` and feature branches as backup is fine at any time.
