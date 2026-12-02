# Notes Batch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix six list/editor behaviours and two bugs, and add bookmark naming, tags, move-note, typo flagging and autocorrect, all on `feature/notes-batch`.

**Architecture:** Pure logic in `src/core/` with Vitest tests in `tests/core/`; TipTap behaviour in `src/editor/` tested through a headless `Editor` (see `tests/editor/lists.test.ts` helpers `make`, `type`, `key`); UI in `src/ui/`. Notebook-level additions are additive fields (no version bump); old files load with defaults.

**Tech Stack:** Tauri 2, React, TypeScript, TipTap (ProseMirror), Vitest (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-02-notes-batch-design.md`

## Global Constraints

- Test: `npm test`; typecheck: `npm run typecheck`. Both clean before every merge.
- No custom Rust. Pure logic in `src/core/` stays free of DOM and Tauri.
- No `window.alert/confirm/prompt`; use `Modal`.
- Every async action shows a spinner and disables its trigger (global rule); guard double submits.
- Fixtures use invented text only; no student, staff or parent data.
- Commits: Conventional Commits, one logical change each, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never commit `HANDOFF*.md`.
- Do not install an app built from this branch. Nothing here goes live until the owner says "go live".
- Old notebook files (no `tags`, no `listSuffix`) must load unchanged.

## Review Focus

- Tag input empty, whitespace-only, or differing only by case (`Gen-Ed` vs `gen-ed`): no empty tag, no duplicate.
- Move a note to the notebook it is already in: no-op, no duplicate.
- Move a note that is open in a tab: tab closes cleanly, no crash.
- Move fails halfway (target write fails): note still in the source.
- List item with mixed fonts (bold word first, different size later): marker follows the first text only.
- Old notebook with no tags opens and saves without adding junk.
- Autocorrect never rewrites inside a word (`teh` inside `tehran`) or in a code block.

---

## Group 1: list and editor fixes

### Task 1: `)` markers

**Files:** Modify `src/core/listMarkers.ts`, `src/editor/orderedListStyle.ts`, `src/styles.css`; Test `tests/core/listMarkers.test.ts`, `tests/editor/lists.test.ts`

**Interfaces:**
- Produces: `parseOrderedMarker(text: string): { style: ListStyle; start: number; suffix: "." | ")" } | null` (accepts `.` or `)` ending); list node attribute `listSuffix: "." | ")"` (default `"."`), rendered as `data-list-suffix`.

- [ ] **Step 1: Failing tests.** In `listMarkers.test.ts`: `parseOrderedMarker("1)")` equals `{ style: "decimal", start: 1, suffix: ")" }`; `parseOrderedMarker("a)")` style `lower-alpha`; `parseOrderedMarker("1.")` suffix `"."`. In `lists.test.ts`: typing `1) ` makes an `orderedList` with attrs `listStyle: "decimal"`, `listSuffix: ")"`.
- [ ] **Step 2: Run** `npx vitest run tests/core/listMarkers.test.ts tests/editor/lists.test.ts`; expect the new tests FAIL.
- [ ] **Step 3: Implement.** Widen `MARKER` in `orderedListStyle.ts` to `[.)]`; pass `suffix` into `attrs` in `markerRule`; add the `listSuffix` attribute (parseHTML from `data-list-suffix`). In `styles.css`, add one `@counter-style` per style with `suffix: ")"` and select it with `ol[data-list-suffix=")"][data-list-style=...]`. If `@counter-style` does not render in the app, fall back to showing `.` (spec's allowed fallback) and say so in the commit.
- [ ] **Step 4: Run** the same command; expect PASS.
- [ ] **Step 5: Commit** `feat: 1) and a) start a numbered list`.

### Task 2: Remember list style per depth

**Files:** Modify `src/core/listMarkers.ts`, `src/editor/orderedListStyle.ts`; Test `tests/core/listMarkers.test.ts`, `tests/editor/lists.test.ts`

**Interfaces:**
- Produces: `styleForNewList(depth: number, earlier: ReadonlyMap<number, ListStyle>): ListStyle` (the style last used at `depth` in the same top-level list, else `defaultStyleForDepth(depth)`).

- [ ] **Step 1: Failing tests.** Core: with `earlier = new Map([[2, "lower-alpha"]])`, `styleForNewList(2, earlier)` is `"lower-alpha"`; empty map gives `defaultStyleForDepth(2)`. Editor: build `III.` upper-roman top list, item `A` upper-alpha nested, item `I` upper-roman nested at depth 3 with `a`,`b` lower-alpha under it; add a second depth-2 item `II` and sink a new item under it: the new nested list's `listStyle` is `"lower-alpha"` (the owner's outline), not `"decimal"`.
- [ ] **Step 2: Run** both files; expect FAIL.
- [ ] **Step 3: Implement** `styleForNewList` and use it in `depthStylePlugin`: when a list node has `listStyle == null`, walk earlier siblings and ancestors' earlier descendants in the same top-level list, recording the explicit style per depth, and pass the map in.
- [ ] **Step 4: Run** both files; PASS.
- [ ] **Step 5: Commit** `feat: a new nested list reuses the style from the same level`.

### Task 3: Typing a marker after a list item (reproduce, then fix `2.` after `II.`)

**Files:** Modify `src/editor/orderedListStyle.ts`; Test `tests/editor/lists.test.ts`

- [ ] **Step 1: Reproduce.** Use superpowers:systematic-debugging. Write a test that builds `II. Explaining the ark` as the owner's outline, presses Enter for a new item, and types `2. `. Record in the test name what happens today. Ask the owner in one line only if the intended result is still unclear after reading `markerRule`; the likely intended result is that the new item takes the `decimal` style at its own level as a new run (the same rule as an empty later item).
- [ ] **Step 2: Run** the test; expect FAIL, and note the actual document in the commit body.
- [ ] **Step 3: Fix** at the cause found in Step 1.
- [ ] **Step 4: Run** `npx vitest run tests/editor/lists.test.ts`; PASS, all earlier list tests still pass.
- [ ] **Step 5: Commit** `fix: typing a marker on a new list item restyles it`.

### Task 4: Numbered to bullet keeps the level

**Files:** Modify `src/ui/ribbon/NotesRibbon.tsx` (Bullets button) or `src/editor/` command, whichever owns the toggle; Test `tests/editor/lists.test.ts`

**Interfaces:**
- Produces: `toggleBulletKeepingLevel` is not a new name: reuse `toggleBulletList` behaviour but guarantee depth is unchanged.

- [ ] **Step 1: Failing test.** Doc: numbered list, item at depth 2 (nested). Select it, run the bullets command. Expect the item is still inside two list levels and its list type is `bulletList`; its siblings at other depths unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/editor/lists.test.ts`; FAIL.
- [ ] **Step 3: Implement** by converting the nearest list node with `setNodeMarkup` to `bulletList` (dropping `listStyle`, `listSuffix`, `start`) instead of lift-then-wrap. A bullet list at depth N must show the bullet type the app already uses for depth N.
- [ ] **Step 4: Run**; PASS.
- [ ] **Step 5: Commit** `fix: switching a numbered list to bullets keeps its level`.

