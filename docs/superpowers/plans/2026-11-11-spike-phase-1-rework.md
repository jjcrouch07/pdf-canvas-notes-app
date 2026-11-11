# PDF Notes App, Phase 1 Rework Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the Phase 1 spike branch (`feat/spike-phase-1`) in line with the amended spec and the approved UI design: a notebook holds several textbooks and the owner's own note sections and pages; `@` tags a chapter; highlights come in by drag, **Add to note** or **Clip to note**; the screen is four columns.

**Builds on:** the 13 commits already on `feat/spike-phase-1`. The original plan (`2026-11-11-spike-phase-1.md`) stays as history. Its Tasks 0, 1 and 3 are done and stand. Everything else is replaced or reworked here.

**Specs:** `docs/superpowers/specs/2026-11-11-pdf-notes-app-design.md` (amended 2026-11-11) and `docs/ui-design.md`. Executors read both. Where they disagree, `docs/ui-design.md` wins until the spec says otherwise.

**Architecture and stack:** unchanged (Tauri 2 with no custom Rust, Vite + React + TypeScript, PDF.js, TipTap 2, Vitest + jsdom). Pure logic lives in `src/core/` with Vitest tests; `src/ui/` stays thin and is verified by hand against the owner's own textbook.

## What the branch already has (keep)

`pageNumbers.ts`, `highlight.ts` (geometry), `listMarkers.ts`, `quotes.ts` (`findQuotes`, `quotesOnPage`, `unlinkHighlight`, `nextQuoteIndex`), `queue.ts`, `selectionRange.ts`, `resolveOutline` in `toc.ts`, the editor extensions `orderedListStyle.ts`, `highlightQuote.ts`, `replaceDocument.ts`, `PdfPane.tsx`, `LibraryPane.tsx`, `Modal.tsx`, atomic save and corrupt-file handling in `notebook.ts`. Reuse them. Do not rewrite them.

## Global Constraints

- macOS only. Stack is firm. No pan/zoom canvas, no React Flow, no sync, no accounts, no network.
- No read/write mode anywhere. Tools (Select, Travel) are tool states and are allowed.
- Notebook folder: its textbook PDFs, `notes.json`, `annotations.json`. Human-readable JSON with a `version` field. No migration from the Obsidian plugin.
- Printed page numbers are shown everywhere. File pages (1-based) are what is stored and addressed.
- The plugin at `~/dev/Coding/Personal/obsidian-pdf-canvas-notes` is read-only reference. Never modify or import from it.
- Highlights: single-page selections, one colour, no categories. Notes hold a highlight id plus cached quote text.
- No `window.alert`, `confirm` or `prompt`. Every async action shows a visible loading state, disables its trigger and guards against double submit.
- **Git (changed from the original plan):** local only, no remote, never push. Work stays on `feat/spike-phase-1` in its worktree. Merge `dev` into it once (Task R0). At the end merge it into **`dev`** with `--no-ff` (`Merge feat/spike-phase-1: phase 1 spike`). Never merge into `main`; "go live" is separate and means a local `npm run tauri build` producing a macOS `.app`. Small Conventional Commits, each ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Commands: `npm test`, `npm run typecheck`, `npm run tauri dev`, `npm run tauri build`.
- Not in the spike: the ribbon tabs, the Draw tab, the tab-stop ruler, free text boxes, ink, sticky notes, flashcards. The notes pane keeps a plain toolbar. Storage must not block free boxes and ink later (Task R1 pins this).
- Design tokens come from `docs/ui-design.md` (Look). Use CSS variables, not literals in components.

## Review Focus

Each has a pinned test or a hand check in the owning task.

