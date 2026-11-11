# PDF Notes App, Phase 1 (Spike) Implementation Plan

> **Partly superseded 2026-11-11.** The spec was amended (several textbooks per notebook, own sections and pages, `@` chapter tags, four-column layout). Tasks 0, 1 and 3 below are done and stand. Everything else, including the Git constraint that merges into `main`, is replaced by `2026-11-11-spike-phase-1-rework.md`. Read that plan first.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Mac desktop app where you open a PDF textbook, get printed page numbers and a TOC, make persistent highlights listed in a library, type chapter notes in an always-editable OneNote-style doc, insert highlights into notes three ways, and jump between highlights and notes in both directions, including travel.

**Architecture:** Tauri 2 shell with no custom Rust; all file access through Tauri's fs and dialog plugins from the web layer. The web layer is Vite + React + TypeScript. All logic that can be pure lives in `src/core/` (no DOM, no Tauri) and is unit-tested with Vitest; React components in `src/ui/` are thin and verified by hand against the owner's own textbook PDF. A notebook is a folder: `book.pdf`, `notes.json`, `annotations.json`.

**Tech Stack:** Tauri 2, Vite, React 18, TypeScript, PDF.js (`pdfjs-dist`), TipTap 2 (`@tiptap/react`, `starter-kit`, `suggestion`), Vitest + jsdom. React is the designer's choice (the spec names no UI framework). Versions: latest stable at install, pinned by the lockfile.

**Spec:** `docs/superpowers/specs/2026-11-11-pdf-notes-app-design.md`. Executors read it too. Phases 2 (sticky notes, tab-stop ruler, markdown export) and 3 (flashcards) are out of scope here and get their own plans.

## Global Constraints