### Task 5: Tab after Shift+Tab (reproduce, then fix)

**Files:** Modify `src/editor/indent.ts` and/or `src/editor/tabNode.ts`; Test `tests/editor/indent.test.ts`

- [ ] **Step 1: Reproduce.** Test: nested list item, run `indentLess` (item lifts one level; at top level it leaves the list as a paragraph). Then press `Tab`. Today the Tab shortcut returns false for list items and inserts a tab character in a paragraph. Expected: Tab on a paragraph that was just lifted out of a list, with a list directly above it, sinks it back into that list at the level it left.
- [ ] **Step 2: Run** `npx vitest run tests/editor/indent.test.ts`; FAIL.
- [ ] **Step 3: Implement** in the Tab shortcut: if the selection is an empty-or-start-of-line paragraph directly after a list and the paragraph is empty or the caret is at its start, call `wrapInList` for the list type above and `sinkListItem` to the previous level. Keep every existing Tab behaviour (tab character, table cell move, list nest).
- [ ] **Step 4: Run** `npx vitest run tests/editor`; PASS.
- [ ] **Step 5: Commit** `fix: Tab returns an item to its list after Shift+Tab`.

### Task 6: Marker font follows the item text

**Files:** Create `src/editor/listItemFont.ts`; Modify `src/editor/extensions.ts`; Test `tests/editor/listItemFont.test.ts`

**Interfaces:**
- Produces: `ListItemFont` TipTap extension. A ProseMirror plugin adds a node decoration to each `listItem` with an inline `style` of `font-family`, `font-size`, `color` taken from the first text node's `textStyle` mark in that item (nothing when none). On Enter in a list item, the new item keeps the previous item's `storedMarks` (so typing continues in the same font).

