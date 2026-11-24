# Free Panes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fixed PDF column and notes column with a workspace of any number of panes, each holding tabs that are notes or textbooks.

**Architecture:** A pure, unit-tested workspace model (a layout tree of panes, tab lists per pane, and operations on them) lives in `src/workspace/`. React components in `src/ui/workspace/` render it. `App.tsx` stops holding one active book, one live note, one PDF ref and one notes ref, and instead keeps the workspace plus per-pane handle registries. `PaneShell` keeps the tree and highlight side bars and gets one slot for the workspace. Drags use pointer events, not HTML5 drag and drop.

**Tech Stack:** React 19, TypeScript, TipTap 3, pdfjs-dist 6, lucide-react, vitest (jsdom). Tests live only in `tests/**/*.test.ts`; React is tested with `react-dom/client` plus `act` through `createElement` (no `.tsx` tests).

**Spec:** `docs/superpowers/specs/2026-11-13-free-panes-design.md`. Prototype: `docs/prototypes/free-panes.html` (behaviour reference; its chrome is not a spec).

## Global Constraints

- Mac-only Tauri 2 app. Keep `npm test`, `npm run typecheck` and `npm run build` green after every task.
- In-app modals, never `alert`, `confirm` or `prompt`. Async actions show a loading state and block double submits (the existing `guard`/`busy` in `App.tsx`).
- Existing notebooks must still open. `notes.json` and `annotations.json` are unchanged. The workspace is stored per notebook folder in `localStorage` only.
- A note is open in at most one tab anywhere. A textbook can be open in many tabs; copies are numbered with the lowest free number ("Biology 2e (2)").
- "Focused pane" means the last-focused pane, tracked in the workspace, not DOM focus. Clicking the tree or highlight library never changes it.
- Drag is pointer-event based. Every drag action also has a button or menu equivalent.
- Highlight library redesign, text boxes, section tab stops and ink are out of scope. No student, staff or parent data in tests, fixtures or logs; fixtures use invented text.
- Zoom limits: `PDF_ZOOM_MIN` 0.25 to `PDF_ZOOM_MAX` 4 (0 means "fit once"); `NOTES_ZOOM_MIN` 0.6 to `NOTES_ZOOM_MAX` 2.2 (from `src/layout/constants.ts`).
- Row heights and the 44 px / 30 px control grid from the pane-headers work stay as built.

## Execution cadence

Subagent-driven, one task at a time in order (Task 3 may run alongside Task 1). Each task is verified by its own tests and the build gate; a full code review is only needed after Task 5b (the `App.tsx` rewrite) and at Task 12, not after every task.

## Review Focus

Input classes the spec implies and no obvious test covers; each is pinned by a test in the task named.

1. Two notes open in two panes, both edited, one closed or moved before the 600 ms save fires: both edits must reach the saved data (Task 3, Task 5b).
2. A saved workspace that is garbage, from a newer version, or points at a note or textbook that no longer exists: dropped quietly, never a crash or blank window (Task 2, Task 10).
3. Opening or dropping a note that is already open must focus its tab, never create a second tab (Task 1).
4. Resizing can never push a pane below its minimum share, and dropping a pane's only tab onto its own edge changes nothing (Task 1).
5. Clip to note with no note pane open must say so and change no data (Task 6).

---

### Task 1: Workspace model and layout tree

**Files:**
- Create: `src/workspace/tree.ts`, `src/workspace/model.ts`
- Test: `tests/workspace/tree.test.ts`, `tests/workspace/model.test.ts`