1. A PDF with no outline, or entries that won't resolve: the book opens, the `@` menu is empty apart from manual entries, and manual entry creation works (R2, R6).
2. Page labels absent, or roman-numeral front matter; a manual offset always wins (already tested).
3. Empty, whitespace or two-page selections; a selection made inside the notes pane creates no highlight (already tested).
4. The same highlight quoted twice, on two different pages; a highlight deleted while quoted anywhere (R5).
5. Missing, corrupt, older-version or newer-version `notes.json` / `annotations.json`: never overwrite silently, keep the bad file, tell the user (R1).
6. A tag whose contents entry no longer exists (outline changed); two tags in one block; a tag in the last block; a tag in an otherwise empty page (R3).
7. Autosave flushes on page switch, notebook switch and window close (R6).

## Shared types (replace `src/core/types.ts` in Task R1)

```ts
export interface HlRect { x: number; y: number; w: number; h: number }
export interface Highlight { id: string; bookId: string; page: number; text: string; rects: HlRect[]; created: number } // page = 1-based file page
export interface ManualEntry { title: string; page: number }
export interface Textbook { id: string; file: string; title: string; pageOffset: number | null; manualEntries: ManualEntry[] }
export interface NoteSection { id: string; title: string; pageIds: string[] }
export interface NotePage { id: string; title: string; created: number; doc: import("@tiptap/core").JSONContent; [extra: string]: unknown } // extra keys (future boxes, ink) must round-trip untouched
export interface NotebookData { books: Textbook[]; sections: NoteSection[]; pages: Record<string, NotePage>; highlights: Highlight[] }
```

---

### Task R0: Merge `dev` in and get a clean baseline

**Files:** none (git only).

- [ ] **Step 1:** In the `feat/spike-phase-1` worktree run `git fetch`, then `git merge dev -m "Merge dev into feat/spike-phase-1: amended spec, UI design, rework plan"`. This is the one allowed bring-up-to-date merge. No rebase.
- [ ] **Step 2:** Run `npm test` and `npm run typecheck`. Report the actual output. Both must be green before any change; if they are not, stop and report.
- [ ] **Step 3:** No commit (the merge commit is the commit).

### Task R1: Notebook storage v2

**Files:** Modify `src/core/types.ts`, `src/core/notebook.ts`, `src/fs/tauriFs.ts` (only if the adapter needs `mkdir` and `copyFile`); Test `tests/core/notebook.test.ts` (rewrite), using the in-memory `NotebookFs`.