- [ ] **Step 1: Failing tests.** (a) Item whose first text has `textStyle { fontFamily: "Georgia", fontSize: "18px" }`: the rendered `li` has `style` containing `font-family: Georgia` and `font-size: 18px` (check `editor.view.dom.querySelector("li")`). (b) Item with plain first text and a different font later: no font style on `li`. (c) Press Enter at the end of a Georgia item; type `x`: the new item's text carries `fontFamily: "Georgia"`.
- [ ] **Step 2: Run** `npx vitest run tests/editor/listItemFont.test.ts`; FAIL.
- [ ] **Step 3: Implement** the plugin with `Decoration.node`; for (c) set stored marks in an `appendTransaction` or an Enter keyboard shortcut chained after the split.
- [ ] **Step 4: Run** `npx vitest run tests/editor`; PASS. Add `ListItemFont` to `noteExtensions`.
- [ ] **Step 5: Commit** `fix: list markers and new items keep the text's font`.

## Group 2: bugs

### Task 7: Modal refocus on every keystroke

**Files:** Modify `src/ui/Modal.tsx`; Test `tests/ui/modal.test.tsx` (create; follow `tests/ui/inlineRename.test.ts` setup)

- [ ] **Step 1: Failing test.** Render `Modal` with `input` and an `extra` containing a second `<input aria-label="Section">`; focus the Section input; re-render with a new `onCancel` function each time (as the app does) and type a character; `document.activeElement` is still the Section input.
- [ ] **Step 2: Run** `npx vitest run tests/ui/modal.test.tsx`; FAIL (focus returns to the name field).
- [ ] **Step 3: Implement.** Keep the latest `onCancel` and `busy` in refs; the focus effect runs once on mount (`[]`); the Escape listener reads the refs.
- [ ] **Step 4: Run**; PASS, then `npm test`.
- [ ] **Step 5: Commit** `fix: modal no longer steals focus back while typing`.

### Task 8: Screen drifts left

**Files:** Modify `src/ui/panes/panes.css`, possibly `src/styles.css`; Test `tests/ui/panesCss.test.ts`

- [ ] **Step 1: Reproduce in the app** with `npm run tauri dev` (use superpowers:systematic-debugging): drive a normal session (open a note, type, click chapter links, open dock) and read `scrollLeft` of `.panes`, `.pane-card`, `body`. Record which element's `scrollLeft` becomes non-zero and what triggered it.
- [ ] **Step 2: Failing test** (CSS-text assertion in the style of `tests/ui/docksCss.test.ts`): the element found in Step 1 has `overflow: clip` (clipped content cannot be scrolled programmatically).
- [ ] **Step 3: Implement** `overflow: clip` (not `hidden`) on that element and any ancestor with `overflow: hidden` that is not meant to scroll; if the cause is a `scrollIntoView` call, pass an option or target that cannot move a clipped ancestor.
- [ ] **Step 4: Run** the test and `npm test`; re-check in the app that the drift no longer happens. State plainly if only built, not checked.
- [ ] **Step 5: Commit** `fix: the work area no longer drifts sideways`.

## Group 3: features

### Task 9: Name a bookmark when adding it

**Files:** Modify `src/ui/BookTabView.tsx` (the `onToggleBookmark` call, line ~172), `src/ui/App.tsx` (~922); Test `tests/ui/bookmarkNaming.test.ts`

Rename already works (double-click or F2 in `BookmarksPanel`). The missing part is naming at creation, so adding a bookmark opens the Marks panel on that row in rename mode.

**Interfaces:**
- Produces: `BookmarksPanelProps.startEditing?: string | null` (id to open in rename mode on mount/change).

- [ ] **Step 1: Failing test.** Render `BookmarksPanel` with `startEditing` set to a mark's id: the row shows the `Bookmark name` input focused with the current title selected.
- [ ] **Step 2: Run** `npx vitest run tests/ui/bookmarkNaming.test.ts`; FAIL.
- [ ] **Step 3: Implement** `startEditing` in `BookmarksPanel`; in `BookTabView`/`App`, after a bookmark is added (not removed), switch the rail to Marks and pass the new id.
- [ ] **Step 4: Run**; PASS.
- [ ] **Step 5: Commit** `feat: name a bookmark as you add it`.

### Task 10: Tags core and storage

**Files:** Create `src/core/labels.ts`; Modify `src/core/types.ts`, `src/core/notebook.ts` (load and save), `src/core/recent.ts`; Test `tests/core/labels.test.ts`, `tests/core/notebook.test.ts`, `tests/core/recent.test.ts`

(`tags.ts` already means chapter tags, so the new module is `labels.ts`; UI word stays "tags".)