**Interfaces:**
- Produces, in `tree.ts`:
  - `type Dir = "row" | "col"`; `type Zone = "left" | "right" | "top" | "bottom"`
  - `type LayoutNode = { t: "pane"; id: string } | { t: "split"; dir: Dir; kids: LayoutNode[]; sizes: number[] }` (sizes are positive weights)
  - `const MIN_SHARE = 0.12`
  - `leaves(node: LayoutNode | null): string[]` (pane ids, left to right then top to bottom)
  - `removePane(node: LayoutNode, id: string): LayoutNode | null` (a split left with one child becomes that child; a child split with the same direction as its parent is merged into it)
  - `splitPane(node: LayoutNode, targetId: string, zone: Zone, newId: string): LayoutNode` (left and top put the new pane first; when the parent split already has the zone's direction the new pane becomes a sibling taking half of the target's size)
  - `resizeAt(node: LayoutNode, path: number[], index: number, delta: number): LayoutNode` (`path` = child indices from the root to the split; moves `delta`, a fraction of the split's total size, from child `index + 1` to `index`; neither child ends below `MIN_SHARE` of the total)
- Produces, in `model.ts`:
  - `interface BookTab { kind: "book"; id: string; bookId: string; page: number; zoom: number; rail: "off" | "pages" | "toc"; copy: number; search: string }` (`search` is the tab's search text, kept so a background tab rebuilt from model state restores it; spec call 11)
  - `interface NoteTab { kind: "note"; id: string; pageId: string; zoom: number }`; `type Tab = BookTab | NoteTab`
  - `interface Pane { id: string; tabs: Tab[]; active: string }`
  - `interface Workspace { root: LayoutNode | null; panes: Record<string, Pane>; focus: string | null; target: string | null; lastBook: string | null }` (`target` is the clip-target pane id; `lastBook` is the id of the last focused or activated book tab)
  - `type Item = { kind: "book"; bookId: string; page?: number; zoom?: number } | { kind: "note"; pageId: string; zoom?: number }`
  - `type Dest = { paneId: string; zone: "tab" | Zone } | { empty: true }`
  - `emptyWorkspace(): Workspace`
  - `openItem(ws, item: Item, opts?: { paneId?: string; duplicate?: boolean; id?: () => string }): Workspace`
  - `dropItem(ws, what: Item | { tabId: string }, dest: Dest, id?: () => string): Workspace`
  - `closeTab(ws, tabId: string): Workspace`; `closePane(ws, paneId: string): Workspace`
  - `activateTab(ws, paneId: string, tabId: string): Workspace`; `focusPane(ws, paneId: string): Workspace`; `setTarget(ws, paneId: string): Workspace`
  - `splitActive(ws, paneId: string, zone: Zone, id?: () => string): Workspace`; `moveToOtherPane(ws, tabId: string, id?: () => string): Workspace`
  - `setPage(ws, tabId, page: number)`, `setZoom(ws, tabId, zoom: number)`, `setRail(ws, tabId, rail: BookTab["rail"])`, `setSearch(ws, tabId, search: string)`, `resizeSplit(ws, path: number[], index: number, delta: number)`; all return `Workspace`
  - `dropMissing(ws, known: { bookIds: ReadonlySet<string>; pageIds: ReadonlySet<string> }): Workspace`
  - Selectors: `activeTab(pane: Pane): Tab`, `findTab(ws, tabId): { pane: Pane; tab: Tab } | null`, `noteTabFor(ws, pageId): { pane: Pane; tab: NoteTab } | null`, `findBookTab(ws, bookId): { pane: Pane; tab: BookTab } | null` (prefers the focused pane's active tab, then any pane's active tab, then any tab), `libraryTab(ws): BookTab | null` (focused pane's active tab if a book, else `lastBook`, else the first book tab), `targetNote(ws): { pane: Pane; tab: NoteTab } | null`
- Rules (all enforced by every operation, via one `normalize(ws): Workspace` (exported, Task 2 uses it)): `focus` is a pane in the tree or null; `target` is a pane whose active tab is a note (else the first such pane, else null); `lastBook` is an existing book tab (else null); closing the last tab of a pane removes the pane; no pane has zero tabs; the tree and `panes` always list exactly the same pane ids.
- Semantics: `openItem` for a note that is open anywhere focuses that tab and never adds one. `openItem` for a book activates an existing tab for that book in the target pane unless `duplicate`, otherwise adds a tab whose `copy` is the lowest positive integer not used by another tab of that book. With no panes it creates the first pane. `dropItem` with `{ empty: true }` creates the first pane; with `zone: "tab"` adds or moves the tab into the pane; with an edge zone splits. Moving a pane's only tab onto an edge of its own pane is a no-op. A dropped note that is already open is focused, not duplicated. `splitActive` on a book tab opens a copy in a new pane; on a note tab it moves the tab (and does nothing if it is the pane's only tab). `moveToOtherPane` moves the tab to the next pane in `leaves` order (wrapping), or splits right when there is only one pane (and does nothing if the tab is that pane's only tab).

- [ ] **Step 1: Write the failing tree tests** in `tests/workspace/tree.test.ts` with invented ids (`a`, `b`, `c`): `leaves` of a nested split is in reading order; `removePane` of one of two panes returns the other leaf; removing from a three-way split keeps two sizes; a nested split of the same direction is merged into its parent; `splitPane` right on a lone pane gives a row `[a, b]` with sizes `[1, 1]`; splitting `a` right inside a row of `[a, c]` gives `[a, b, c]` (not a nested split) with `b` taking half of `a`'s size; splitting below inside a row nests a column; `resizeAt` moving `0.9` from sizes `[1, 1]` clamps so the second child is exactly `MIN_SHARE` of the total (Review Focus 4); `resizeAt` with a negative delta clamps the first child the same way.
- [ ] **Step 2: Run** `npx vitest run tests/workspace/tree.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `tree.ts`** as specified above. Keep every function pure and structure-sharing is not required.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Write the failing model tests** in `tests/workspace/model.test.ts` with an injected counter `id`: opening a book into an empty workspace makes one pane, focused, with `copy` 1; opening the same book again in the same pane activates the existing tab (one tab); `duplicate: true` adds a tab with `copy` 2; closing the copy-2 tab and opening a duplicate gives `copy` 2 again (lowest free); opening a note focuses and activates an existing tab for it in another pane and creates no second tab (Review Focus 3); `dropItem` of a tree note that is already open focuses it; `dropItem` of `{ tabId }` onto the right edge of another pane creates a new pane and removes the source pane when it empties; dropping a pane's only tab onto its own left edge returns an equal workspace (Review Focus 4); dropping onto `{ empty: true }` in an empty workspace creates the first pane; `closeTab` on the last tab removes the pane and moves `focus` to a remaining pane; closing every pane gives `root: null`, `focus: null`, `target: null`; `target` moves to the first note pane when the target pane closes and is `null` when no note pane remains; `setTarget` on a book pane is ignored; `splitActive` of a book tab copies it to a new pane on the right with `copy` 2, of a note tab moves it, and of a lone note tab changes nothing; `moveToOtherPane` wraps around and splits when there is one pane; `libraryTab` returns the focused book tab, then `lastBook` when a note pane is focused; `dropMissing` removes tabs of unknown books and notes and drops panes that empty; `setPage` clamps to at least 1; `setZoom`, `setRail` and `setSearch` update only the named tab; a book tab opened without a search starts with `search: ""`.
- [ ] **Step 6: Run** `npx vitest run tests/workspace/model.test.ts`. Expected: FAIL.
- [ ] **Step 7: Implement `model.ts`.** Generate ids with `newId` from `src/core/highlight.ts` unless an `id` function is passed. Route every return through `normalize`.
- [ ] **Step 8: Verify** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 9: Commit** `feat: workspace model with layout tree and tab operations`.

---

### Task 2: Workspace persistence and default

**Files:**
- Create: `src/workspace/persist.ts`
- Test: `tests/workspace/persist.test.ts`

**Interfaces:**
- Consumes: `Workspace`, `LayoutNode` (Task 1); `KeyValueStore` from `src/core/recent.ts`; `OpenState` from `src/core/recent.ts` (`{ bookId, pageIds, activePageId }`); zoom constants.
- Produces:
  - `const WORKSPACE_KEY = "pdfnotes.workspace"`
  - `parseWorkspace(raw: unknown): Workspace | null` (never throws; validates a `{ v: 1, root, panes, focus, target, lastBook }` shape field by field; clamps `page >= 1`, `search` to a string (else `""`), zoom into the allowed ranges, sizes to positive numbers; drops unknown tab kinds, duplicate note tabs, and tabs with empty ids; returns null when the tree and `panes` disagree, the version is not 1, or nothing usable remains; a result always satisfies Task 1's `normalize` rules)
  - `serializeWorkspace(ws: Workspace): unknown` (the `v: 1` shape)
  - `loadWorkspace(store: KeyValueStore, folder: string): Workspace | null`; `saveWorkspace(store: KeyValueStore, folder: string, ws: Workspace): void` (one object keyed by folder under `WORKSPACE_KEY`; a failing `setItem` is swallowed)
  - `defaultWorkspace(input: { open: OpenState | null; firstBookId: string | null; zoomPdf: number; zoomNotes: number }, id?: () => string): Workspace` (mirrors today's window: a book tab and, beside it in a row, a note pane holding every open note page with the active one selected; only notes gives one note pane; only a book gives one book pane; neither gives `emptyWorkspace()`; the book is `open.bookId` if set, else `firstBookId`)

- [ ] **Step 1: Write the failing tests** (invented ids): serialize then parse round-trips a three-pane workspace; `parseWorkspace` returns null for `null`, `"x"`, `[]`, `{ v: 2 }`, and a tree that names a pane missing from `panes`; it clamps `page: -4` to 1 and `zoom: 99` into range; it drops a tab with `kind: "ink"` and keeps the others; two note tabs for one page keep only the first (Review Focus 2); `loadWorkspace` returns null on corrupt JSON in the store and for a folder with no entry; `saveWorkspace` keeps other folders' entries; a throwing store does not throw; `defaultWorkspace` produces a row of two panes for book plus notes, a single note pane for notes only, and an empty workspace for nothing, with the active note active.
- [ ] **Step 2: Run** `npx vitest run tests/workspace/persist.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `persist.ts`.** Build parse results through the model's `normalize` (export it from `model.ts` for this use).
- [ ] **Step 4: Run** the same command, then `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat: save, load and default the workspace per notebook`.

---

### Task 3: Save every open note

**Files:**
- Modify: `src/core/notebookOps.ts` (add `applyLiveDocs`)
- Test: `tests/core/notebookOps.test.ts`

**Interfaces:**
- Consumes: existing `updatePageDoc(data, pageId, doc)` and `applyAutoTitle(page, doc)` in `notebookOps.ts`.
- Produces: `applyLiveDocs(data: NotebookData, live: ReadonlyMap<string, JSONContent>): NotebookData` (for each live page id that exists in `data.pages`, applies `updatePageDoc` then `applyAutoTitle`; ids that no longer exist are ignored; an empty map returns `data` unchanged).

- [ ] **Step 1: Write the failing tests** (append to `tests/core/notebookOps.test.ts`; invented text): two pages with different live docs both end up updated (Review Focus 1); an unknown page id is ignored; an empty map returns the same object; each page's auto title is derived from its own doc.
- [ ] **Step 2: Run** `npx vitest run tests/core/notebookOps.test.ts`. Expected: FAIL (`applyLiveDocs` is not a function).
- [ ] **Step 3: Implement `applyLiveDocs`.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat: apply the live docs of several notes at once`.

---

### Task 4: PaneShell hosts one workspace slot

**Files:**
- Modify: `src/ui/panes/PaneShell.tsx`, `src/layout/layoutState.ts`, `src/layout/constants.ts`, `src/ui/panes/panes.css`, `src/ui/App.tsx` (temporary: pass the old PDF and notes content inside one fragment so the app keeps working until Task 5)
- Test: `tests/ui/paneShell.test.ts`, `tests/layout/layoutState.test.ts`

**Interfaces:**
- Produces: `PaneShellProps` loses `pdf` and `notes` and gains `workspace?: ReactNode` (rendered in one `.pane-card.pane-fill`). The `"pdf"` animator key, `pdfCard`, `pdfHandle`, `setPdf`, `maxPdf` and the "Resize PDF and notes" `ResizeHandle` are removed. `PaneLayout` loses `pdfWidth`; `parseLayout` ignores a stored `pdfWidth`; `zoomPdf` and `zoomNotes` stay (they seed new tabs). `maxPdfWidth`, `PDF_DEFAULT`, `PDF_MIN`, `PDF_WIDE` are removed when nothing uses them; `maxBarWidth` and `clampLayout` stop reserving PDF and notes minimums and reserve one `WORKSPACE_MIN` (new constant in `constants.ts`, 420) instead.

- [ ] **Step 1: Update the failing tests first**: in `paneShell.test.ts` render with `workspace: h("div", null, "ws")` instead of `pdf`/`notes` and add a test that exactly one `.pane-fill` holds the workspace and no element with the old "Resize PDF and notes" label exists; in `layoutState.test.ts` replace the `pdfWidth` expectations with: `parseLayout` of an object containing `pdfWidth: 500` returns a layout with no `pdfWidth` key, and `clampLayout` never lets the two bars leave less than `WORKSPACE_MIN` for the workspace.
- [ ] **Step 2: Run** `npx vitest run tests/ui/paneShell.test.ts tests/layout/layoutState.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the removals and the `workspace` slot. In `App.tsx` pass `workspace={<div className="legacy-split">{pdfContent}{notesContent}</div>}` with a CSS rule that lays the two out as two flex children, so the app still works. Remove dead CSS in `panes.css` for `.pane-pdf` and `.pane-notes` only if nothing references it.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass. The window still shows the PDF and notes columns side by side.
- [ ] **Step 5: Commit** `refactor: pane shell hosts a single workspace slot`.

---

### Task 5: Panes render in the workspace (single-window parity), in two stages

Stage 5a builds and tests the new components without touching `App.tsx` state. Stage 5b swaps `App.tsx` over. Each stage ends with `npm test && npm run typecheck && npm run build` green and its own commit, so a failure in the `App.tsx` rewrite bisects cleanly. The Interfaces and `App.tsx` decisions below apply to the stage that names them.

#### Stage 5a: components

**Files:**
- Create: `src/ui/workspace/Workspace.tsx`, `src/ui/workspace/PaneView.tsx`, `src/ui/workspace/TabStrip.tsx`, `src/ui/workspace/workspace.css`, `src/ui/BookTabView.tsx`
- Modify: `src/ui/App.tsx`, `src/ui/NotesPane.tsx`, `src/ui/NotebookTree.tsx`, `src/ui/LibraryPane.tsx` (props only)
- Test: `tests/ui/workspace.test.ts`

**Interfaces:**
- Consumes: Task 1 model, Task 3 `applyLiveDocs`, existing `PdfColumn`, `NotesPane`.
- Produces:
  - `Workspace(props: { ws: Workspace; onChange: (next: Workspace) => void; renderTab: (pane: Pane, tab: Tab, focused: boolean) => ReactNode; tabTitle: (tab: Tab) => string; onNewNote: (paneId: string) => void; empty: ReactNode })` rendering the layout tree recursively (a `.split` flex row or column of `.cell`s with the tree's size weights; resize bars come in Task 6). Each pane shows a `TabStrip` and the active tab's `renderTab` output. Clicking inside a pane calls `onChange(focusPane(ws, id))` only when it is not already focused (so typing in an editor is never re-rendered away).
  - `TabStrip(props: { pane: Pane; focused: boolean; title: (t: Tab) => string; onActivate(tabId); onClose(tabId); onNewNote(); onSplit(); onClosePane() })`: tabs with a book or note icon, a close button each, then a "+" (new note), a split button and a close-pane button; the focused pane's active tab has the accent top border.
  - `BookTabView`: a component wrapping `PdfColumn` for one `BookTab` that owns the per-tab state the old `App` kept globally: `travel`, the contents entries, `currentEntryId`, `taggedIds`, `flashEntryId`, and registers its `PdfPaneHandle` in `App`'s `pdfRefs: Map<tabId, PdfPaneHandle>`.
  - `NotesPane` now shows exactly one note: its props lose `tabs`, `activeId`, `onSelect`, `onClose`, `onNew`, and gain `pageId: string`, `paneId: string`; it no longer renders the old `.tabs` strip. `App` keeps `notesRefs: Map<paneId, NotesHandle>`.
  - `NotebookTree` props `openBookId` / `openPageIds` / `activePageId` are replaced by `openBookIds: ReadonlySet<string>` and `openPageIds: ReadonlySet<string>` (rows show "open" when any tab has them). Clicking a tree row calls `onOpenBook(id)` / `onOpenPage(id)`, which `App` implements as `openItem` in the focused pane.
- `App.tsx` decisions (rulings, each tested where it is pure):
  - State: `ws` with `wsRef`; one helper `mutateWs(fn)` that first calls `commitLive()` then `setWs(fn(wsRef.current))`. `commitLive()` synchronously folds the `liveDocs: Map<pageId, JSONContent>` into `dataRef` with `applyLiveDocs` (the first half of today's `flush`, now not waiting on the disk queue) and clears the map. `flush` calls `commitLive()` then saves. Every workspace change that could unmount a note editor goes through `mutateWs`, so a pending edit is never lost (Review Focus 1).
  - Each `NotesPane` reports edits as `onChange(pageId, doc)` into `liveDocs` and calls `scheduleSave`. `resetKey` is `${folder}:${pageId}:${resetNonce}`; tabs render with `key={tab.id}`.
  - Selection becomes `{ sel: PdfSelection; bookId: string } | null` so the pop-up knows which book a clip came from. The Select/Highlight tool and colour stay global.
  - A textbook tab renders once its runtime is loaded. An effect loads the runtime (existing `loadBook`) for every pane's active book tab that lacks one; failures use `warn` and the tab shows "This textbook could not be opened." with the file name. Opening a book from the tree keeps the existing `guard("Opening textbook…")` and waits for the load before opening the tab.
  - "Current book" for the highlight library, `openBookId`, `currentPage`, `insertChapterTag` and `getBook` all come from `libraryTab(ws)`. Quote jumps, tag jumps and highlight jumps use `findBookTab(ws, bookId)`: if found, set its page (`setPage`), activate it and focus its pane, then call that tab's `pdfRefs` handle; if no pane has that book open (not even as a background tab), `say("That textbook is not open in any pane.")` and change nothing (spec goal 6; do not open it). The page-click Travel handler takes `(bookId, page)` from its tab.
  - New tab zoom seeds: `layout.zoomPdf` for books, `layout.zoomNotes` for notes. Committing a zoom sets the tab's zoom and also the matching `layout` field so new tabs inherit the last used.
  - Initial workspace: `defaultWorkspace(...)` from Task 2 (no persistence yet; that is Task 10). `openFolder` rebuilds it.
  - The `+` in a strip calls `newNote` and opens the new note in that pane. Closing a note tab flushes first (`closePage` becomes `closeTab`).
  - Deleting or renaming while open (spec call 13): after any note or textbook delete, `App` calls `mutateWs` with `dropMissing` against the new `data` ids, so every tab showing it closes and an emptied pane closes; a deleted clip target moves by the `normalize` rule. Tab titles come from `tabTitle` reading current data, so a rename shows at once. A test in `tests/workspace/model.test.ts` (Task 1's `dropMissing` test) already covers the model side; add one `App`-level pure helper test only if a helper is extracted.
  - Search text: `BookTabView` reports search changes through `setSearch` and seeds `PdfColumn` from `tab.search`, so a rebuilt background tab restores it.
  - The "Open or create a note first." message is used when there is no target note (Task 6 finishes this).

- [ ] **Step 1: Write the failing UI tests** in `tests/ui/workspace.test.ts` (invented data, `renderTab` returning a marker div): a two-pane workspace renders two `.pane` elements with the right tab titles; clicking a tab's close button calls `onChange` with that tab closed and the pane removed when it was the last; clicking the split button calls `onChange` with a new pane; clicking inside an unfocused pane calls `onChange` once with that pane focused, and clicking again inside the now-focused pane calls it zero more times; an empty workspace renders the `empty` node.
- [ ] **Step 2: Run** `npx vitest run tests/ui/workspace.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `Workspace`, `PaneView`, `TabStrip`, `workspace.css`.** Reuse the prototype's class names and the existing `.tab` look.
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit 5a** (`npm test && npm run typecheck && npm run build` green first) as `feat: workspace renders panes with tabs`.

#### Stage 5b: wire `App.tsx`

- [ ] **Step 6: Refactor `NotesPane`** to one note per instance (no tab strip) and `NotebookTree` to the new open-set props. Keep `tests/ui/*` and `tests/editor/*` green.
- [ ] **Step 7: Refactor `App.tsx`** per the `App.tsx` decisions above: workspace state, `commitLive`/`liveDocs`, `pdfRefs`/`notesRefs`, `BookTabView`, selection with `bookId`, jumps through `findBookTab`, the tree and library wiring, and `PaneShell`'s `workspace` slot carrying `<Workspace …/>`. Delete the Task 4 legacy wrapper. Remove state that moved into the model (`activeBookId`, `openPageIds`, `activePageId`, `currentPage`, `startPage`, `travel`).
- [ ] **Step 8: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass. Report that the app was built, not driven. The window should open with a book pane and a note pane exactly like today.
- [ ] **Step 9: Commit 5b** `refactor: app state moves into the workspace`.

---

### Task 6: Pane actions, clip target and the tab menu

**Files:**
- Create: `src/ui/workspace/TabMenu.tsx`
- Modify: `src/ui/workspace/TabStrip.tsx`, `src/ui/workspace/PaneView.tsx`, `src/ui/ribbon/NotesRibbon.tsx` (a `clipTarget` slot only), `src/ui/NotesPane.tsx`, `src/ui/App.tsx`, `src/ui/workspace/workspace.css`
- Test: `tests/ui/workspace.test.ts`, `tests/ui/tabMenu.test.ts`

**Interfaces:**
- Consumes: Task 1 `splitActive`, `moveToOtherPane`, `setTarget`, `targetNote`.
- Produces:
  - `TabMenu(props: { x: number; y: number; canSplit: boolean; onSplitRight(); onSplitBelow(); onMoveToOther(); onClose() })`: a menu opened by a visible "⋯" button on each tab strip and by right-click on a tab; Escape and outside click close it; items are real buttons with `role="menuitem"`, reachable by Tab and arrow keys.
  - `NotesRibbon` and `NotesPane` get `clipTarget: { isTarget: boolean; onSet(): void } | null`; the ribbon's tab row shows a yellow "Clips go here" chip when `isTarget`, otherwise a dashed "Clip here" button calling `onSet`.
  - `App` clip actions (`clipToNote`, `addToNote`, Highlight quote from the ribbon, chapter tag, the select-text pop-up's Clip to note, and the Travel "Tag here" toast action) all resolve the note through `targetNote(ws)` and `notesRefs.get(targetPane.id)`. When `targetNote(ws)` is null they `say("No note pane is open to receive the clip. Drag a note in first.")` and change no data (Review Focus 5). The highlight made by "Clip to note" is only created after the target is confirmed, so a failed clip never leaves an orphan highlight.

- [ ] **Step 1: Write the failing tests**: `tabMenu.test.ts` renders `TabMenu`, expects three `menuitem` buttons, that Escape calls `onClose`, and that the Split items are disabled when `canSplit` is false; in `workspace.test.ts`, the target pane shows a "Clips go here" chip and another note pane shows "Clip here", clicking which calls `onChange` with `target` moved; a pure test of a new helper `clipTargetOrMessage(ws): { ok: true; paneId: string } | { ok: false; message: string }` (exported from `src/workspace/model.ts`) returns the not-open message when there is no note pane and the target pane id otherwise, including after the target pane was closed and another note pane remains.
- [ ] **Step 2: Run** `npx vitest run tests/ui/tabMenu.test.ts tests/ui/workspace.test.ts tests/workspace/model.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the menu, the ribbon chip, `clipTargetOrMessage`, and the `App` wiring.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 5: Commit** `feat: tab menu and clip-target pane`.

---

### Task 7: Resize bars

**Files:**
- Create: `src/ui/workspace/ResizeBar.tsx`
- Modify: `src/ui/workspace/Workspace.tsx`, `src/ui/workspace/workspace.css`
- Test: `tests/ui/workspace.test.ts`

**Interfaces:**
- Consumes: Task 1 `resizeSplit`, `MIN_SHARE`; existing `beginDrag` from `src/ui/panes/drag.ts`.
- Produces: a thin bar between every two children of a split, `role="separator"` with `aria-orientation` and `aria-valuenow` (the first child's share in percent), draggable with the pointer (`touch-action: none`), and adjustable with the arrow keys (5 % steps) when focused. Dragging keeps the workspace as it was at pointer-down and, on every move, computes `delta` as total pixels moved since pointer-down over the split's size, then calls `onChange(resizeSplit(ws, path, index, delta))` on every move; the model's clamp keeps every pane at least `MIN_SHARE` (Review Focus 4).

- [ ] **Step 1: Write the failing tests**: `ResizeBar` has `role="separator"` and the right `aria-valuenow`; ArrowRight and ArrowLeft call `onChange` with a model whose first size grew or shrank by 5 % of the total and never below `MIN_SHARE`; a two-pane workspace renders one separator and a three-pane row renders two.
- [ ] **Step 2: Run** `npx vitest run tests/ui/workspace.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `ResizeBar` and render it between children in `Workspace`.
- [ ] **Step 4: Verify** `npm test && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat: resize bars between panes`.

---

### Task 8: Drag from the tree and between tabs

**Files:**
- Create: `src/workspace/dropZone.ts`, `src/ui/workspace/useWorkspaceDrag.ts`
- Modify: `src/ui/workspace/Workspace.tsx`, `src/ui/workspace/TabStrip.tsx`, `src/ui/NotebookTree.tsx`, `src/ui/App.tsx`, `src/ui/workspace/workspace.css`
- Test: `tests/workspace/dropZone.test.ts`, `tests/ui/workspaceDrag.test.ts`

**Interfaces:**
- Produces, in `dropZone.ts`: `dropZoneAt(rect: { left: number; top: number; width: number; height: number }, point: { x: number; y: number }, stripHeight: number): "tab" | Zone` and `zoneBox(rect, zone, stripHeight): { left: number; top: number; width: number; height: number }` (the highlighted area). Rules from the prototype: a point in the top `stripHeight` px is `"tab"`; below it, the left quarter is `left`, the right quarter `right`, then the top fifth of the body `top`, the bottom fifth `bottom`, else `"tab"`. The split zones cover half the pane; `"tab"` covers the body.
- Produces `useWorkspaceDrag(opts: { ws: Workspace; onDrop(what: Item | { tabId: string }, dest: Dest): void })`: returns `{ beginTreeDrag(e: PointerEvent, item: Item, label: string), beginTabDrag(e: PointerEvent, tabId: string, label: string) }`. A drag starts after 6 px of movement, shows a floating label and a `.zone` overlay inside the pane under the pointer (found with `document.elementFromPoint` ignoring the label), ignores the tree, modals and the highlight bar, treats an empty workspace's `.empty` host as the drop target, and calls `onDrop` on pointer-up. A click that followed a drag is suppressed so the tree row or tab does not also activate. Escape cancels.
- The tree's book and note rows call `beginTreeDrag` on pointer-down but still open on a plain click.

- [ ] **Step 1: Write the failing tests**: `dropZoneAt` for a 400 by 300 pane with a 32 px strip: a point at y 10 is `tab`; at x 50 (left quarter) `left`; at x 350 `right`; x 200, y 40 (top fifth of the body) `top`; x 200, y 290 `bottom`; x 200, y 150 `tab`; `zoneBox` for `right` starts at half the width; a jsdom test of `useWorkspaceDrag` through a tiny harness: pointer-down then a move of 3 px does not start a drag and a click still fires; a move of 20 px starts one, a pointer-up over a stubbed `elementFromPoint` result calls `onDrop` with the dragged item and the expected `Dest`, and the following click is swallowed; Escape during a drag calls nothing.
- [ ] **Step 2: Run** `npx vitest run tests/workspace/dropZone.test.ts tests/ui/workspaceDrag.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `dropZone.ts`, the hook, and the wiring: `App`'s `onDrop` calls `mutateWs` with `dropItem`; a book dragged from the tree duplicates (`copy` rises); a note that is already open focuses its tab instead.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass. State plainly that pointer drag was not driven in the real window.
- [ ] **Step 5: Commit** `feat: drag notes, textbooks and tabs into panes`.

---

### Task 9: Contents in the pages rail

**Files:**
- Create: `src/ui/ContentsPanel.tsx`
- Modify: `src/ui/ContentsDrawer.tsx` (delete when unused), `src/ui/Thumbnails.tsx`, `src/ui/PdfColumn.tsx`, `src/ui/BookTabView.tsx`, `src/ui/pdfHeader.css`
- Test: `tests/ui/contentsRail.test.ts`

**Interfaces:**
- Consumes: Task 1 `setRail`; existing `ContentsDrawer` props.
- Produces: `ContentsPanel` takes the drawer's props minus `open` and `onClose` and renders the same filter, entry list, current-chapter highlight, tagged dots, and the page-offset and add-entry controls, inside the rail. `Thumbnails` gains a two-button segmented control "Pages" / "Contents" (`aria-pressed`) and shows either the thumbnail rail or `ContentsPanel`. `PdfColumn` replaces `thumbs`/`toggleThumbs`/`drawer` state with props `rail: "off" | "pages" | "toc"` and `onRail`; the strip's Contents button and the drawer are removed; the rail toggle button cycles off to the last used view and back. Clicking a contents entry jumps and keeps the rail open. The view is stored on the tab (`BookTab.rail`), replacing the global `pdfnotes.thumbs` flag.

- [ ] **Step 1: Write the failing tests**: with `rail: "toc"` the rail shows the entries and no thumbnails; with `"pages"` the reverse; pressing "Contents" calls `onRail("toc")`; clicking an entry calls `onGotoEntry` and never `onRail("off")`; the strip has no button labelled "Contents".
- [ ] **Step 2: Run** `npx vitest run tests/ui/contentsRail.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** and delete `ContentsDrawer.tsx` plus any CSS only it used.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 5: Commit** `feat: contents live in the pages rail`.

---

### Task 10: Remember and restore each notebook's workspace

**Files:**
- Modify: `src/ui/App.tsx`
- Test: `tests/workspace/restore.test.ts`

**Interfaces:**
- Consumes: Task 2 `loadWorkspace`, `saveWorkspace`, `defaultWorkspace`; Task 1 `dropMissing`.
- Produces: pure `restoreWorkspace(input: { saved: Workspace | null; open: OpenState | null; data: NotebookData; zoomPdf: number; zoomNotes: number }, id?: () => string): Workspace` in `src/workspace/persist.ts`: uses `saved` when present, else `defaultWorkspace` (with `firstBookId = data.books[0]?.id ?? null`), then `dropMissing` against the notebook's book and page ids (Review Focus 2).
- `App` behaviour: `openFolder` restores through `restoreWorkspace` (old `pdfnotes.open` is read only when no workspace is saved, and is left alone), commits live notes before switching (already done by `saveOrStop`), and loads runtimes for the restored panes' active book tabs; a debounced (300 ms) effect writes `saveWorkspace` whenever `ws` changes for the open notebook, and also on window close. Page changes while scrolling update the tab through `setPage` only when the integer page changes. `rememberOpenState` keeps being written, so downgrading never loses the old shape.

- [ ] **Step 1: Write the failing tests**: a saved workspace that mentions a deleted note and an unknown book comes back without them and without empty panes; no saved workspace plus an `OpenState` gives the default (a book pane beside a note pane); no saved workspace and no open state with one book gives a single book pane; garbage-only saved data (`null` from `loadWorkspace`) behaves like no saved workspace; a workspace whose every tab was dropped comes back as an empty workspace.
- [ ] **Step 2: Run** `npx vitest run tests/workspace/restore.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `restoreWorkspace`** and wire `App`.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 5: Commit** `feat: each notebook remembers its panes`.

---

### Task 11: Notebook manager

**Files:**
- Create: `src/ui/NotebookManager.tsx`
- Modify: `src/core/recent.ts`, `src/ui/NotebookSwitcher.tsx`, `src/ui/NotebookTree.tsx`, `src/ui/App.tsx`, `src/styles.css`
- Test: `tests/core/recent.test.ts`, `tests/ui/notebookManager.test.ts`

**Interfaces:**
- Produces, in `recent.ts`: `RecentNotebook` gains `customName?: string`; `renameNotebook(store: KeyValueStore, folder: string, name: string): void` (trims; an empty name clears `customName`; does nothing for an unknown folder); `touchRecent` keeps an existing `customName` when it refreshes an entry; `displayName(r: RecentNotebook): string` returns `customName ?? name`. The tree header, switcher and manager show `displayName`.
- Produces `NotebookManager(props: { recent: RecentNotebook[]; currentFolder: string | null; busy: boolean; onOpen(folder: string): void; onRename(folder: string, name: string): void; onRemove(folder: string): void; onNew(): void; onOpenFolder(): void; onClose(): void })`: a modal listing each notebook with its name, folder, textbook and note counts, last opened, and Open, Rename (inline field; Enter or Save commits, Escape cancels) and Remove buttons; the open notebook has no Remove; the footer has New notebook and a line saying Remove only forgets it here and the folder and its files stay. Remove asks to confirm in the same modal (no `confirm`). Rename changes the display name only, never the folder. The switcher's dropdown gets a "Manage notebooks…" item.

- [ ] **Step 1: Write the failing tests**: `renameNotebook` sets and clears `customName` and ignores unknown folders; `touchRecent` after a rename keeps the custom name and updates counts; `displayName` falls back to `name`; the manager lists every notebook, hides Remove for the current one, shows an inline field on Rename and calls `onRename` on Enter and not on Escape, requires a second click to confirm Remove then calls `onRemove`, and disables Open and New while `busy`.
- [ ] **Step 2: Run** `npx vitest run tests/core/recent.test.ts tests/ui/notebookManager.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** and wire `App` (`forgetNotebook` for Remove; refresh `recent` after each change).
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 5: Commit** `feat: notebook manager with rename and remove`.

---

### Task 12: Verify and finish

**Files:** `docs/ui-design.md` (update the layout section to the workspace), none else new.

- [ ] **Step 1: Full checks.** `npm test`, `npm run typecheck`, `npm run build`. Report real output and the test count against the 351 on `dev` before this work.
- [ ] **Step 2: Owner checklist** (list, do not assume; none of it was driven in the Tauri window unless a run actually did): drag a note and a textbook from the tree to each edge, the tab strip and an empty workspace; drag a tab to another pane and to an edge; resize bars including the smallest a pane can be; close panes down to one and then none and recover; the same textbook in two panes with different pages and a highlight showing in both; the same note dropped twice focuses it; edit two notes in two panes then close one quickly and reopen; Clip to note, Highlight quote and a chapter tag land in the "Clips go here" pane, move the chip and repeat, close every note pane and clip (message, nothing saved); quote click jumps the pane with that book; the pages rail Pages and Contents views and page-offset editing; switch notebooks and come back to the same panes; reopen an older notebook; manager Rename (display name only), Remove, New; search and the fixed Letter page still work inside panes; ruler alignment at 80, 100 and 125 % in a narrow pane.
- [ ] **Step 3: Update `docs/ui-design.md`** to describe the workspace instead of the fixed columns.
- [ ] **Step 4: Finish the branch** per the repo rules: merge the branch into `dev` with `git merge --no-ff <branch> -m "Merge <branch>: free panes workspace"`, remove the worktree folder, and ask the owner to confirm deleting the branch locally. Do not rebuild or replace `~/Applications/PDF Notes.app` without the owner's OK.
