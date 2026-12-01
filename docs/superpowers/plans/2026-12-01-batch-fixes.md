# Notes App Batch (text box, page numbers, subnotes, counts, semesters, tab rename) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Six changes from the owner's list on one branch (`feat/pdf-textbox`, off `dev`): rename in the tab bar, live notebook counts, printed page numbers in the page box, no subnotes, semester sections, and a text-box highlight on the PDF. "Stages" is a seventh item and is NOT in this plan until the owner defines it.

**Architecture:** Pure logic goes in `src/core/` with tests in `tests/core/`; UI changes stay in the existing components. No new storage formats except an optional `box: true` key on `Highlight`. Old notebooks must load unchanged.

**Tech Stack:** Tauri 2, React, TypeScript, PDF.js, TipTap, Vitest (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-01-pdf-textbox-design.md` (text box). The other five items are specified in the task headers below.

## Global Constraints

- Test: `npm test`. Typecheck: `npm run typecheck`. Both must pass before every merge.
- No custom Rust; file access through Tauri fs and dialog plugins from the web layer.
- `src/core/` has no DOM and no Tauri.
- No `window.alert/confirm/prompt`; use in-app modals (`src/ui/Modal.tsx`).
- Any async action shows visible loading feedback and blocks double submits (global CLAUDE.md).
- The Obsidian plugin at `~/dev/Coding/Personal/obsidian-pdf-canvas-notes` is read-only; never touch or import from it.
- Privacy (K-12 school): tests and fixtures use invented text only. No student, staff or parent names, emails or records anywhere, including logs.
- Commits: Conventional Commits, one logical change each, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Do not push `main`, tag, or deploy; "go live" is the owner's call.

## Review Focus

- Page box gets a printed number no page has (`999`, `0`, `-1`, `abc`, empty): stays on the current page, no error.
- Page box in a PDF with roman page labels (`iv`) and no offset: typing `iv` goes to that page.
- Existing notebook with sub-notes: after the change every note is top-level, in the same order, none lost.
- A notebooks-folder subfolder that is both a notebook and contains notebooks: it is listed once, as a notebook.
- Text box with empty text, or text of 5,000 characters: empty is discarded on blur; long text scrolls or wraps inside the box and never grows the page.
- Rename to a blank or unchanged name from the tab bar: no change, no error.

---

### Task 1: Rename from the tab bar

**Files:**
- Modify: `src/ui/workspace/TabStrip.tsx`, `src/ui/workspace/TabMenu.tsx`, `src/ui/workspace/Workspace.tsx`, `src/ui/App.tsx` (the `<Workspace …>` props near line 951)
- Test: `tests/ui/tabMenu.test.ts`, `tests/ui/workspace.test.ts`

**Interfaces:**
- Consumes: `InlineRename` (`src/ui/docks/InlineRename.tsx`), `commitName` (`nameRules.ts`), `renameNote` and `renameTextbook` already wired in App as `onRenameNote(id, title)` and `onRenameBook(id, title)`.
- Produces: `TabStripProps.onRenameTab: (tab: Tab, title: string) => void`; `TabMenuProps.onRename: () => void`; `WorkspaceProps.onRenameTab` passed through to every `TabStrip`.

- [ ] **Step 1: Write the failing tests.** In `tests/ui/tabMenu.test.ts`: the menu renders a `Rename` menuitem and clicking it calls `onRename` once and closes the menu. In `tests/ui/workspace.test.ts`: double-clicking a tab shows an input (aria-label `Tab name`) holding the tab's title; typing `Week 3` and pressing Enter calls `onRenameTab` with that tab and `Week 3`; Escape and a blank name call nothing.
- [ ] **Step 2: Run** `npx vitest run tests/ui/tabMenu.test.ts tests/ui/workspace.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `TabStrip` keeps `renaming: string | null` (tab id). A tab in rename mode renders `InlineRename` in place of the name span and does not start a drag (skip `onTabPointerDown` while renaming). Entry points: double-click on the tab and a new `Rename` item in `TabMenu`. In `App.tsx`, `onRenameTab` calls `onRenameNote(tab.pageId, title)` for note tabs and `onRenameBook(tab.bookId, title)` for book tabs. A book tab's copy suffix `(2)` is display only and is not part of the stored title.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: rename a tab from the tab bar`.

### Task 2: Notebook counts update as you work

**Files:**
- Modify: `src/core/recent.ts`, `src/ui/App.tsx` (flush at ~line 218 and `touchRecent` call at ~line 423)
- Test: `tests/core/recent.test.ts`

**Interfaces:**
- Produces: `updateCounts(store: KeyValueStore, folder: string, counts: { books: number; notes: number }): void` in `recent.ts`. It changes only `books` and `notes` on the existing entry, leaves `openedAt` and `customName` untouched, and does nothing when the folder is not in the list.

- [ ] **Step 1: Write failing tests** in `tests/core/recent.test.ts` (Map-backed store): (a) `updateCounts` changes counts and keeps `openedAt` and `customName`; (b) unknown folder leaves the stored list byte-identical; (c) the list order does not change.
- [ ] **Step 2: Run** `npx vitest run tests/core/recent.test.ts`. Expected: FAIL (`updateCounts` not exported).
- [ ] **Step 3: Implement `updateCounts`** in `recent.ts`. In `App.tsx`, call it and `setRecent(loadRecent(s))` from the save flush, so the counts follow the open notebook within the existing 600 ms save delay. Also call it right after a textbook or note is added or removed (via `update`) so the switcher is correct the next time it opens. Counts must come from `dataRef.current`, not stale state.
- [ ] **Step 4: Run** the test file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `fix: notebook counts update as notes and textbooks change`.

### Task 3: Page box uses the printed page number

**Files:**
- Modify: `src/core/pageNumbers.ts`, `src/ui/PageBox.tsx`, `src/ui/PdfColumn.tsx` (line ~95), `src/ui/BookTabView.tsx` (pass the label source)
- Test: `tests/core/pageNumbers.test.ts`, `tests/ui/pageBox.test.ts`

**Interfaces:**
- Produces: `pageFromLabel(text: string, total: number, src: PageLabelSource): number | null` in `pageNumbers.ts`. It returns the 1-based file page whose printed label equals `text` (case-insensitive, trimmed), or null.
  - Offset set: a whole number `n` means `filePageOf(n, offset)`; valid only when the result is 1 to `total`. A roman label (as `pageLabel` shows for pages before printed page 1) also matches.
  - No offset, PDF labels present: match against `src.labels`.
  - Neither: a whole number from 1 to `total` is the file page (today's behaviour).
- `PageBox` props become `{ label: string; total: number; lastLabel: string; resolve: (text: string) => number | null; currentPage: number; onGoto }`. It shows and edits `label` (printed), and the "of" text shows `lastLabel`.

- [ ] **Step 1: Write failing tests.** `pageNumbers.test.ts`: offset 12, `pageFromLabel("1", 300, {labels:null, offset:12})` is 13; `"0"`, `"-1"`, `"abc"`, `""` and `"289"` (file page 301) are null; labels `["i","ii","1","2"]` with no offset: `"ii"` is 2 and `"2"` is 4; no labels, no offset: `"7"` is 7. `pageBox.test.ts`: the input shows the printed label for the current page; typing `5` + Enter calls `onGoto` with `resolve("5")`; an unresolvable entry restores the box and calls nothing; the aria-label is `Page`.
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement** `pageFromLabel`, then update `PageBox` and its two call sites. Remove the now-unused `parsePageInput` only if nothing else imports it (check with grep), keeping its test otherwise. Remove the `p. N` chip beside the box in `PdfColumn.tsx` (the `.printed` span): the box now shows that number. The owner's example: file page 463 of 649 with printed page 448 must show `448` in the box and `/ <printed label of page 649>`; typing `448` goes to file page 463. Delete the `.printed` CSS if nothing else uses it.
- [ ] **Step 4: Run** both files, then `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: page box takes the printed page number`.

### Task 4: Remove subnotes

**Files:**
- Modify: `src/core/notebookOps.ts` (`addNote`, `moveNote`, `duplicateNote`, `deleteNote`, `groupIds`), `src/core/noteTree.ts`, `src/core/notebook.ts` (load path), `src/ui/NotebookTree.tsx`, `src/ui/docks/RowMenu.tsx` and its callers, `src/ui/docks/MoveNoteDialog.tsx` (delete), `src/ui/App.tsx`, `src/core/toc.ts` and `src/editor/*` if they read `parentId`
- Test: `tests/core/noteTree.test.ts`, `tests/core/notebookOps.test.ts`, `tests/core/notebook.test.ts`, `tests/ui/notebookTree.test.ts`, delete `tests/ui/moveNoteDialog.test.ts`

**Interfaces:**
- Produces: `flattenNotes(pages: Record<string, NotePage>): { pages: Record<string, NotePage>; fixed: number }` in `noteTree.ts`. It removes every `parentId`, keeps `order` unchanged, and counts removals in `fixed`.
- `normalizeNotes` applies `flattenNotes`, so every load flattens old data. `noteTree` can return a flat list or be replaced by `pagesInOrder`; the builder chooses, as long as no UI reads `children`.

**Decision recorded:** existing sub-notes become top-level notes in their current position. Nothing is deleted. The `NotePage` index signature keeps unknown keys, so no schema change.

- [ ] **Step 1: Write failing tests.** `noteTree.test.ts`: `flattenNotes` on pages with two sub-notes returns pages without `parentId`, `fixed` is 2, extra keys on each page survive. `notebook.test.ts`: a notebook file whose pages have `parentId` loads with none, same order, same titles and docs. `notebookOps.test.ts`: `addNote(data, "someId")` always adds a top-level note last; deleting a note deletes only that note; duplicating a note makes exactly one copy.
- [ ] **Step 2: Run** those three files. Expected: FAIL.
- [ ] **Step 3: Implement** `flattenNotes`, wire it into `normalizeNotes`, then simplify `addNote`, `deleteNote`, `duplicateNote` to single-page behaviour and delete `moveNote` and `MoveNoteDialog`. In `NotebookTree` and `RowMenu`, remove "Add sub-note", "Move to…" and the indentation and fold UI. In `App.tsx`, remove the matching handlers and the `parentId` argument to `addNote`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: PASS. `grep -rn "parentId" src` should find only `flattenNotes`, `migrate.ts` and the `NotePage` type comment.
- [ ] **Step 5: Commit** `feat: remove sub-notes; existing sub-notes become top-level notes`.

### Task 5: Semester sections in the notebooks folder

**Files:**
- Modify: `src/core/notebookFolder.ts`, `src/ui/NotebookSwitcher.tsx`, `src/ui/docks/docks.css`, `src/ui/App.tsx` (scan at ~line 433, `createNotebook` at ~line 489, new-notebook dialog)
- Test: `tests/core/notebookFolder.test.ts`, `tests/ui/notebookSwitcher.test.ts`

**Interfaces:**
- Produces: `ScannedNotebook = { folder: string; name: string; section: string | null }`. `scanNotebooks(fs, parent)` returns notebooks one level down (`section: null`) and two levels down (`section` is the first folder's name). A folder that looks like a notebook is not scanned for children. A folder with no notebook inside is not a section. Dot-folders are skipped. Never throws.
- `listNotebooks` keeps its ordering and carries `section` onto each entry; `RecentNotebook` gains optional `section?: string | null` (not persisted).
- `createSection(fs, parent, name): Promise<string>` creates the folder and returns its path. Names are trimmed; empty names, names with `/` or `..`, and names that already exist are rejected with a message shown in the dialog.
- `NotebookSwitcher` groups rows under a heading per section (sorted by name; "No section" group last), and the New-notebook dialog has a Section dropdown with "No section" and "New section…".

- [ ] **Step 1: Write failing tests** with an in-memory `ScanFs`: root has `Fall 2026/Bio` and `Fall 2026/Math` (both with `notes.json`), `Spring 2027/Art`, `Loose` (notebook), `Empty` (no notebook inside), `.hidden/X`. Expect Bio and Math in section `Fall 2026`, Art in `Spring 2027`, Loose with `null`, no `Empty`, no X. A folder that has `notes.json` and also a notebook inside is one notebook. Switcher test: headings render in order, a row stays under its heading, and clicking a row still calls `onPick(folder)`.
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement** the scan change (still bounded to two levels), grouping in the switcher with the existing `dk-nb-*` classes plus one heading class, and the section choice in the new-notebook flow. New-notebook and section creation show the existing "Creating notebook…" busy state and disable their buttons while running.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck`, then `npx vitest run tests/ui/cssClassCollisions.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: semester sections in the notebooks folder`.

### Task 6: Text box on the PDF

**Files:**
- Create: `src/core/textBox.ts`, `src/ui/PdfTextBox.tsx`
- Modify: `src/core/types.ts` (`Highlight` gets `box?: true`), `src/core/pdfTool.ts` (`PdfTool` gains `"textbox"`), `src/ui/PdfPane.tsx` (placement and rendering), `src/ui/PdfColumn.tsx` (toolbar button), `src/ui/App.tsx` (create, edit and delete handlers), the Marks tab and quote code if they assume `rects` come from text
- Test: `tests/core/textBox.test.ts`, `tests/core/pdfTool.test.ts`, `tests/ui/pdfTextBox.test.ts`

**Interfaces:**
- Produces in `textBox.ts`:
  - `newTextBox(input: { bookId: string; page: number; rect: HlRect; color: HlColor; now?: number }): Highlight` returns `{ id: newId(), bookId, page, text: "", rects: [rect], created, color, box: true }`.
  - `clampRect(rect: HlRect): HlRect` keeps x, y, w, h inside 0 to 1 with a minimum width and height of 0.04.
  - `setBoxText(data: NotebookData, id: string, text: string): NotebookData`; `moveBox(data, id, rect)`.
  - `dropEmptyBoxes(highlights: Highlight[], keepId: string | null): Highlight[]` removes boxes whose trimmed text is empty, except the one being edited.
- `selectionAction("textbox")` returns `"none"` so selecting text does not highlight while the tool is active (update the type of `selectionAction`).
- Rendering: a box shows its `text` on the page inside its rect, in the box's colour. Clicking it enters edit mode (a textarea sized to the rect); blur commits; the existing highlight click behaviour (jump to the quote) still works for ordinary highlights and is not triggered by box edits.

- [ ] **Step 1: Write failing tests.** `textBox.test.ts`: `newTextBox` shape above; `clampRect({x:0.95,y:0.95,w:0.3,h:0.3})` stays inside the page and respects the minimum; `setBoxText` changes only that highlight; `dropEmptyBoxes` removes `""` and `"   "` boxes but keeps the edited one and every non-box highlight. `pdfTool.test.ts`: `chooseTool` to `"textbox"` drops the selection; `selectionAction("textbox")` is `"none"`. `pdfTextBox.test.ts`: renders its text; clicking switches to a textarea with the text; blur with new text calls `onChange`; blur with blank text calls `onDiscard`; a 5,000-character text renders without changing the rect size.
- [ ] **Step 2: Run** the three files. Expected: FAIL.
- [ ] **Step 3: Implement** `textBox.ts` (pure) first and run its tests, then the tool state, then `PdfTextBox`, then placement in `PdfPane`: with the tool active, a click or drag on a page creates a box (default size 0.25 wide by 0.08 tall when it was a click) in the current colour and puts it straight into edit mode. Drag and resize handles move and resize via `moveBox`. Delete uses the existing highlight delete path with the in-app confirm modal; `Escape` cancels an unsaved empty box. Add a toolbar button (lucide `TextCursorInput` or `Type`) with `aria-pressed` and a tooltip next to Select and Highlight.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: text box highlight on the PDF`.

### Task 7: Verify in the real app and hand over

- [ ] **Step 1:** `npm test` and `npm run typecheck`; report the output.
- [ ] **Step 2:** `npm run tauri dev` from this worktree. Check by hand: rename a note tab and a book tab; add a note and watch the switcher counts; type a printed page number; open a notebook that had sub-notes (use a copy, not real data); make a semester section and a notebook in it; place, edit, move and delete a text box. Say what was checked in the running app and what was only built.
- [ ] **Step 3:** Per CLAUDE.md, merge `feat/pdf-textbox` into `dev` with `--no-ff` (`Merge feat/pdf-textbox: batch of fixes and text box`), remove the worktree, and ask the owner to confirm deleting the branch locally and on GitHub. Do not touch `main`.