**Interfaces:**
- Produces in `labels.ts`: `normalizeTag(raw: string): string | null` (trim, collapse spaces; null when empty); `addTag(tags: readonly string[] | undefined, raw: string): string[]` (case-insensitive no-dup, keeps first spelling); `removeTag(tags: readonly string[] | undefined, tag: string): string[]`; `allTags(lists: ReadonlyArray<readonly string[] | undefined>): string[]` (unique, sorted); `groupByTag<T>(items: T[], tagsOf: (t: T) => readonly string[] | undefined): { tag: string | null; items: T[] }[]` (an item appears under each of its tags; untagged last with `tag: null`).
- Types: `NotePage.tags?: string[]`, `NotebookData.tags?: string[]`, `RecentNotebook.tags?: string[]`.
- Produces in `notebookOps.ts`: `setNoteTags(data: NotebookData, id: string, tags: string[]): NotebookData`, `setNotebookTags(data: NotebookData, tags: string[]): NotebookData`.
- Produces in `recent.ts`: `updateTags(store: KeyValueStore, folder: string, tags: string[]): void`.

- [ ] **Step 1: Failing tests.** `labels.test.ts`: `normalizeTag("  Gen  Ed ")` is `"Gen Ed"`, `normalizeTag("   ")` is `null`; `addTag(["Gen-Ed"], "gen-ed")` returns `["Gen-Ed"]`; `groupByTag` puts a two-tag item in both groups and untagged last. `notebook.test.ts`: a notes file with no `tags` loads with `data.tags` undefined; one with `tags: ["Major"]` round-trips through `saveNotes`/`loadNotebook`; a page's `tags` round-trips. `recent.test.ts`: `updateTags` stores tags and `loadRecent` returns them.
- [ ] **Step 2: Run** `npx vitest run tests/core/labels.test.ts tests/core/notebook.test.ts tests/core/recent.test.ts`; FAIL.
- [ ] **Step 3: Implement.** Loader whitelists fields, so read `tags` explicitly (array of strings only, else dropped); `saveNotes` writes `tags` next to `removedFiles` only when non-empty. Page `tags` rides the existing `[extra: string]: unknown` round-trip but is typed.
- [ ] **Step 4: Run** the three files; PASS.
- [ ] **Step 5: Commit** `feat: tags in notebook data`.

### Task 11: Tags UI

**Files:** Create `src/ui/docks/TagEditor.tsx`; Modify `src/ui/NotebookSwitcher.tsx`, `src/ui/NotebookTree.tsx`, `src/ui/App.tsx`; Test `tests/ui/tagEditor.test.tsx`, `tests/ui/notebookSwitcher.test.ts`, `tests/ui/notebookTree.test.ts`

**Interfaces:**
- Consumes: Task 10 helpers.
- Produces: `TagEditor({ tags: string[]; suggestions: string[]; label: string; onChange: (tags: string[]) => void })` (chips with ×, text field, Enter adds, suggestions list, empty input ignored); `filterByTags(list: RecentNotebook[], active: readonly string[]): RecentNotebook[]` exported from `NotebookSwitcher.tsx` (notebooks having every active tag; no active tags returns all).

- [ ] **Step 1: Failing tests.** `TagEditor`: typing `gen-ed` + Enter calls `onChange(["Gen-Ed"])` when `"Gen-Ed"` already in `suggestions`; empty or whitespace Enter does not call it; × removes. `filterByTags`: two notebooks, one tagged `Major`: active `["Major"]` returns one; `[]` returns both. Notes tree: with "Group by tag" on, notes render under tag headings; off, the flat order is unchanged.
- [ ] **Step 2: Run** the three files; FAIL.
- [ ] **Step 3: Implement.** Switcher: tag chips row above the list (toggle = filter), notebook row menu gets "Tags…" opening a `Modal` containing `TagEditor`; saving calls `setNotebookTags` and `updateTags`. Tree: note row menu gets "Tags…"; header gets a "Group by tag" toggle (remember per viewer in `localStorage` inside try/catch). Wire `update(...)` calls in `App.tsx` with `{ notes: true }` and keep recent in sync like `syncCounts`.
- [ ] **Step 4: Run** the three files and `npm run typecheck`; PASS.
- [ ] **Step 5: Commit** `feat: tag notebooks and notes, filter and group by tag`.

### Task 12: Move a note to another notebook