**Produces:** the shared types above, and
```ts
export interface NotebookFs { readText(rel: string): Promise<string | null>; writeText(rel: string, text: string): Promise<void>; rename(from: string, to: string): Promise<void> }
export const emptyNotebook: () => NotebookData
export function loadNotebook(fs: NotebookFs): Promise<{ data: NotebookData; warnings: string[] }>
export function saveNotes(fs: NotebookFs, data: NotebookData): Promise<void>        // notes.json: {version:2, books, sections, pages}
export function saveAnnotations(fs: NotebookFs, data: NotebookData): Promise<void>  // annotations.json: {version:2, highlights}
export function textbookPath(book: Textbook): string                                  // "textbooks/<file>"  (designer's call)
```
Rules (keep the original behavior, change the version): saves write `<name>.tmp` then rename. A file that fails to parse is renamed `<name>.corrupt-<timestamp>`, a warning is returned, and that file starts empty. A file with `version` greater than 2 is left untouched, warned about, and its saves throw. **New:** a file with `version` 1 is the old spike format; it is renamed `<name>.v1-<timestamp>`, a warning is returned, and it starts empty (no migration; designer's call, since only spike test data exists). A page id listed in a section but missing from `pages` is dropped from the section with a warning. A page that no section lists is kept unchanged. Unknown extra keys on a `NotePage` survive load and save byte-for-byte equal in meaning.

- [ ] **Step 1: Write failing tests:** missing files give an empty notebook with no warnings; round trip keeps books, sections, pages, highlights (including `bookId`); corrupt `notes.json` is renamed aside with a warning and `annotations.json` still loads; a version 1 file is renamed `.v1-` aside with a warning; a version 3 file is untouched, warned, and `saveNotes` rejects; a write that fails on rename leaves the previous file intact; a page with extra keys `{boxes: [...], ink: [...]}` round-trips with those keys unchanged; a section listing a missing page id loses that id and warns; an unlisted page is preserved.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: notebook storage v2 with textbooks, sections and pages`.
- [ ] **Step 6:** Delete `orphanNoteKeys` callers as they appear; `npm run typecheck` will list them. Do not fix `App.tsx` here; leave it failing typecheck only if Task R6 is not next. Prefer making the change in one commit with R6's compile fixes if the tree cannot build in between, and say so in the commit body.

### Task R2: Contents entries

**Files:** Modify `src/core/toc.ts`; Test `tests/core/toc.test.ts` (rewrite the removed parts).

**Remove:** `buildChapters`, `defaultChapterLevel`, `tocLevels`, `chapterForPage`, `orphanNoteKeys`, and the `Chapter` type. Keep `resolveOutline`, `TocEntry`, `OutlineSource`.

**Produces:**
```ts
export interface ContentsEntry { id: string; title: string; page: number; level: number }   // page = file page
export function contentsEntries(entries: TocEntry[], manual: ManualEntry[]): ContentsEntry[]
export function entryChain(entries: ContentsEntry[], filePage: number): ContentsEntry[]       // deepest first, up to the top-level ancestor; [] before the first entry
export function filterEntries(entries: ContentsEntry[], query: string): ContentsEntry[]       // for the @ menu
```
Rules: `contentsEntries` drops entries with a null page, keeps outline order, merges manual entries at level 0 by page, collapses an exact duplicate (same title and page) to the first, and gives each entry a stable `id` of `<page>:<slug(title)>:<n>` where `n` counts earlier entries with the same page and slug. `entryChain` takes the last entry whose page is at or before `filePage`, then walks back to its ancestors (the nearest earlier entry with a lower level, repeatedly). `filterEntries` matches title case-insensitively; titles that start with the query rank first, then other substring matches, each in contents order; an empty query returns all.

- [ ] **Step 1: Write failing tests:** (a) outline 4 / 4.1 / 4.2 on pages 4/4/5: `entryChain(…, 5)` is `[4.2, 4]`, `entryChain(…, 4)` is `[4.1, 4]` (the later entry on that page wins); (b) page before the first entry gives `[]`; (c) null-page entry dropped; (d) duplicate title and page collapses; (e) two entries with the same page and title slug get ids ending `:0` and `:1`; (f) manual entries merge in page order and survive an empty outline; (g) `filterEntries("rec", …)` ranks "Receptor kinases" before "Ligands and receptors"; empty query returns all; no match returns `[]`; (h) `resolveOutline` tests from the original plan still pass.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: contents entries and chapter chain`.

### Task R3: Chapter tags

**Files:** Create `src/core/tags.ts`, `src/editor/chapterTag.ts`, `src/editor/chapterMention.ts`; delete `src/editor/highlightMention.ts`; Test `tests/core/tags.test.ts`, `tests/editor/chapterTag.test.ts` (jsdom, headless TipTap).

**Produces** (operate on TipTap JSON; node name `chapterTag`, inline atom, attrs `{ bookId: string, entryId: string, title: string, page: number }`; `title` and `page` are cached, like quotes):
```ts
export interface TagInfo { bookId: string; entryId: string; title: string; page: number; block: number }   // block = top-level block index holding the tag
export interface TagRegion { bookId: string; entryId: string; fromBlock: number; toBlock: number }        // toBlock exclusive
export function findTags(doc: JSONContent): TagInfo[]                       // document order
export function taggedRegions(doc: JSONContent): TagRegion[]               // a tag covers its own block and everything below until the next tag's block
export interface TagSpot { pageId: string; block: number; entryId: string }
export function spotsForChain(pages: { id: string; doc: JSONContent }[], bookId: string, chain: ContentsEntry[]): TagSpot[]  // deepest entry first, then page order, then block order
export function taggedEntryIds(pages: { doc: JSONContent }[], bookId: string): Set<string>
export function nextSpotIndex(count: number, last: number | null): number   // same cycle as nextQuoteIndex; may simply re-export it
```
Scope rule (owner decided): a tag covers everything below it on its page until the next tag. Two tags in one block: the later one starts the region in that block, the earlier one's region is empty (`fromBlock === toBlock`). A tag in the last block covers just that block.

- [ ] **Step 1: Write failing tests:** `findTags` returns tags in order with block indices; `taggedRegions` for tags at blocks 0 and 3 of a 6-block doc gives 0..3 and 3..6; two tags in block 2 give an empty first region and a second region from 2 to the end; no tags gives `[]`; `spotsForChain` puts a tag on the deepest chain entry before one on its parent, then orders by page and block, and ignores tags for another `bookId`; `taggedEntryIds` collects ids across pages.
- [ ] **Step 2:** FAIL. **Step 3:** Implement `tags.ts`. **Step 4:** PASS. **Step 5:** Commit `feat: chapter tag helpers`.
- [ ] **Step 6: Write failing editor tests:** typing `@` opens the suggestion with entries from `filterEntries`; choosing one deletes the `@query` text and inserts a `chapterTag` with the entry's attrs; the node survives `getJSON()` then `setContent()`; an `@` in the middle of a word does not open the menu (match TipTap's default); with no entries the menu stays closed.
- [ ] **Step 7:** FAIL. **Step 8:** Implement `chapterTag.ts` (renders `@<title>` and the page label, styled as a chip; chip click calls an `onJump({ bookId, page })` option) and `chapterMention.ts` (reuse the `@tiptap/suggestion` plumbing from `highlightMention.ts`; items come from an injected `getEntries()` for the open textbook; show the printed page label per row). Remove `HighlightMention` from `extensions.ts`. **Step 9:** PASS. **Step 10:** Commit `feat: @ chapter tags`.

