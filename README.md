# PDF Notes

A Mac desktop app for taking typed notes beside a PDF textbook. The PDF sits on one side and your notes on the other,
and **everything you see is editable**: there is no read/write mode to switch before you can type.

Built with Tauri 2, React 19, TypeScript, PDF.js and TipTap. It started as an Obsidian plugin
(canvas cards were embedded editors with a mode toggle) and was rewritten as a standalone app.

## What it does

- **Notes beside the PDF.** Rich-text pages grouped into notebooks, with list styles (`1)`, `a)`, nested outlines),
  tab stops (left, center, right, decimal), typo flagging and autocorrect.
- **Highlights library.** Highlights are stored separately from notes. Notes reference a highlight instead of copying
  it, so quotes never drift out of date. A `p.N` pill jumps from a note to the page, and back again.
- **Chapter tags.** Type `@` to tag a chapter from the book's table of contents; a tag covers everything below it until
  the next one.
- **Printed page numbers.** `p.1` is the page that says 1, with front matter left out of the count.
- **Navigation.** Table of contents, bookmarks (named as you add them), thumbnails, in-document search.
- **Organization.** Tag notebooks and notes, filter and group by tag, move a note between notebooks.
- **Plain storage.** One folder per notebook, readable without the app. No accounts, sync or network access.

Planned, not built yet: flashcards tied to the book.

## Download

Grab the latest `PDF-Notes-<version>-macos-apple-silicon.zip` from the
[Releases page](https://github.com/jjcrouch07/pdf-canvas-notes-app/releases/latest).

1. Unzip it and drag **PDF Notes** to your Applications folder.
2. The first time, right-click the app and choose **Open**, then **Open** again. The app is not code-signed, so macOS
   asks once. (If macOS says it is "damaged", run `xattr -cr "/Applications/PDF Notes.app"` in Terminal and try again.)
3. Optional: verify the file with `shasum -a 256 -c PDF-Notes-<version>-macos-apple-silicon.zip.sha256`.

Builds are for Apple Silicon Macs. On an Intel Mac, build from source (below). No accounts, no network access.

## Build from source

Requires macOS, Node 18+ and [Rust](https://www.rust-lang.org/tools/install) (for Tauri).

```sh
npm install
npm run tauri dev                      # run the app
npm test                               # Vitest suite
npm run typecheck
npm run tauri build -- --bundles app   # a local .app
```

## How it is organized

- `src/core/`: pure logic (highlights, notebooks, tags, page numbers, TOC, search). No DOM, no Tauri, covered by `tests/core/`.
- `src/editor/`: TipTap extensions (tab stops, list styles, autocorrect, chapter tags).
- `src/ui/`, `src/workspace/`: React panes, docks and the layout model.
- `src/fs/`: file access through Tauri's fs and dialog plugins; the app has no custom Rust.
- `docs/ui-design.md` and `docs/prototypes/`: the UI design record and interactive mockups.

The test suite has 800+ tests (`npm test`).

## How it was built

Written with an AI coding agent (Claude Code). I write the specs and make the design decisions, direct the work in
small branches, and review and test the results.

## Status

Personal project, in active development (v0.2.0). macOS only.

**Not for sale.** I have no plan to sell or commercialize this app and offer no paid version, support contract or
warranty. It is maintained to a professional standard (tests, CI, changelog, documented licenses) because I want it
to be solid, not because it is a product. Under the MIT license you are free to use and modify it.

## Contributing, security, license

- [CONTRIBUTING.md](CONTRIBUTING.md): setup, rules and branch workflow
- [SECURITY.md](SECURITY.md): reporting vulnerabilities, and keeping personal data out of reports
- [CHANGELOG.md](CHANGELOG.md): release notes
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): licenses of bundled components
- [LICENSE](LICENSE): MIT