**Files:** Modify `src/core/notebookOps.ts`; Create `src/core/moveNote.ts`; Modify `src/ui/NotebookTree.tsx`, `src/ui/App.tsx`; Test `tests/core/moveNote.test.ts`, `tests/ui/notebookTree.test.ts`

**Interfaces:**
- Produces in `moveNote.ts`: `stripLinks(doc: JSONContent): JSONContent` (replaces `chapterTag` nodes with their title as plain text and removes `highlightQuote` link attributes/marks, keeping the quoted text; pure); `insertNote(target: NotebookData, page: NotePage): NotebookData` (appends id to `order`; if the id already exists in the target, assigns a new id); `moveNote(source: NotebookData, target: NotebookData, id: string): { source: NotebookData; target: NotebookData; page: NotePage } | null` (null when `id` is missing).
- App-level: `moveNoteTo(folder: string, id: string): Promise<void>` loads the target with `loadNotebook`, writes target first with `saveNotes`, then removes from the source; any failure leaves the source untouched and shows an error `Modal`.

- [ ] **Step 1: Failing tests.** `moveNote.test.ts`: moved page appears at the end of the target `order` and is gone from the source; id collision in the target yields a new id; `stripLinks` turns a `chapterTag` into text and keeps quote text; unknown id returns null. UI: note row menu shows "Move to notebook…"; picking the current notebook is not offered.
- [ ] **Step 2: Run** the two files; FAIL.
- [ ] **Step 3: Implement.** Menu → picker `Modal` listing other notebooks (spinner + disabled while moving) with the text that links to textbooks become plain text. Close the note's tab (via the existing delete-note path for open tabs) only after both writes succeed.
- [ ] **Step 4: Run** both files and `npm test`; PASS.
- [ ] **Step 5: Commit** `feat: move a note to another notebook`.

### Task 13: Typo flagging and autocorrect

**Files:** Modify `src/ui/NotesPane.tsx` (editor `attributes`, line ~77), Create `src/editor/autocorrect.ts`; Modify `src/editor/extensions.ts`; Test `tests/editor/autocorrect.test.ts`, `tests/editor/spellcheck.test.ts`

**Interfaces:**
- Produces: `Autocorrect` TipTap extension; `AUTOCORRECT: Record<string, string>` (lowercase typo to fix, e.g. `teh: "the"`, `adn: "and"`, `recieve: "receive"`); `correctWord(word: string): string | null` (keeps leading capital: `Teh` gives `The`; null when not in the list).

- [ ] **Step 1: Spike first (owner approves the result).** In `npm run tauri dev`, add `spellcheck: "true"` (and `autocorrect: "on"`, `autocapitalize: "off"`) to the editor attributes. Type `teh ` and `recieve `. Report: do red underlines appear, does right-click offer suggestions, does the text auto-correct? Stop and tell the owner; if native autocorrect works, skip Steps 2–4 and keep only the attributes.
- [ ] **Step 2: Failing tests** (only if native autocorrect failed). `correctWord("teh")` is `"the"`, `correctWord("Teh")` is `"The"`, `correctWord("tehran")` is `null`. Editor: typing `teh ` yields `the `; typing `tehran ` is unchanged; inside a `codeBlock`, `teh ` is unchanged; `Cmd+Z` right after restores `teh `. `spellcheck.test.ts`: the editor DOM has `spellcheck="true"`.
- [ ] **Step 3: Implement** `Autocorrect` as an `InputRule` on word-boundary (space or punctuation), skipping code blocks and code marks, registered in `noteExtensions`.
- [ ] **Step 4: Run** `npx vitest run tests/editor`; PASS.
- [ ] **Step 5: Commit** `feat: typo flagging and autocorrect in notes`.

## Finish

### Task 14: Docs and full verification

**Files:** Modify `docs/ui-design.md` (list behaviours, tags, move note, spellcheck); Test: whole suite

- [ ] **Step 1:** Update `docs/ui-design.md` with one short paragraph per feature.
- [ ] **Step 2: Run** `npm test && npm run typecheck`; expect all pass (739+ tests plus new ones). Report the actual output.
- [ ] **Step 3: Hand-test checklist in `npm run tauri dev`** (never an installed build): the owner's outline from the list (III./A/I/a), `1)`, bullet switch at depth 2, Tab after Shift+Tab, a Georgia list, new-section typing, window narrower than 640 px for drift, name a bookmark, tags filter and group, move a note between two notebooks, red underlines and autocorrect.
- [ ] **Step 4:** Merge `dev` into `feature/notes-batch` only if it drifted, then ask the owner before merging the branch into `dev` with `--no-ff`; ask before deleting any branch.