### Task R4: Getting highlights into notes

**Files:** Modify `src/ui/PdfPane.tsx`, `src/ui/LibraryPane.tsx`, `src/ui/NotesPane.tsx`; reuse `insertHighlightQuote` and the drop handler already on the branch.

- [ ] **Step 1:** PDF selection popover: keep "Highlight"; rename "Insert at cursor" to **Clip to note**. It creates the highlight if needed and inserts a quote at the notes editor's last cursor, falling back to the end of the open page.
- [ ] **Step 2:** Library cards get **Add to note** (same insertion as Clip to note, for an existing highlight). Disabled with a tooltip when no note page is open. The drag path stays.
- [ ] **Step 3:** Confirm no `@` path inserts a highlight (the old mention extension is gone after R3).
- [ ] **Step 4: Verify by hand:** all three methods insert a quote with a `p.N` pill; Clip to note with no note open does nothing destructive and says why. **Step 5:** Commit `feat: clip to note and add to note`.

### Task R5: Jumps and travel across note pages

**Files:** Modify `src/core/quotes.ts`; Test `tests/core/quotes.test.ts` (additions); logic wiring in `src/ui/App.tsx` and `NotesPane.tsx`.

**Produces:**
```ts
export interface QuoteSpot { pageId: string; index: number }
export function findQuotesAcross(pages: { id: string; doc: JSONContent }[], id: string, currentPageId: string | null): QuoteSpot[]  // current page first, then page order; index = order within that page
export function quotesOnFilePage(pages: { id: string; doc: JSONContent }[], bookId: string, filePage: number): QuoteSpot[]
```
`quotesOnFilePage` needs the quote's book: add `bookId` to the `highlightQuote` attrs (default `null` for quotes made before; treat `null` as "any book" only when the notebook has one textbook).

