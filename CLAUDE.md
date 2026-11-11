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

## Go live

Local only: "go live" means `npm run tauri build -- --bundles app` producing a macOS `.app`. There is no GitHub remote;
never push and nothing is deployed.
