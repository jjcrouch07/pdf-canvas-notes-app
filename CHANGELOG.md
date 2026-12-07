# Changelog

Format follows [Keep a Changelog](https://keepachangelog.com/). Releases are tagged `vYYYY.MM.DD`.

## [Unreleased]

- Added: New Window (Cmd+N, File menu) opens another window; each window shows a different notebook, and one that is open elsewhere is marked "Open in another window" and brought forward instead of opened twice.
- Fixed: a new list item's marker keeps the font before any text is typed.
- Fixed: the font and size pickers show "Mixed" when the selection has several, so choosing one changes all of it; the text color menu marks no swatch for a mixed selection.
- Fixed: the highlight menu shows the highlight color at the caret, and none for a mixed selection.
- Added: a Content-Security-Policy that limits the app to its own files, so a malicious script in a note or PDF cannot load or run outside code.
- Changed: "colour" is spelled "color" throughout the app and docs.
- Repository polish for public release: license, notices, contributing and security policy, CI, issue templates.
- Download section in the README and `npm run release` to publish a zipped, checksummed app as a GitHub Release.

## [v2026.12.02-2] - 2026-12-02

- Docs: README describes the app, features, setup and layout.

## [v2026.12.02] - 2026-12-02

### Added
- Tags on notebooks and notes, with filter and group by tag.
- Move a note to another notebook.
- Typo flagging and autocorrect in notes.
- Name a bookmark as you add it.
- Typing `1)` or `a)` starts a numbered list; a marker typed at the start of a list item restyles it.
- A new nested list reuses the style used at the same level.

### Fixed
- Tab after Shift+Tab rejoins the list below so numbering continues.
- List markers and new items keep the text's font; a nested item no longer inherits its parent's marker font.
- Modal no longer steals focus while typing.
- The work area no longer drifts sideways.
- Save keeps a tag typed without pressing Enter.
- A failed move says so instead of reporting success.

## [v2026.12.01] - 2026-12-01

### Added
- Tab stops with alignment kinds (left, center, right, decimal); click a ruler marker to change the kind.
- PDF text box tool.
- Rename a tab by double-clicking it.
- Semester sections: notebooks one folder down are grouped by section.
- Page box shows and accepts the printed page number.

### Changed
- Notebook counts update on every add or remove.
- Sub-notes removed; old files load flat.

## [v2026.11.23] - 2026-11-23

- Earlier releases. See the git history.

[Unreleased]: https://github.com/jjcrouch07/pdf-canvas-notes-app/compare/v2026.12.02-2...HEAD
[v2026.12.02-2]: https://github.com/jjcrouch07/pdf-canvas-notes-app/compare/v2026.12.02...v2026.12.02-2
[v2026.12.02]: https://github.com/jjcrouch07/pdf-canvas-notes-app/compare/v2026.12.01...v2026.12.02
[v2026.12.01]: https://github.com/jjcrouch07/pdf-canvas-notes-app/compare/v2026.11.23...v2026.12.01
[v2026.11.23]: https://github.com/jjcrouch07/pdf-canvas-notes-app/releases/tag/v2026.11.23