- macOS only. Stack is firm: Tauri 2 + TypeScript + PDF.js + TipTap. No canvas, no React Flow, no sync, no accounts, no network.
- No read/write mode toggle anywhere: whatever is visible is editable. "Travel" is a toolbar tool state and is allowed.
- Notebook folder holds `book.pdf`, `notes.json`, `annotations.json`; all human-readable JSON with a `version` field. No migration from the Obsidian plugin.
- Printed page numbers are shown everywhere (library, pills, TOC, viewer). File pages (1-based) are what is stored and addressed.
- The plugin at `~/dev/Coding/Personal/obsidian-pdf-canvas-notes` is read-only reference. Never modify it. Port pure logic into plain TypeScript with fresh Vitest tests; never import from it.
- Highlights: single-page selections, one colour, no categories. Notes hold a highlight id plus cached quote text; free-typed notes carry no PDF link.
- No `window.alert`, `confirm` or `prompt`; use in-app modals. Every async action shows a visible loading state, disables its trigger, and guards against double submit.
- Git: local only, no remote, never push. Work in a worktree branch `feat/spike-phase-1` off `main`, small Conventional Commits ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`, merge `--no-ff` into `main` locally at the end. "Go live" means a local `npm run tauri build` producing a macOS `.app`; nothing is deployed.
- Commands once Task 0 is done: test `npm test`, typecheck `npm run typecheck`, run `npm run tauri dev`, build `npm run tauri build`.

## Review Focus

Inputs the spec implies but doesn't spell out; each has a pinned test in the owning task.

1. A PDF with no outline, or outline entries whose destination won't resolve: must still open, with one "Notes" chapter and manual chapter creation (Task 2, 7).
2. Page labels absent, or front matter in roman numerals; a manual offset must always win over labels (Task 1).
3. Selections that are empty, whitespace, zero-width, or span two pages; a selection made inside the notes pane must not create a highlight (Task 3, 5).
4. Changing the TOC level re-keys chapters; existing notes must never be lost (Task 4). The same highlight inserted twice, and a highlight deleted while quoted in notes (Task 8).
5. Missing, corrupt or newer-version `notes.json` / `annotations.json`: never overwrite silently, keep the bad file, tell the user (Task 4). Autosave must flush when switching chapter or closing (Task 9).

## File Structure

- `src/core/types.ts`: shared types.
- `src/core/pageNumbers.ts`, `toc.ts`, `highlight.ts`, `listMarkers.ts`, `quotes.ts`, `notebook.ts`: pure logic, one test file each in `tests/core/`.
- `src/fs/tauriFs.ts`: adapter from Tauri plugins to `NotebookFs`.
- `src/ui/`: `App.tsx`, `PdfPane.tsx`, `HighlightOverlay.tsx`, `LibraryPane.tsx`, `TocPanel.tsx`, `NotesPane.tsx`, `Modal.tsx`, `Toolbar.tsx`.
- `src/editor/`: TipTap extensions: `orderedListStyle.ts`, `highlightQuote.ts`, `highlightMention.ts`.

## Shared types (`src/core/types.ts`, created in Task 1)

```ts
export interface HlRect { x: number; y: number; w: number; h: number }   // fractions of page, 0-1
export interface Highlight { id: string; page: number; text: string; rects: HlRect[]; created: number } // page = 1-based file page
export interface Chapter { key: number; title: string; startPage: number; endPage: number }             // key === startPage
export interface Settings { pageOffset: number | null; tocLevel: number | null; manualChapters: { title: string; page: number }[] }
export interface NotebookData { settings: Settings; notes: Record<string, import("@tiptap/core").JSONContent>; highlights: Highlight[] }
```

---

### Task 0: Scaffold and tooling

**Files:** Create the Tauri 2 + Vite + React + TS project at the repo root; `vitest.config.ts`; `.gitignore`; modify `CLAUDE.md`, `README.md`.

**Produces:** the commands listed under Global Constraints.

- [ ] **Step 1: Prerequisite (owner action).** Rust is not installed (`rustc: command not found`; Xcode Command Line Tools are present). Ask the owner to run `! curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`, then confirm `rustc --version` and `cargo --version` work in a new shell. Stop if they don't.
- [ ] **Step 2:** In the worktree, scaffold with `npm create tauri-app@latest` (template: React + TypeScript, package manager npm) into the repo root without overwriting `docs/`. Add `@tauri-apps/plugin-fs`, `@tauri-apps/plugin-dialog`, `vitest`, `jsdom`. Grant fs access to the user-chosen notebook folder only (Tauri capability scoped at runtime via the dialog plugin; do not grant blanket `$HOME`).
- [ ] **Step 3: Write the failing test** `tests/smoke.test.ts`: `expect(1 + 1).toBe(2)`, run `npm test`, confirm it runs under jsdom, then keep it as the sanity check.
- [ ] **Step 4:** `.gitignore` per the global baseline plus `src-tauri/target/`, `dist/`. Update `CLAUDE.md` with the commands and the "go live" meaning above; README: two lines on what the app is.
- [ ] **Step 5: Verify.** `npm test` passes; `npm run typecheck` passes; `npm run tauri dev` opens a window (owner or you confirm visually).
- [ ] **Step 6: Commit** `chore: scaffold tauri react app`.

### Task 1: Page numbers

**Files:** Create `src/core/types.ts`, `src/core/pageNumbers.ts`; Test `tests/core/pageNumbers.test.ts`. Reference: plugin `src/page-numbers.ts` (port the offset math and roman fallback).

**Produces:**
```ts
export interface PageLabelSource { labels: (string | null)[] | null; offset: number | null }
export function pageLabel(filePage: number, src: PageLabelSource): string
export function printedPage(filePage: number, offset: number): number
export function filePageOf(printed: number, offset: number): number   // max(1, printed - offset)
export function offsetFrom(filePage: number, printed: number): number
```

- [ ] **Step 1: Write failing tests** with these assertions: offset 12 → `pageLabel(13,…)` is `"1"`, `pageLabel(5,…)` is `"v"` (front matter in lowercase roman by file page); labels `["i","ii","1","2"]` and no offset → `pageLabel(3)` is `"1"`; labels null and offset null → `"3"`; **offset wins over labels** (labels say `"1"`, offset says otherwise → offset's answer); `offsetFrom(13, 1) === 12`; `filePageOf(1, 12) === 13`; `filePageOf(-5, 12) === 1`.
- [ ] **Step 2:** Run `npm test -- pageNumbers` → FAIL.
- [ ] **Step 3:** Implement the four functions plus `types.ts`.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat: printed page numbers`.

### Task 2: TOC and chapters