- [ ] **Step 1: Write failing tests:** `findQuotesAcross` finds the same id on two pages, current page first; ids absent give `[]`; `quotesOnFilePage` returns only quotes for that book and page; deleting a highlight with `unlinkHighlight` over every page leaves text and page and nulls the id (extend the existing test to two pages).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: quote lookup across note pages`.
- [ ] **Step 6: Highlight to notes:** clicking a highlight in the PDF opens the first page with a quote for it (`findQuotesAcross`, current page first), scrolls to the next quote, and flashes it; repeated clicks cycle (`nextQuoteIndex`). If it is quoted nowhere, flash its library card and show a brief message.
- [ ] **Step 7: Pill to highlight** is unchanged: scroll the PDF (opening the right textbook if needed) and flash the highlight.
- [ ] **Step 8: Tag chip to PDF:** clicking a chip opens its textbook (if it is not open), scrolls to the cached page, and flashes the matching contents entry in the drawer.
- [ ] **Step 9: Travel** (toolbar toggle, default off; off means page clicks do nothing). On a page click with Travel on: first, if `quotesOnFilePage` finds quotes for that page, go to the first (cycling on repeat). Otherwise compute `entryChain` for the clicked page, then `spotsForChain` over every note page; open that page, scroll to the tag's block, and flash it. Repeated clicks within the same chapter cycle through the spots with `nextSpotIndex` (designer's call; confirm). If there are no spots, show "No notes tagged for <deepest entry title>" with a **Tag here** action that inserts a chip for the chain's top-level entry at the open note's cursor (message only when no note is open).
- [ ] **Step 10: Delete a highlight:** after the in-app confirm, run `unlinkHighlight` over every note page and the live editor, then save both files.
- [ ] **Step 11: Verify by hand:** every jump direction; travel on a page whose chapter is tagged on two pages (cycles), on an untagged chapter (message and Tag here), and on a page with a linked quote. **Step 12:** Commit `feat: jumps and travel across note pages`.

### Task R6: App shell, notebook tree and panes

**Files:** Modify `src/ui/App.tsx`, `NotesPane.tsx`, `PdfPane.tsx`, `LibraryPane.tsx`, `TocPanel.tsx`, `src/styles.css`; Create `src/ui/NotebookTree.tsx`, `NotebookSwitcher.tsx`, `ContentsDrawer.tsx`; delete `TocPanel.tsx` once `ContentsDrawer.tsx` replaces it. Reference: `docs/ui-design.md` and the canvas mockup.

**Layout (1440 wide, Mac):** notebook tree 220, PDF 380, notes flexible, highlight library 290 on the right. No app-wide header; each pane has its own chrome. Set the Tauri minimum window width to 1280. How it behaves narrower is not designed; do not invent it.

- [ ] **Step 1: Notebook tree.** Header is the switcher button (notebook name and a chevron). Below it a search box (filters the tree), then two groups: **Textbooks** (the notebook's PDFs) and **Notes** (sections with their colour dot, and pages under them). Clicking a textbook opens it in the PDF pane; clicking a page opens it in the notes pane. Items open in a pane are tagged `PDF` or `Note`. Footer buttons: **New note** and **Add textbook**.
- [ ] **Step 2: Notebook switcher.** A dropdown listing recent notebooks (folders remembered in `localStorage`; no scanning of the disk), a find box, and **New notebook**. Counts (textbooks, notes) are cached in `localStorage` at last open (designer's call). Switching saves the current notebook (flush), swaps the tree, both panes' open tabs and the library, and restores what was open last time in that notebook (remember open tabs per notebook in `localStorage`).
- [ ] **Step 3: New notebook and Add textbook.** New notebook: pick a parent folder and a name, create the folder; it starts empty. Add textbook: pick a PDF, copy it to `textbooks/<name>.pdf`, add a `Textbook` entry, open it. Both show a loading state and disable while running. Do not grant blanket filesystem access; the scope stays the user-chosen folder (as in the original Task 0).
- [ ] **Step 4: PDF pane chrome.** One slim header: file name and a **Contents** button. No file tabs. Toolbar: previous/next page, the highlight colour swatch (one colour in the spike), **Clip to note**. Under it: page position and zoom, using printed page labels.
- [ ] **Step 5: Contents drawer.** Opens over the left of the PDF pane (about 250 px): filter box, entries with printed page numbers and indentation by level, the current entry highlighted with its ancestors expanded, a dot on entries tagged in notes (`taggedEntryIds`), a legend line at the bottom. Clicking an entry scrolls the PDF and closes the drawer. It also holds the page-offset control ("This page is printed page [N]" and "Use PDF page labels"; designer's call on placement) and, when there is no usable outline, an **Add entry** form (title and page) saving to `Textbook.manualEntries`.
- [ ] **Step 6: Notes pane.** Tabs for open pages (new page goes in the selected section; if the notebook has no section, create one called "Notes" without asking). One TipTap editor swaps content per active page. A plain toolbar only (style, size, bold, italic, underline, bullets, numbering); no ribbon tabs, ruler, boxes or ink in the spike. A status bar shows word count and "Saving…/Saved". Autosave is debounced and flushes on page switch, notebook switch and window close.
- [ ] **Step 7: Highlight library panel.** Header with the count for the open notebook. Tabs All, This page, Unused (unused means not quoted on any page, from `findQuotesAcross`). Search box. Cards grouped by textbook then page: colour chip, printed page, quote text, **Go to page**, **Add to note**, and an "In note" tag when quoted. Footer hint: drag a highlight into the note.
- [ ] **Step 8: Tokens.** Put the colours and type from `docs/ui-design.md` in CSS variables on `:root` (teal accent, selected tint, text, secondary text, surfaces, highlight colours; Atkinson Hyperlegible for UI and JetBrains Mono for page numbers and file names, bundled locally because there is no network). Align the row heights across panes (strip 40, tabs row 30, toolbar 48, strip 26 where a pane has them).
- [ ] **Step 9: Verify by hand** with the owner's textbook plus a second small PDF: create a notebook, add both books, make two sections with pages, switch notebooks and back (open tabs restored), quit mid-typing and reopen, and hand-corrupt `notes.json` (banner, no data loss). **Step 10:** Commit in small steps: `feat: notebook tree and switcher`, `feat: contents drawer`, `feat: notes pages and autosave`, `feat: highlight library panel`, `style: design tokens`.

### Task R7: Wrap-up

- [ ] **Step 1:** Run `npm test`, `npm run typecheck` and `npm run tauri build`. Report the actual output. Say which UI was checked in the running app and which was only built.
- [ ] **Step 2:** Walk the owner through the spec's Success paragraph (open a textbook, read a chapter, type notes on a page, tag the chapter with `@`, pull in highlights, click between PDF and notes in both directions) and list anything that felt off, especially lists and travel.
- [ ] **Step 3:** Update `CLAUDE.md` if commands changed. Merge `feat/spike-phase-1` into **`dev`** with `--no-ff`, remove the worktree, and report unpushed work (there is no remote). Ask before deleting the branch. Do not touch `main`.

## Designer's calls to confirm

- Version 1 spike files are set aside, not migrated.
- Textbook PDFs live in `textbooks/` inside the notebook folder.
- Travel cycles through tagged spots on repeated clicks within the same chapter.
- "Tag here" tags the chapter at the top of the chain, at the open note's cursor.
- Recent notebooks come from `localStorage`; counts are cached at last open.
- The page-offset control lives in the contents drawer.
- Window minimum width 1280; narrower layout left undesigned.

## Open questions for the owner

- Free text boxes and ink: confirm Phase 2.
- Whether a chapter tag should also appear on the PDF page (a marker beside the heading). Not in the mockup.
