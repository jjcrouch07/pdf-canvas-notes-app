# Contributing

Thanks for your interest. This is a personal project; issues and focused pull requests are welcome, but I may decline
changes that do not fit the direction of the app.

## Setup

Requires macOS, Node 18+ and [Rust](https://www.rust-lang.org/tools/install).

```sh
npm ci
npm run tauri dev   # run the app
npm test            # Vitest
npm run typecheck
```

## Ground rules

- **Tests first.** Add or update a test with every behavior change. Pure logic goes in `src/core/` with tests in
  `tests/core/`; keep that folder free of DOM and Tauri.
- **No custom Rust.** File access goes through Tauri's fs and dialog plugins from the web layer.
- **No `alert`, `confirm` or `prompt`.** Use the in-app modals.
- **Loading feedback.** Any async action shows progress and blocks double submits.
- **Privacy.** Use invented text in tests, fixtures and screenshots. Never include real personal data.

## Branches and commits

- Branch from `dev`, one branch per task, and open the pull request against `dev`. `main` holds released code only.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- Keep commits small, one logical change each. Merge with a merge commit, not a squash.
- `npm test` and `npm run typecheck` must pass.

## Reporting bugs

Open an issue using the template. Include the app version, macOS version, and steps to reproduce. For security
problems see `SECURITY.md`.