**Files:** Create `src/core/toc.ts`; Test `tests/core/toc.test.ts`. Reference: plugin `src/toc-sections.ts` (`resolveOutline`, `tocLevels`, `tocEntriesAtLevel`, `dedupe`).

**Consumes:** `Chapter`, `Settings`.
**Produces:**
```ts
export interface TocEntry { title: string; page: number | null; level: number; hasChildren: boolean }
export interface OutlineSource { getOutline(): Promise<any[] | null>; getDestination(n: string): Promise<any[] | null>; getPageIndex(ref: unknown): Promise<number> }
export function resolveOutline(doc: OutlineSource): Promise<TocEntry[]>
export function tocLevels(entries: TocEntry[]): number[]
export function defaultChapterLevel(entries: TocEntry[]): number
export function buildChapters(i: { entries: TocEntry[]; level: number | null; manual: Settings["manualChapters"]; pageCount: number }): Chapter[]
export function chapterForPage(chapters: Chapter[], filePage: number): Chapter
```
Rules: `defaultChapterLevel` is 0 unless every placed level-0 entry has children and level 1 exists, then 1. `level` null means default. Entries with null page are dropped; duplicate start pages collapse to the first. If the first chapter starts after page 1, prepend a `"Front matter"` chapter at page 1 (designer's call). No usable entries: use `manual` chapters if any, else one chapter `{key:1, title:"Notes"}` spanning all pages. `endPage` is the next start minus 1, last is `pageCount`.

- [ ] **Step 1: Write failing tests:** (a) flat book, 3 chapters at pages 10/40/80 of 120 → keys 10/40/80, ends 39/79/120, plus "Front matter" 1-9; (b) Parts wrapping chapters → default level is 1 and chapters are the children; (c) a "Preface" at level 0 without children keeps level 0; (d) null-page entry dropped; (e) **no entries** → one chapter "Notes" 1..120; (f) no entries with manual `[{title:"A",page:1},{title:"B",page:30}]` → two chapters; (g) `chapterForPage` returns the chapter containing page, and the last chapter for `pageCount`; (h) `resolveOutline` with a fake `OutlineSource` resolves a named destination and a direct ref, and keeps `page: null` for one that throws.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: toc chapters`.

### Task 3: Highlight geometry

**Files:** Create `src/core/highlight.ts`; Test `tests/core/highlight.test.ts`. Reference: plugin `src/highlight-store.ts` lines 61 (`newId`), 227-250 (`round`, `mergeRects`), and the fraction math inside `highlightFromSelection` (lines 92-150). Do not port the Obsidian or DOM parts.

**Produces:**
```ts
export interface RectLike { left: number; top: number; width: number; height: number }
export function newId(): string
export function mergeRects(rects: HlRect[]): HlRect[]
export function pageOfRects(rects: RectLike[], pages: { page: number; box: RectLike }[]): { page: number; box: RectLike; rects: RectLike[] } | null
export function rectsFromClientRects(rects: RectLike[], box: RectLike): HlRect[]
export function hitTest(highlights: Highlight[], page: number, p: { x: number; y: number }): Highlight | null
```
`pageOfRects` picks the page containing the first rect and keeps only rects on that page (single-page rule). `rectsFromClientRects` drops rects under 0.5px, converts to fractions rounded to 4 places, and merges same-line neighbours. `hitTest` takes fractional coordinates and returns the most recently created match.

- [ ] **Step 1: Write failing tests:** two touching same-line rects merge into one with `w` equal to the span; different-line rects do not; a selection spanning pages 2 and 3 keeps only page 2's rects; zero-width and sub-0.5px rects are dropped; empty input gives `null`/`[]`; fractions are 0-1 for a box at an offset position; `hitTest` returns the newer of two overlapping highlights and `null` outside all.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: highlight geometry`.

### Task 4: Notebook storage

**Files:** Create `src/core/notebook.ts`, `src/fs/tauriFs.ts`; Test `tests/core/notebook.test.ts` using an in-memory `NotebookFs`.

**Produces:**
```ts
export interface NotebookFs { readText(rel: string): Promise<string | null>; writeText(rel: string, text: string): Promise<void>; rename(from: string, to: string): Promise<void> }
export const emptyNotebook: () => NotebookData
export function loadNotebook(fs: NotebookFs): Promise<{ data: NotebookData; warnings: string[] }>
export function saveNotes(fs: NotebookFs, data: NotebookData): Promise<void>        // notes.json: {version:1, settings, chapters}
export function saveAnnotations(fs: NotebookFs, data: NotebookData): Promise<void>  // annotations.json: {version:1, highlights}
export function tauriFs(folder: string): NotebookFs
```
Saves write `<name>.tmp` then rename. A file that fails to parse is renamed to `<name>.corrupt-<timestamp>`, a warning is returned, and the notebook starts empty for that file. A file whose `version` is greater than 1 is left untouched, warned about, and saves for it are refused (`saveNotes` throws). Chapter docs are keyed by start page as strings and **keys not matching any current chapter are preserved unchanged** on load and save.

- [ ] **Step 1: Write failing tests:** missing files → empty notebook, no warnings; round trip keeps highlights and docs; corrupt `notes.json` → renamed aside, warning present, other file still loaded; version 2 file → warning and `saveNotes` rejects; a write failing mid-way leaves the previous file intact (fake fs throws on rename); notes under key `"40"` survive a load/save when `settings.tocLevel` changed.
- [ ] **Step 2:** FAIL. **Step 3:** Implement the pure part, then the thin `tauriFs` adapter (no test; covered in Task 9). **Step 4:** PASS. **Step 5:** Commit `feat: notebook storage`.

### Task 5: PDF pane, highlights and library

**Files:** Create `src/ui/PdfPane.tsx`, `HighlightOverlay.tsx`, `LibraryPane.tsx`, `Modal.tsx`.

**Consumes:** `pageLabel`, `pageOfRects`, `rectsFromClientRects`, `hitTest`, `newId`.
**Produces:** `PdfPane` props `{ pdf: PDFDocumentProxy; highlights: Highlight[]; labelOf(page): string; onSelect(sel: {page:number; text:string; rects: HlRect[]; anchor:{x:number;y:number}} | null): void; onPageClick(page:number, p:{x:number;y:number}): void; onHighlightClick(id:string): void; scrollToRef: React.Ref<{ toPage(n:number): void; toHighlight(id:string): void }> }`. `LibraryPane` props `{ highlights; labelOf; onJump(id); onDelete(id) }`, grouped by page, each row showing label, quote text, and a faint "in notes" mark when quoted.

- [ ] **Step 1:** Render pages lazily (canvas plus PDF.js text layer, only pages near the viewport) with the worker loaded via Vite's `?url`. Load the file as bytes through the fs plugin. A spinner shows while the PDF loads.
- [ ] **Step 2:** A selection inside the PDF pane only (ignore selections whose anchor is outside it) produces `onSelect` using `pageOfRects` and `rectsFromClientRects`; whitespace-only text yields `null`. A small popover offers "Highlight" and "Insert at cursor" (the latter wired in Task 8).
- [ ] **Step 3:** The overlay draws rects from fractions; clicking one fires `onHighlightClick`; any other click fires `onPageClick` with fractional coordinates.
- [ ] **Step 4:** Library lists highlights by page; clicking jumps the PDF; delete opens `Modal` (custom confirm, never `window.confirm`).
- [ ] **Step 5: Verify by hand** with the owner's textbook: select and highlight, reload the app, highlight still there, library click scrolls to it, delete confirms in-app.
- [ ] **Step 6: Commit** `feat: pdf pane, highlights, library`.

### Task 6: Open and save notebook, app shell

**Files:** Create `src/ui/App.tsx`, `Toolbar.tsx`; modify `src/main.tsx`.

**Consumes:** `loadNotebook`, `saveAnnotations`, `tauriFs`.

- [ ] **Step 1:** Toolbar: "New notebook" (pick a PDF, pick a parent folder, create `<pdf name>/` with `book.pdf` copied in) and "Open notebook" (pick a folder containing `book.pdf`). Both show a loading state and disable while running. Remember the last notebook path in `localStorage`.
- [ ] **Step 2:** Three-pane layout: Library, PDF, Notes (placeholder until Task 8). Warnings from `loadNotebook` show in a dismissible banner.
- [ ] **Step 3:** Highlight add/delete saves `annotations.json` through a single debounced saver.
- [ ] **Step 4: Verify by hand:** create a notebook from a real PDF, quit, reopen, state intact. **Step 5: Commit** `feat: notebook open and save`.

### Task 7: TOC viewer, chapters and page offset

**Files:** Create `src/ui/TocPanel.tsx`; modify `App.tsx`.

**Consumes:** `resolveOutline`, `tocLevels`, `buildChapters`, `chapterForPage`, `pageLabel`, `offsetFrom`.

- [ ] **Step 1:** TOC panel shows the outline with printed page labels; clicking an entry scrolls the PDF. A level picker (from `tocLevels`, default shown) re-derives chapters and saves `settings.tocLevel` to `notes.json`. The current chapter is highlighted as the PDF scrolls.
- [ ] **Step 2:** Page offset control: "This page is printed page [N]" sets `settings.pageOffset` via `offsetFrom`; "Use PDF page labels" clears it. Labels come from `pdf.getPageLabels()`.
- [ ] **Step 3:** If there is no usable outline, show an "Add chapter" form (title, start page) saving to `settings.manualChapters`.
- [ ] **Step 4: Verify by hand** on a PDF with a roman-numeral preface and on one with no outline. **Step 5: Commit** `feat: toc viewer, chapters, page offset`.

### Task 8: Notes editor, lists and highlight quotes

**Files:** Create `src/core/listMarkers.ts`, `src/core/quotes.ts`, `src/editor/orderedListStyle.ts`, `highlightQuote.ts`, `highlightMention.ts`, `src/ui/NotesPane.tsx`; Test `tests/core/listMarkers.test.ts`, `tests/core/quotes.test.ts`, `tests/editor/lists.test.ts` (jsdom, headless TipTap `Editor`).

**Produces:**
```ts
// listMarkers.ts
export type ListStyle = "decimal" | "upper-alpha" | "lower-alpha" | "upper-roman" | "lower-roman"
export function parseOrderedMarker(text: string): { style: ListStyle; start: number } | null
export function defaultStyleForDepth(depth: number): ListStyle   // 0 decimal, 1 lower-alpha, 2 lower-roman, then repeats
// quotes.ts   (operate on TipTap JSON; quote node name "highlightQuote", attrs {highlightId: string | null, text: string, page: number})
export function findQuotes(doc: JSONContent, id: string): number[]               // document-order indices
export function quotesOnPage(doc: JSONContent, page: number): { id: string; index: number }[]
export function unlinkHighlight(doc: JSONContent, id: string): JSONContent       // sets highlightId null, keeps text
```

**Part A: list rules (pure).**
- [ ] **Step 1: Write failing tests:** `parseOrderedMarker("1.")` → decimal start 1; `"12."` → start 12; `"A."` upper-alpha 1; `"a."` lower-alpha 1; `"c."` lower-alpha 3; `"I."` upper-roman 1; `"i."` lower-roman 1; `"iv."` lower-roman 4; `"1)"`, `"1"`, `"."` and `""` → null; `defaultStyleForDepth(0..3)` → decimal, lower-alpha, lower-roman, decimal.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.

**Part B: list behavior in TipTap.** Rules are the spec's "Note editing" section.
- [ ] **Step 5: Write failing editor tests** (drive input through ProseMirror's `handleTextInput` / `editor.commands`; assert on `editor.getJSON()`): typing `1. ` at the start of an empty paragraph makes an ordered list; `- ` makes a bullet list; `A. ` and `i. ` set `listStyle` `upper-alpha` / `lower-roman`; typing `a. ` **inside an empty item of a decimal list** changes that list's style to lower-alpha without adding a new list; typing `1. ` in an empty bullet item converts that list to ordered; Tab nests an item and the new inner list gets `defaultStyleForDepth(1)` = lower-alpha; Shift+Tab outdents; Enter on an empty nested item outdents one level, and Enter on an empty top-level item leaves the list; Backspace at the start of an item removes the marker; deleting a middle item leaves the remaining items with sequential numbering (`start` unchanged).
- [ ] **Step 6:** FAIL. **Step 7:** Implement `orderedListStyle.ts`: extend TipTap's ordered list with attrs `listStyle` (default null, meaning "by depth") and `start`; render `list-style-type` from the attr or the depth ladder; add the input rules and keyboard shortcuts above. **Step 8:** PASS. **Step 9:** Commit `feat: onenote-style lists`.

**Part C: highlight quotes.**
- [ ] **Step 10: Write failing quote tests:** `findQuotes` returns two indices when the same id is inserted twice; `quotesOnPage(doc, 42)` lists only page-42 quotes in order; `unlinkHighlight` nulls `highlightId` on every matching quote, keeps `text` and `page`, and leaves other quotes alone; a doc with no quotes returns unchanged.
- [ ] **Step 11:** FAIL. **Step 12:** Implement `quotes.ts` and the `highlightQuote` node: renders the cached text as a quote with a `p.N` pill (pill hidden when `highlightId` is null); pill click calls an `onJump(id)` option. **Step 13:** PASS. **Step 14:** Commit `feat: highlight quote node`.

**Part D: three insert methods (manual verification).**
- [ ] **Step 15:** (A) Library rows are draggable (`dataTransfer` type `application/x-pdfnotes-highlight` carrying the id); dropping on the editor inserts a quote at the drop point. (B) "Insert at cursor" in the PDF popover creates the highlight if needed and inserts a quote at the editor's last cursor position, falling back to the end of the doc if the editor was never focused. (C) Typing `@` opens a `@tiptap/suggestion` list of highlights (filter by text; page label shown); Enter inserts the quote. Inserting a highlight already quoted in this chapter is allowed.
- [ ] **Step 16: Verify by hand** all three, then check lists feel like OneNote. **Step 17:** Commit `feat: insert highlights into notes`.

### Task 9: Chapter notes, jumps, travel, autosave

**Files:** Modify `NotesPane.tsx`, `App.tsx`, `Toolbar.tsx`; Test `tests/core/quotes.test.ts` (additions).

**Consumes:** `chapterForPage`, `findQuotes`, `quotesOnPage`, `unlinkHighlight`, `saveNotes`.
**Produces:** `export function nextQuoteIndex(count: number, last: number | null): number` in `quotes.ts` (cycles: null → 0, then +1 modulo count).

- [ ] **Step 1: Write failing tests:** `nextQuoteIndex(2, null) === 0`, `(2, 0) === 1`, `(2, 1) === 0`, `(0, null)` returns `-1`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** One TipTap editor swaps content per selected chapter. The notes pane follows the PDF's current chapter unless the user picked one explicitly. Autosave is debounced and **flushes immediately on chapter switch, notebook close and window close**; the pane shows "Saving…/Saved".
- [ ] **Step 6: Pill → highlight:** clicking a pill scrolls the PDF to the highlight and flashes it; if the highlight has been deleted the pill isn't shown.
- [ ] **Step 7: Highlight → notes:** clicking a highlight in the PDF opens the chapter for its page (`chapterForPage`), finds its quotes (`findQuotes`), scrolls to the next one (`nextQuoteIndex`, repeated clicks cycle) and flashes it. If it is not quoted anywhere, the highlight's library row flashes instead and a brief message says so.
- [ ] **Step 8: Travel:** a toolbar toggle. When on, `onPageClick` opens `chapterForPage` and scrolls to the first quote from `quotesOnPage` for that page, or the top of the chapter if none. When off, page clicks do nothing.
- [ ] **Step 9: Delete a highlight:** after the in-app confirm, run `unlinkHighlight` over every stored chapter doc and the live editor doc, then save both files.
- [ ] **Step 10: Verify by hand** every jump direction, travel on a page with and without linked notes, quitting mid-typing then reopening, and a corrupt `notes.json` (hand-edit one) producing a banner without data loss.
- [ ] **Step 11: Commit** `feat: chapter notes, jumps, travel, autosave`.

### Task 10: Wrap-up

- [ ] **Step 1:** Run `npm test` and `npm run typecheck`, and `npm run tauri build`; report the actual output.
- [ ] **Step 2:** Walk the owner through the spec's Success paragraph in the running app and list anything that felt off, especially lists.
- [ ] **Step 3:** Update `CLAUDE.md` if commands changed. Merge `feat/spike-phase-1` into `main` with `--no-ff` (`Merge feat/spike-phase-1: phase 1 spike`), remove the worktree, and report unpushed work (there is no remote). Ask before deleting the branch.
