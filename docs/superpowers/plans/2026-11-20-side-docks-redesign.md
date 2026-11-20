# Side Docks Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework the notebook tree and the highlight library so no text runs out of a dock, every edit has an obvious home, and sections and notes become one kind of note that can hold sub-notes.

**Architecture:** Pure data work first (notes tree model with a lossless v2 to v3 migration, then edit operations), then shared dock primitives (menu, inline rename), then the two docks rebuilt on them, then App wiring. New dock CSS lives in one file with a `dk-` class prefix so it cannot collide with the global stylesheet.

**Tech Stack:** TypeScript, React 19, Vite, Tauri 2 (`@tauri-apps/plugin-opener` for Show in Finder), TipTap JSON docs, Vitest (jsdom for components; pattern in `tests/ui/notebookManager.test.ts`).

**Spec:** `docs/superpowers/specs/2026-11-20-side-docks-redesign-design.md`. Working mockup (look and feel authority): `docs/prototypes/side-docks-window.html`. Where they differ, the spec wins on behaviour and data.

**Branching:** per the owner's rules, work in a new worktree off `dev` (never commit on `dev`), one branch per task group, `--no-ff` merge with `Merge <branch>: <what>`. The repo has no GitHub remote, so nothing is pushed.

## Global Constraints

- Tauri on macOS, Vite, React 19. No new runtime dependencies (lucide-react is already installed and fine to use).
- No name or quote in a dock is cut off with an ellipsis. No `text-overflow` anywhere in `docks.css`. Names and quotes use `overflow-wrap: anywhere`. The only line clamps allowed: a highlight **card** quote at 4 lines (with More / Less) and a **compact** row quote at 2 lines (the selected row shows it in full).
- Docks must work with no horizontal scroll at 200 px wide. Dock widths: tree default 250, max 420; highlights default 310, max 460; both min 200 (my call: `MIN_OPEN` is shared, so the highlights minimum is 200, stricter than the spec's 240).
- Never `window.alert`, `confirm` or `prompt`. Confirmations use the existing `src/ui/Modal.tsx`. Escape cancels; focus starts on Cancel.
- Async actions go through `guard()` in `App.tsx` (disables triggers, shows the busy overlay, blocks double submit).
- Motion: menus and dialogs 140-180 ms, easing `cubic-bezier(0.23, 1, 0.32, 1)`; press feedback `transform: scale(0.97)`; no animation on keyboard actions; everything off under `prefers-reduced-motion`.
- `notes.json` becomes `{version: 3, books, order, pages, removedFiles}`. `annotations.json` stays version 2. Backup before migrating: `notes.v2.json.bak`, then `.bak.1`, `.bak.2`, never overwriting. One level of sub-notes. Migrated parent notes and renamed notes get `autoTitle: false`.
- New dock CSS goes only in `src/ui/docks/docks.css`; every class there starts with `dk-`.
- Highlight colours are the repo's `HlColor` (`"yellow" | "teal" | "pink"`). Notebook rename is display-only (`customName`); the folder on disk is never renamed.
- Conventional Commits, one logical change per commit, each ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never commit `HANDOFF.md`.
- Run from the worktree root: tests `npm test`, types `npm run typecheck`, build `npm run build`. Every task ends with all three green except where noted.

## Review Focus

1. A messy real `notes.json` migrates without losing a page: a section with no pages, a page listed in two sections, pages no section lists. Pinned in Task 1.
2. A name that is blank, only spaces, 300 characters, or one unbroken 200-character string: rename keeps the old name on blank, and the dock shows the whole string. Pinned in Tasks 3 and 5.
3. Deleting a parent note whose sub-note is open in a pane: every tab showing a removed note closes. Pinned in Task 2.
4. A removed textbook does not come back on the next open, and its quote blocks keep their text. Pinned in Task 2.
5. Add to note is disabled when no note is open, and every dock button is disabled while the app is busy (no double submit). Pinned in Tasks 5 and 7.

---

### Task 1: Notes tree model, v3 file format and migration

**Files:**
- Modify: `src/core/types.ts`, `src/core/notebook.ts`, `src/core/notebookOps.ts`
- Create: `src/core/noteTree.ts`, `src/core/migrate.ts`
- Modify (minimal, to keep the app compiling and running): `src/ui/App.tsx`, `src/ui/NotebookTree.tsx`
- Test: `tests/core/notebook.test.ts`, `tests/core/notebookOps.test.ts`, new `tests/core/noteTree.test.ts`, new `tests/core/migrate.test.ts`; fix `tests/workspace/restore.test.ts` (`sections: []` becomes `order: [], removedFiles: []`) and `tests/workspace/tabTitle.test.ts` (`addPage` becomes `addNote`)

**Interfaces:**
- Produces (`types.ts`): `NotePage` gains `parentId?: string`. `NoteSection` is deleted. `NotebookData` is `{ books: Textbook[]; order: string[]; pages: Record<string, NotePage>; highlights: Highlight[]; removedFiles: string[] }`. `order` lists every page id once, in display order. Top-level notes are pages with no `parentId`; a child's position among its siblings is its position in `order`.
- Produces (`noteTree.ts`): `interface NoteNode { page: NotePage; children: NotePage[] }`; `noteTree(data: NotebookData): NoteNode[]`; `normalizeNotes(pages: Record<string, NotePage>, order: unknown): { pages: Record<string, NotePage>; order: string[]; fixed: number }` (appends missing ids to the end as top-level, drops ids not in `pages`, drops duplicates, clears a `parentId` that is missing or points at a page that itself has a parent; `fixed` counts repairs).
- Produces (`migrate.ts`): `migrateSectionsToNotes(sections: unknown[], pages: Record<string, NotePage>, now: number, newId: () => string): { pages: Record<string, NotePage>; order: string[]; dropped: number }`.
- Produces (`notebook.ts`): `loadNotebook(fs): Promise<{ data: NotebookData; warnings: string[]; migrated: boolean }>`; `emptyNotebook()` returns `order: []` and `removedFiles: []`.
- Produces (`notebookOps.ts`): `addNote(data, parentId: string | null, title = "Untitled", now = Date.now()): { data: NotebookData; page: NotePage }` replaces `addSection` and `addPage`; `pagesInOrder(data)` becomes depth-first (parent, its children, next parent) built on `noteTree`.

- [ ] **Step 1: Write the failing tests**

`tests/core/migrate.test.ts`, with pages `p1..p3` titled `P1..P3`:
  - "turns each section into a parent note with its pages as sub-notes, in order": sections `[{id:"s1",title:"Lectures",pageIds:["p1","p2"]},{id:"s2",title:"Labs",pageIds:["p3"]}]`; `noteTree` titles are `[["Lectures",["P1","P2"]],["Labs",["P3"]]]`; each parent has `autoTitle === false` and a doc of one empty paragraph.
  - "keeps an empty section as a childless note".
  - "appends pages no section lists as top-level notes after every section".
  - "a page listed in two sections stays under the first" and `dropped` counts ids not found in `pages`.
  - "extra keys on a section land on its parent note" (`{color:"x"}` becomes `parent.color === "x"`), and `pageIds` is not copied.
  - "the parent reuses the section id unless a page already has that id, then it takes a fresh id".

`tests/core/noteTree.test.ts`: `noteTree` groups children under their parent in `order`; `normalizeNotes` appends a page missing from `order`, drops an id not in `pages`, drops a duplicate, clears a `parentId` that points at a missing page, clears a `parentId` that points at a child (`fixed` counts each).

`tests/core/notebook.test.ts` (update existing and add):
  - "loads a version 2 file, migrates it, returns `migrated: true`, and writes the original text to `notes.v2.json.bak`".
  - "a second migration with `notes.v2.json.bak` already present writes `notes.v2.json.bak.1` and leaves the first untouched".
  - "saveNotes writes `version: 3` with keys `books, order, pages, removedFiles, version`" (replaces the old sorted-keys assertion).
  - "a version 4 notes.json is still refused (`warnings` mentions a newer version, saving throws)"; "version 1 is still set aside"; "annotations.json is still written as version 2".
  - "`removedFiles` loads as `[]` when absent or not a string array".

`tests/core/notebookOps.test.ts`: `addNote(data, null, "A")` appends a top-level note with `autoTitle: true` and an empty doc; `addNote(data, parentId, "B")` inserts it right after the parent's last child; a `parentId` that is itself a child, or unknown, makes a top-level note; `pagesInOrder` is depth-first.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/core`
Expected: FAIL (missing modules and exports).

- [ ] **Step 3: Implement the model**

Implement the interfaces above in `types.ts`, `noteTree.ts`, `migrate.ts`, `notebookOps.ts`. In `notebook.ts` use separate constants `NOTES_VERSION = 3` and `ANNOTATIONS_VERSION = 2`, and give `readJson` and `atomicSave` a version argument. For notes, version 2 is a third outcome (`"migrate"`) that runs `migrateSectionsToNotes`, then `normalizeNotes`; version 1 keeps today's set-aside path. Write the backup with `fs.writeText` of the original text before returning; choose the first free name among `notes.v2.json.bak`, `.bak.1`, `.bak.2`. Add a warning string "Your notes were updated to the new format. The old file was kept as <name>." and a repair warning when `fixed > 0` or `dropped > 0`.

- [ ] **Step 4: Adapt the app minimally**

In `NotebookTree.tsx` render `noteTree(data)` with the existing `.row` and `.row.sub` markup (parent row, then its children), and delete the props `selectedSectionId`, `onSelectSection`, `onNewSection`. In `App.tsx` delete `selectedSectionId`, `setSelectedSectionId`, `createSection`, and the `nameDialog` `"section"` variant and its Modal; change `newNote` to `newNote(paneId?: string, parentId: string | null = null)` calling `addNote`; in `openFolder`, when `loaded.migrated` set `dirty.current.notes = true` and call `scheduleSave()` (same as the `found.length` path) and merge `loaded.warnings` into the banner as today.

- [ ] **Step 5: Run everything**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: one note type with sub-notes, notes.json v3 and lossless migration"
```

### Task 2: Edit operations (notes, textbooks, highlight colour)

**Files:**
- Modify: `src/core/notebookOps.ts`
- Test: `tests/core/notebookOps.test.ts`, new `tests/workspace/dropAfterDelete.test.ts`

**Interfaces:**
- Consumes: `NotebookData`, `noteTree`, `deleteHighlight`, `unlinkHighlight`, `dropMissing(ws, known)` (`src/workspace/model.ts`).
- Produces (all pure, all return new objects):
  - `renameNote(data, id: string, title: string): NotebookData` (trims; blank returns `data` unchanged; sets `autoTitle: false`)
  - `duplicateNote(data, id: string, now = Date.now()): { data: NotebookData; ids: string[] }` (copies the note and its sub-notes with fresh ids and deep-copied docs; the copy of the top note is titled `"<title> copy"`; sub-note titles unchanged; placed right after the original and its children; duplicating a sub-note puts the copy right after it under the same parent; `ids[0]` is the copy of `id`)
  - `moveNote(data, id: string, newParentId: string | null): NotebookData` (into a top-level note: after its last child; to top level: end of the list; unchanged when the target is the note itself, one of its sub-notes, a note that is itself a child, or when the note has sub-notes and `newParentId` is not null)
  - `deleteNote(data, id: string): { data: NotebookData; removed: string[] }` (removes the note and its sub-notes from `pages` and `order`; highlights untouched)
  - `renameTextbook(data, id: string, title: string): NotebookData` (blank is ignored; the file name is untouched)
  - `removeTextbook(data, id: string): NotebookData` (drops the book and each of its highlights through `deleteHighlight` so quote blocks keep their text and lose the link; appends the book's `file` to `removedFiles` once)
  - `setHighlightColor(data, id: string, color: HlColor): NotebookData`; `nextHlColor(c: HlColor): HlColor` (yellow, teal, pink, yellow)
  - `registerUnlistedTextbooks` skips names in `removedFiles`; `addTextbook` removes its final `file` name from `removedFiles`.

- [ ] **Step 1: Write the failing tests**

In `tests/core/notebookOps.test.ts`: `renameNote` trims, sets `autoTitle` false, ignores `"   "`; `duplicateNote` of a parent with two children gives order `[A, A1, A2, "A copy", copyOfA1, copyOfA2]` with new ids, mutating a copy's doc does not change the original, a copied quote node keeps its `highlightId`; duplicating a sub-note lands right after it under the same `parentId`; `moveNote` cases from the interface (including the refusal cases returning the same object); `deleteNote` of a parent removes its children and returns their ids in `removed`, deleting a sub-note leaves its parent, `highlights` is identical afterwards; `removeTextbook` deletes the book's highlights, a note quoting one keeps the quote text without `highlightId`, `removedFiles` is `["a.pdf"]` after removing twice-listed duplicates once; `registerUnlistedTextbooks` with files `["a.pdf","b.pdf"]` and `removedFiles: ["a.pdf"]` adds only `b.pdf`; `addTextbook` with `file: "a.pdf"` clears `"a.pdf"` from `removedFiles`; `setHighlightColor` changes only that highlight; `nextHlColor` cycles.

`tests/workspace/dropAfterDelete.test.ts`: build a workspace with tabs for a parent note and its sub-note (use `openItem` from `src/workspace/model.ts`), call `deleteNote` on the parent, then `dropMissing(ws, { bookIds, pageIds: new Set(Object.keys(result.data.pages)) })`, and assert no tab references a removed id.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/core/notebookOps.test.ts tests/workspace/dropAfterDelete.test.ts`
Expected: FAIL (functions not defined).

- [ ] **Step 3: Implement the functions above in `src/core/notebookOps.ts`**

Reuse `noteTree` for grouping and `unlinkHighlight` through `deleteHighlight`; use `structuredClone` for docs and a fresh `newId()` per copy.

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: note, textbook and highlight edit operations"
```

### Task 3: Dock primitives (name rules, menu placement, row menu, inline rename, CSS base)

**Files:**
- Create: `src/ui/docks/nameRules.ts`, `src/ui/docks/placeMenu.ts`, `src/ui/docks/RowMenu.tsx`, `src/ui/docks/InlineRename.tsx`, `src/ui/docks/docks.css`
- Modify: `src/main.tsx` (add `import "./ui/docks/docks.css";`)
- Test: new `tests/ui/nameRules.test.ts`, `tests/ui/placeMenu.test.ts`, `tests/ui/rowMenu.test.ts`, `tests/ui/inlineRename.test.ts`, `tests/ui/docksCss.test.ts`

**Interfaces:**
- Produces: `commitName(previous: string, draft: string): string | null` (trimmed draft, or `null` when blank or equal to `previous`).
- Produces: `interface Rect { left: number; right: number; top: number; bottom: number }`; `placeMenu(anchor: Rect, size: { width: number; height: number }, viewport: { width: number; height: number }, gap = 4): { left: number; top: number }` (below the anchor with the menu's right edge on the anchor's right edge; flips above when it does not fit below; clamped to at least 4 px from every viewport edge).
- Produces: `type MenuEntry = "separator" | { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean }`; `RowMenu(props: { anchor: Rect; items: MenuEntry[]; label: string; onClose: () => void })` renders `role="menu"` in a fixed-position layer so dock `overflow` never clips it; focuses the first enabled item; ArrowUp/ArrowDown/Home/End move; Enter or Space selects then closes; Escape and an outside `pointerdown` close.
- Produces: `InlineRename(props: { value: string; label: string; onCommit: (next: string) => void; onCancel: () => void })`: input focused with its text selected; Enter commits through `commitName` (null calls `onCancel`); Escape calls `onCancel`; blur commits; commits at most once.
- Produces CSS classes (all `dk-` prefixed): `dk-menu`, `dk-menu-item`, `dk-menu-item--danger`, `dk-rename`, `dk-ib` (26 px icon button), plus the dock tokens the next tasks need.

- [ ] **Step 1: Write the failing tests**

  - `commitName("Water","  Heat ")` is `"Heat"`; `commitName("Water","   ")` is `null`; `commitName("Water","Water ")` is `null`; a 300-character draft is returned whole.
  - `placeMenu` below-right aligned in a roomy viewport; flips above when `anchor.bottom + height` exceeds the viewport; clamps to 4 px when the anchor is at the left edge.
  - `RowMenu` (jsdom, React `act`): arrow keys move focus, Enter calls `onSelect` then `onClose`, a disabled item is skipped and not selectable, Escape calls `onClose`, `pointerdown` outside calls `onClose`.
  - `InlineRename`: Enter commits `"Next"`; Enter on blank calls `onCancel` and never `onCommit`; Escape calls `onCancel`; Enter followed by blur calls `onCommit` once.
  - `docksCss.test.ts` (read the file with `readFileSync("src/ui/docks/docks.css")`, strip comments): it contains no `text-overflow`; `line-clamp` appears only in rules for `.dk-hl-q--clamp` and `.dk-cmp-q`; every class that starts a selector begins with `dk-`; none equals a class defined in `src/styles.css`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement**

Write the four modules and `docks.css` (menu and rename styling from the mockup's `.menu`, `.rename`, `.ib`; no `text-overflow`; `@media (prefers-reduced-motion: reduce)` disables the menu animation).

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: dock primitives for menus and inline rename"
```

### Task 4: Notebook switcher panel (retires "Manage notebooks")

**Files:**
- Modify: `src/ui/NotebookSwitcher.tsx` (rewrite), `src/ui/NotebookTree.tsx` (pass the new props through), `src/ui/App.tsx`, `src/ui/docks/docks.css`
- Delete: `src/ui/NotebookManager.tsx`, `tests/ui/notebookManager.test.ts`
- Test: new `tests/ui/notebookSwitcher.test.ts`

**Interfaces:**
- Consumes: `RowMenu`, `InlineRename`, `RecentNotebook`, `displayName`.
- Produces: `NotebookSwitcher(props: { name: string | null; recent: RecentNotebook[]; currentFolder: string | null; disabled: boolean; onPick(folder: string): void; onNew(): void; onOpenFolder(): void; onRename(folder: string, name: string): void; onRemove(folder: string): void; onReveal(folder: string): void })`. Renders the switch button (name wraps fully) plus a separate "Edit this notebook" button whose menu has Rename notebook (opens the panel with the current row in rename), Show in Finder, All notebooks. The panel lists every notebook (name, counts, check on the current one); each row has its own menu: Rename, Show in Finder, Remove from list (disabled for the current notebook). Footer: New notebook, Open a notebook folder.
- Changes in `App.tsx`: replace the highlight-only `confirmDelete: string | null` with `pendingDelete: { kind: "highlight" | "note" | "book" | "notebook"; id: string } | null`, keep the highlight flow identical, and add the notebook case: Modal title "Remove this notebook from the list?", body `"<name>" stays on your disk. Only the shortcut here is removed.`, confirm label "Remove from list", then `forgetNotebook` and `setRecent`. Remove `managing` state and the `NotebookManager` render. `onRename` reuses the existing `renameNotebook` handler. `onReveal` calls `revealItemInDir(folder)` from `@tauri-apps/plugin-opener` (`opener:default` already allows it).

- [ ] **Step 1: Write the failing tests** (`tests/ui/notebookSwitcher.test.ts`, jsdom)

Opening the panel lists each notebook's full name and counts; clicking a non-current row calls `onPick(folder)` and clicking the current row does not; row menu Rename then typing and Enter calls `onRename(folder, "New name")`; Remove from list is disabled on the current row and calls `onRemove(folder)` on another; Show in Finder calls `onReveal(folder)`; Escape closes the panel; a 200-character name appears whole in the DOM text; `disabled` prevents opening.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/ui/notebookSwitcher.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the switcher, the App changes above, and delete the old manager and its test.

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A src tests
git commit -m "feat: notebook switcher panel with per-notebook rename and remove"
```

### Task 5: Notebook tree component

**Files:**
- Modify: `src/ui/NotebookTree.tsx` (rewrite), `src/ui/docks/docks.css`, `src/layout/constants.ts`
- Test: new `tests/ui/notebookTree.test.ts`; update `tests/layout/layoutState.test.ts` and `tests/ui/sides.test.ts` for the new constants

**Interfaces:**
- Consumes: `noteTree`, `NotebookSwitcher` (Task 4), `RowMenu`, `InlineRename`, `commitName`.
- Produces: `NotebookTree(props)` with: `pin: ReactNode; data: NotebookData; notebookName: string | null; recent; currentFolder: string | null; openBookIds: ReadonlySet<string>; openPageIds: ReadonlySet<string>; busy: boolean; renameRequest: { id: string; nonce: number } | null;` the switcher callbacks from Task 4 (`onPickNotebook`, `onNewNotebook`, `onOpenFolder`, `onRenameNotebook`, `onRemoveNotebook`, `onRevealNotebook`); and `onOpenBook(id)`, `onOpenPage(id)`, `onNewNote(parentId: string | null)`, `onAddTextbook()`, `onRenameNote(id, title)`, `onRenameBook(id, title)`, `onDuplicateNote(id)`, `onMoveNote(id)`, `onDeleteNote(id)`, `onRevealBook(id)`, `onRemoveBook(id)`, `onDragStart?: (e: PointerEvent<HTMLElement>, item: Item, label: string) => void`.
- Behaviour (spec "Notebook dock"): header pin, "Notebook", **Edit** toggle (`aria-pressed`; root gains class `dk-edit` which shows every row's actions). Textbooks group (header `+` calls `onAddTextbook`). Notes group (header `+` calls `onNewNote(null)`). Top-level note rows: chevron (only when it has sub-notes; toggles, never opens), note icon, full title, `+` (adds a sub-note: `onNewNote(id)`), `⋯`. Sub-note rows are one level in under a guide line, with `⋯` only. Menus: note: Rename, Add a sub-note (top-level only), Duplicate, Move to…, separator, Delete note…; textbook: Rename, Show in Finder, separator, Remove from notebook…. Inline rename by double-click, F2, menu, or `renameRequest`. Search filters and auto-expands a parent whose sub-note matches; "No match." when empty. Footer: New note (primary, `onNewNote(null)`), Add textbook. Every button is disabled while `busy`. Open notes and textbooks render as selected. Pointer-down on a row (not on a button) still calls `onDragStart`.
- Constants: `MIN_OPEN = 200`, `TREE_DEFAULT = 250`, `TREE_MAX = 420`, `HL_DEFAULT = 310` (`HL_MAX` stays 460).

- [ ] **Step 1: Write the failing tests** (jsdom; fixture with a parent having two sub-notes, a childless note, two textbooks)

Full titles are in the DOM text, including a 300-character unbroken title; chevron click toggles `aria-expanded` and does not call `onOpenPage`, title click calls `onOpenPage(id)`; Edit toggle flips `aria-pressed` and the `dk-edit` class; the `⋯` button's accessible name contains the row title; menu entries per kind exactly as listed (a sub-note has no "Add a sub-note"); `+` on a parent calls `onNewNote(parentId)`, header `+` and footer New note call `onNewNote(null)`; double-click rename then Enter calls `onRenameNote(id, "x")`, Escape and blank call nothing; a `renameRequest` with a new `nonce` puts that row into rename; searching a sub-note's title expands its parent and hides non-matches; with `busy` every button is disabled; pointer-down on a row calls `onDragStart` with `{ kind: "note", pageId }`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/notebookTree.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the component and tree CSS from the mockup (wrapping rows, white selected card with a 3 px accent bar, actions hidden until hover, focus, selection or `dk-edit`), and change the constants; update the layout and sides tests that pin old widths.

- [ ] **Step 4: Wire `App.tsx` just enough to compile** (new props passed with the handlers from Task 6 stubbed as no-ops that Task 6 replaces); run `npm test && npm run typecheck && npm run build`.
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A src tests
git commit -m "feat: reworked notebook tree with wrapping rows and visible edit points"
```

### Task 6: App wiring for note and textbook editing

**Files:**
- Create: `src/ui/docks/MoveNoteDialog.tsx`
- Modify: `src/ui/App.tsx`, `src/ui/docks/docks.css`
- Test: new `tests/ui/moveNoteDialog.test.ts`

**Interfaces:**
- Consumes: Task 2 operations, Task 5 props, `Modal`, `guard`, `update`, `pendingDelete` (Task 4).
- Produces: `MoveNoteDialog(props: { noteTitle: string; hasChildren: boolean; currentParentId: string | null; targets: { id: string; title: string }[]; onMove(parentId: string | null): void; onCancel(): void })`: radio list "Top level" plus `targets` (top-level notes other than the note); when `hasChildren` only "Top level" is offered with the line "A note with sub-notes can't go inside another note."; Move is disabled when the choice equals the current parent; Escape cancels.
- `App.tsx` handlers: rename note, rename textbook, duplicate (`update(d => duplicateNote(...))`), move (opens the dialog; applies `moveNote`), delete note (pendingDelete Modal "Delete this note?", body names the sub-note count and says they go too; confirm through `guard("Deleting…")`, flush, `update(deleteNote)`; the existing stale-tab effect closes tabs), remove textbook (Modal "Remove this textbook?", body "Its highlights go with it. The PDF file on your disk is not touched."; confirm through `guard`, release and drop its runtime from `runtimesRef`, `update(removeTextbook)`), Show in Finder for a textbook via `revealItemInDir(`${session.folder}/textbooks/${book.file}`)`. `newNote` sets `renameRequest` to `{ id: page.id, nonce: Date.now() }` so a new note starts in rename. The welcome and empty-state "New note" buttons call `newNote()`.

- [ ] **Step 1: Write the failing tests** (`tests/ui/moveNoteDialog.test.ts`): targets listed with "Top level" first; selecting one and pressing Move calls `onMove(id)`; `hasChildren` shows only "Top level" plus the explanatory line; Move disabled when unchanged; Escape calls `onCancel`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/ui/moveNoteDialog.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the dialog and the App handlers above.

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A src tests
git commit -m "feat: wire note and textbook rename, move, duplicate and delete"
```

### Task 7: Highlights dock

**Files:**
- Create: `src/core/highlightFilter.ts`, `src/ui/docks/prefs.ts`
- Modify: `src/ui/LibraryPane.tsx` (rewrite), `src/ui/App.tsx`, `src/ui/docks/docks.css`
- Test: new `tests/core/highlightFilter.test.ts`, `tests/ui/libraryPane.test.ts`, `tests/ui/docksPrefs.test.ts`

**Interfaces:**
- Produces (`highlightFilter.ts`): `type HlTab = "all" | "page" | "unused"`; `interface HlFilter { tab: HlTab; color: HlColor | null; query: string; openBookId: string | null; currentPage: number; quotedIds: ReadonlySet<string> }`; `filterHighlights(all: Highlight[], f: HlFilter): Highlight[]` (sorted by page then `created`; query is case-insensitive on `text`; colour uses `colorOf`); `tabCounts(all, f: Pick<HlFilter, "openBookId" | "currentPage" | "quotedIds">): { all: number; page: number; unused: number }` (ignores search and colour); `groupByBook(items: Highlight[], books: Textbook[]): { book: Textbook; items: Highlight[] }[]` (empty groups omitted, books in notebook order).
- Produces (`prefs.ts`): `loadHlLayout(store: KeyValueStore): "cards" | "compact"` (default `"cards"`), `saveHlLayout(store, v)`; key `pdfnotes.hlLayout`.
- `LibraryPane` keeps its current props and adds `onChangeColor(h: Highlight): void` and `onCopyQuote(h: Highlight): void`. Behaviour (spec "Highlights dock"): header title, count, Cards / Compact toggle, pin; full notebook name line; segmented tabs with counts; search with icon and three colour dots (tap again clears); sticky textbook group headers with full title, count and collapse chevron; Card: colour edge and chip, `p.<label>`, "In note" pill (calls `onJumpToNotes`), quote clamped at 4 lines with More / Less only when longer than 150 characters, then Add to note (reads "Add again" when quoted; disabled with title "Open or create a note first" when `!canAddToNote`), Go to page icon, `⋯` menu (Copy quote, Change colour, Delete highlight…, which calls `onDelete(id)`); Compact: 2-line rows, click selects and opens the same actions; every card and row stays `draggable` with `HIGHLIGHT_DRAG_TYPE`; flash class when `flashId` matches; the three empty states keep today's wording.
- `App.tsx`: pass `onChangeColor={(h) => update(d => setHighlightColor(d, h.id, nextHlColor(colorOf(h))), { ann: true })}` and `onCopyQuote` (`navigator.clipboard.writeText` in try/catch, then `say("Quote copied")`).

- [ ] **Step 1: Write the failing tests**

`highlightFilter.test.ts`: each tab; colour filter; query; sort order; `tabCounts` ignores search and colour; `groupByBook` omits empty groups. `docksPrefs.test.ts`: default `"cards"`, round trip, junk value falls back. `libraryPane.test.ts` (jsdom): tabs show counts; a colour dot filters and a second click clears; More / Less appears only for a quote over 150 characters and a 500-character unbroken quote is in the DOM whole; "Add again" when quoted; Add to note disabled with the title when `canAddToNote` is false; `⋯` menu entries and that Delete highlight… calls `onDelete`; Cards/Compact toggle flips `aria-pressed` and persists; compact row click shows actions; collapsing a group hides its items.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/core/highlightFilter.test.ts tests/ui/libraryPane.test.ts tests/ui/docksPrefs.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the helpers, prefs, pane and CSS (card styling from the mockup's polish pass: colour edge, hairline above actions, outlined Add to note that fills on hover).

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A src tests
git commit -m "feat: reworked highlights dock with cards, compact list and colour filters"
```

### Task 8: Cleanup, fixture notebook and final verification

**Files:**
- Modify: `src/styles.css` (remove dead rules), `docs/ui-design.md` (point the Notebook tree and Highlight library sections at the new spec)
- Create: `scripts/makeLongNameNotebook.mjs`
- Test: existing suites

- [ ] **Step 1: Remove dead CSS.** For each of `.tree-search`, `.tree-body`, `.group`, `.row` (and `.row.sub/.file/.on`), `.badge`, `.dotc`, `.tree-foot`, `.switcher-btn`, `.swatch`, `.menu` (and `.menu .list/.meta`), `.lib-tabs`, `.lib-scroll`, `.lib-group`, `.card` (and children), `.intag`, `.lib-foot`, run `grep -rn "<name>" src` and delete the rule only when no `.tsx` still uses it.

- [ ] **Step 2: Write `scripts/makeLongNameNotebook.mjs`** (Node, no dependencies): takes an output folder path and writes a version 2 `notes.json` (two sections with 60-80 character titles, one section with no pages, one empty-titled-by-user page, a page listed by no section, a page listed in two sections) and an `annotations.json` with a 300-character quote, a 120-character unbroken URL quote, and a one-word quote; creates an empty `textbooks/` folder. Print the folder path.

- [ ] **Step 3: Run the full suite and record the output**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass. Paste the test count and the build result into the hand-off message.

- [ ] **Step 4: Owner check in the real window** (the native window cannot be driven here; say so in the hand-off). Generate the fixture, open it with Open a notebook folder, and confirm: the one-time migration toast and `notes.v2.json.bak` in the folder; long names wrap with no horizontal scroll with the left dock at 200 px and the right dock at 200 px; Edit toggle, `+`, `⋯`, double-click and F2 rename; move, duplicate, delete a parent with an open sub-note (its tab closes); remove a textbook, quit, reopen, and it stays removed; highlights Cards and Compact, colour filter, More, Add to note, Delete.

- [ ] **Step 5: Commit**

```bash
git add -A src docs scripts
git commit -m "chore: remove old dock styles and add a long-name fixture notebook"
```
