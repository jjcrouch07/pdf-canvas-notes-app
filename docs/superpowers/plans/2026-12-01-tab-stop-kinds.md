# Tab Stop Kinds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every tab stop gets a kind (left, center, right, decimal); clicking a stop's ruler marker cycles the kind, and the text after a tab lines up on the stop by that kind.

**Architecture:** Stops stay `tabStops: number[]`. A second paragraph attribute `tabKinds` maps `String(px)` to a non-left kind. A pure module (`src/core/tabKinds.ts`) holds the kinds, the cycle order, sanitising, and the width formula. The tab layout pass in `tabNode.ts` measures the text after each tab and calls that formula. The ruler and rails read and write kinds through new/extended editor commands.

**Tech Stack:** TipTap 2 (ProseMirror), React, Vitest (jsdom), TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-01-tab-stop-kinds-design.md`

## Global Constraints

- Work in worktree `.claude/worktrees/tab-stop-kinds`, branch `feat/tab-stop-kinds` (off `dev`). A fresh worktree needs `npm ci` (about 2 s).
- Pure logic goes in `src/core/` (no DOM, no Tauri) with tests in `tests/core/`.
- Stops are unzoomed CSS px on the 12 px grid (`TAB_SNAP_PX`); default tab every 48 px (`DEFAULT_TAB_PX`); minimum tab width 4 px.
- Old notes (no `tabKinds`) load with every stop left. Output stays valid for old readers: `tabStops` unchanged, `tabKinds` written only when non-empty.
- Tab key in list items and table cells keeps its current meaning (`tabNode.ts` `Tab` shortcut returns false there). Do not touch input rules.
- No `window.alert/confirm/prompt`. Fixtures use invented numbers only; no student, staff or parent data.
- Commits: Conventional Commits, end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never commit `HANDOFF.md`. Merge to `dev` only with `--no-ff`. Do not build or install the app; do not go live.
- Verify with `npm test` and `npm run typecheck` (actual output reported).

## Review Focus

1. Decimal stop, following text has no "." (`15`): text ends at the stop (Task 1 test, Task 3 test).
2. Text wider than the room before the stop: tab collapses to 4 px, never negative, no crash (Task 1).
3. Paragraph inside a list item with a decimal stop: only the paragraph's own text is measured, never the list number; Tab still nests the item (Task 3).
4. Damaged or old data: invalid JSON in `data-tab-kinds`, unknown kind names, a kind for a stop the line does not have, a non-object value: all ignored, stop is left (Task 1, Task 2).
5. Several lines share a px stop but differ in kind: rails split at the change; the ruler shows the first selected line's kind; cycling sets all selected lines that have the stop to the same next kind (Task 2).
6. Text after the tab has several "." (`1.2.3`) or the tab is followed by another tab: first "." counts; measuring stops at the next tab (Task 3).

---

### Task 1: Pure kinds module

**Files:**
- Create: `src/core/tabKinds.ts`
- Test: `tests/core/tabKinds.test.ts`

**Interfaces:**
- Produces:
  - `type TabKind = "left" | "center" | "right" | "decimal"`; `const TAB_KINDS: readonly TabKind[]` in that order
  - `type TabKinds = Readonly<Record<string, Exclude<TabKind, "left">>>` (key is `String(px)`)
  - `const MIN_TAB_PX = 4`
  - `nextTabKind(k: TabKind): TabKind` (left→center→right→decimal→left)
  - `kindAt(kinds: TabKinds | undefined, stop: number): TabKind`
  - `parseTabKinds(raw: unknown): TabKinds` (accepts a JSON string or an object; drops anything invalid; never throws)
  - `withKind(kinds: TabKinds, stop: number, kind: TabKind): TabKinds` (left removes the key)
  - `pruneKinds(kinds: TabKinds, stops: readonly number[]): TabKinds` (drops keys for stops not in `stops`)
  - `tabWidth(kind: TabKind, x: number, stop: number, after: { width: number; beforeDecimal: number | null }): number`

- [ ] **Step 1: Write the failing tests** in `tests/core/tabKinds.test.ts`:
  - `nextTabKind` cycles `left→center→right→decimal→left`.
  - `tabWidth` with x=0, stop=100, text 30 wide, first "." after 20: left 100; center 85; right 70; decimal 80 (`stop - x - beforeDecimal`).
  - decimal with `beforeDecimal: null` and width 30: 70 (ends at stop).
  - text wider than room (x=90, stop=100, width 50, right): returns `MIN_TAB_PX`, not negative.
  - `parseTabKinds`: `'{"96":"decimal"}'` → `{ "96": "decimal" }`; `"not json"`, `'{"96":"bogus"}'`, `'["decimal"]'`, `null`, `42`, `'{"96":"left"}'` all → `{}`; an object input works too.
  - `withKind(k, 96, "left")` removes the key; `pruneKinds({ "96": "right", "144": "center" }, [96])` → `{ "96": "right" }`.
  - `kindAt(undefined, 96)` is `"left"`.

- [ ] **Step 2: Run** `npx vitest run tests/core/tabKinds.test.ts` — expect FAIL (module missing).

- [ ] **Step 3: Implement** the signatures above in `src/core/tabKinds.ts`. `tabWidth` = `max(MIN_TAB_PX, stop - x - offset)` where offset is 0 / `width/2` / `width` / `beforeDecimal ?? width` for left / center / right / decimal. Non-finite inputs return `MIN_TAB_PX`.

- [ ] **Step 4: Run** the same command — expect PASS. Run `npm run typecheck`.

- [ ] **Step 5: Commit** `feat: tab stop kinds and alignment width (pure)`.

---

### Task 2: Store kinds on paragraphs; commands, runs, toolbar state

**Files:**
- Modify: `src/editor/tabStops.ts` (attribute, commands), `src/editor/tabRuns.ts` (`TabBlock.kinds`, `TabRun.kind`, split runs on kind change), `src/editor/toolbarState.ts` (`tabKinds`)
- Test: `tests/editor/tabStops.test.ts`, `tests/editor/tabRuns.test.ts`

**Interfaces:**
- Consumes: everything from Task 1.
- Produces:
  - paragraph/heading attribute `tabKinds: TabKinds` (default `{}`); HTML `data-tab-kinds` holding JSON, rendered only when non-empty, parsed with `parseTabKinds`
  - `TabBlock` gains `kinds: TabKinds`; `TabRun` gains `kind: TabKind`
  - commands: `setTabStopKind({ stop: number; kind: TabKind })` (selected lines that have `stop`, table cells skipped like other block edits); `addTabStop(px, kind?)`; `addTabStopToBlocks({ stop, a, b, kind? })`; `resizeTabStop({ ..., kind? })` (kind applies to lines newly given the stop)
  - behaviour changes: `moveTabStopInBlocks` carries the kind to the new px; `removeTabStop` and `removeTabStopFromBlocks` drop the kind; kinds are always pruned to the line's stops when written
  - `ToolbarState.tabKinds: TabKinds`: kinds of the first selected line, pruned to the stops `selectionStops` returns

- [ ] **Step 1: Write the failing tests.**
  - tabStops: `setTabStopKind({ stop: 96, kind: "decimal" })` on a line with stop 96 → `toolbarState(e).tabKinds` equals `{ "96": "decimal" }`; setting `"left"` clears it; a stop the line lacks is ignored.
  - round trip: `e.getJSON()` → new editor keeps stops and kinds; `e.getHTML()` contains `data-tab-kinds` only when a non-left kind exists; HTML with `data-tab-kinds='garbage'` loads with kinds `{}`.
  - old note: paragraph JSON with only `tabStops: [96]` loads and `kindAt` is left.
  - move (`moveTabStopInBlocks` 96→144 on a decimal stop) → stop 144 is decimal, no key for 96; remove drops the kind.
  - `addTabStop(96, "right")` adds a right stop; `addTabStopToBlocks` with `kind`.
  - tabRuns: three consecutive lines with stop 96, kinds left/left/decimal → two runs (`kind` left over lines 0–1, decimal over line 2).
  - cycling across lines: two selected lines, stop 96, kinds left and decimal; `setTabStopKind({ stop: 96, kind: "right" })` sets both to right.

- [ ] **Step 2: Run** `npx vitest run tests/editor/tabStops.test.ts tests/editor/tabRuns.test.ts` — expect the new tests FAIL.

- [ ] **Step 3: Implement.** In `tabStops.ts` add the `tabKinds` global attribute beside `tabStops`; change the `edit` and `editBlocks` helpers so `change` returns `{ stops, kinds }`, and write both attributes (via `pruneKinds`) with `setNodeMarkup` only when either changed. In `tabRuns.ts` read `kinds` in `tabBlocks` and key run building on `(stop, kindAt(...))`. In `toolbarState.ts` add `tabKinds`.

- [ ] **Step 4: Run** the two test files, then `npm test` and `npm run typecheck` — expect all PASS (existing stop tests must be unchanged).

- [ ] **Step 5: Commit** `feat: store tab stop kinds on paragraphs`.

---

### Task 3: Lay out tabs by kind

**Files:**
- Create: `src/editor/tabMeasure.ts` (DOM helpers)
- Modify: `src/editor/tabNode.ts` (the `layout` function in the plugin view)
- Test: `tests/editor/tabMeasure.test.ts`

**Interfaces:**
- Consumes: `tabWidth`, `kindAt`, `MIN_TAB_PX` (Task 1); `tabKinds` attribute (Task 2); `nextTabStop` (existing).
- Produces:
  - `measureAfterTab(el: HTMLElement, measure: (range: Range) => number): { width: number; beforeDecimal: number | null }`: builds a Range from just after `el` to the next `.tab-char` element or the end of the enclosing paragraph/heading; `width` is `measure` of that whole range; `beforeDecimal` is `measure` of the range from the same start to just before the first "." in its text nodes, or `null` when there is no ".". Looks only at text nodes inside the same paragraph/heading element, so a list's marker is never seen. Multi-line (wrapped) text: returns `width` for the first line only, as the caller's `measure` supplies it.

- [ ] **Step 1: Write the failing tests** in `tests/editor/tabMeasure.test.ts`, building DOM by hand (`<p>1<span class="tab-char"></span>0.1111</p>`) and a fake `measure` that returns `range.toString().length * 10`:
  - `0.1111` after the tab → `{ width: 60, beforeDecimal: 10 }`.
  - `15` → `{ width: 20, beforeDecimal: null }`.
  - `1.2.3` → `beforeDecimal` is 10 (first ".").
  - text followed by another tab: measures only up to that tab (`<p>a<span.tab>12.5<span.tab>9</p>` → width 40).
  - inside `<ul><li><p>…` the "." of nothing outside the `<p>` is counted (a stray text node "3." placed in the `<li>` before the `<p>` does not change the result).
  - empty text after the tab → `{ width: 0, beforeDecimal: null }`.

- [ ] **Step 2: Run** `npx vitest run tests/editor/tabMeasure.test.ts` — expect FAIL.

- [ ] **Step 3: Implement `measureAfterTab`** in `tabMeasure.ts` (walk with a `TreeWalker` over text nodes; `Range.setStart`/`setEnd`). In `tabNode.ts` replace the width line in `layout`: read the paragraph's `tabStops` and `tabKinds` (as now, via `view.posAtDOM`), find `stop = stops.find(s => s > x) ?? next multiple of DEFAULT_TAB_PX`, and for a non-left kind set the width to `tabWidth(kind, x, stop, measureAfterTab(el, r => r.getBoundingClientRect().width / scale))`, where `scale = view.dom.getBoundingClientRect().width / view.dom.offsetWidth` (CSS zoom makes rects larger than layout px; `offsetLeft` is already unscaled). Left kind and the default-grid fallback keep the current formula. Keep the left-to-right order and the `width = 0` reset before measuring.

- [ ] **Step 4: Run** `npx vitest run tests/editor/tabMeasure.test.ts`, then `npm test` and `npm run typecheck` — expect PASS. (jsdom has no layout, so pixel widths are verified by hand in Task 5.)

- [ ] **Step 5: Commit** `feat: align text after a tab by the stop's kind`.

---

### Task 4: Ruler markers, click to cycle, rails carry the kind

**Files:**
- Modify: `src/ui/ribbon/Ruler.tsx`, `src/ui/ribbon/ribbon.css` (marker shapes), `src/ui/NotesPane.tsx` (pass kinds and handlers), `src/ui/TabRails.tsx` (pass `run.kind` to `resizeTabStop`; tag shows the kind name when not left)
- Test: `tests/ui/ruler.test.ts`

**Interfaces:**
- Consumes: `TabKind`, `TabKinds`, `nextTabKind`, `kindAt` (Task 1); `ToolbarState.tabKinds`, `setTabStopKind`, `addTabStop(px, kind?)` (Task 2).
- Produces: `Ruler` props `tabKinds?: TabKinds` and `onKind?: (px: number, kind: TabKind) => void`; `onAddTab` becomes `(px: number, kind?: TabKind) => void`. Each marker (`.mk`) gets class `k-<kind>` and an `aria-label` that names the kind. Existing props and the existing mouse-down-prevented behaviour are unchanged.

- [ ] **Step 1: Write the failing tests** in `tests/ui/ruler.test.ts`:
  - a stop at 96 with `tabKinds: { "96": "decimal" }` renders `.mk.k-decimal`; with none renders `.mk.k-left`; its `aria-label` contains "decimal".
  - pointer down then up on a marker without moving calls `onKind(96, "center")` (next after left) and does not call `onRemoveTab`.
  - dragging the marker sideways to another grid position calls `onRemoveTab(96)` then `onAddTab(144, "decimal")` (kind carried).
  - dragging it down more than 20 px still removes it and does not call `onKind`.

- [ ] **Step 2: Run** `npx vitest run tests/ui/ruler.test.ts` — expect the new tests FAIL.

- [ ] **Step 3: Implement.** In `Ruler.tsx`, `dragTab`'s pointer-up: after the remove-by-drag-down check, a pointer-up that resolves to the same stop (`to === null || to === stop`) calls `onKind?.(stop, nextTabKind(kindAt(tabKinds, stop)))`; a real move calls `onRemoveTab(stop)` then `onAddTab(to, kind)`. CSS: left marker stays the current "L"; center a stem with a bar on both sides; right the mirrored "L"; decimal a stem with a dot beside it (use `::before`/`::after`, `var(--accent)`). In `NotesPane.tsx`: `tabKinds={ui?.tabKinds}`, `onKind={(px, kind) => editor?.chain().focus().setTabStopKind({ stop: px, kind }).run()}`, `onAddTab={(px, kind) => editor?.chain().focus().addTabStop(px, kind).run()}`.

- [ ] **Step 4: Run** `npx vitest run tests/ui/ruler.test.ts`, then `npm test` and `npm run typecheck` — expect PASS.

- [ ] **Step 5: Commit** `feat: ruler shows tab stop kinds; click a marker to change it`.

---

### Task 5: Docs and full verification

**Files:**
- Modify: `docs/ui-design.md` (the notes ruler section: stops have kinds, click a marker to cycle)
- Modify: `src/editor/tabStops.ts:26` doc comment ("Left tabs only") to match

- [ ] **Step 1:** Update the two doc spots above.
- [ ] **Step 2:** Run `npm test` and `npm run typecheck`; report the real counts (baseline before this work: 702 tests).
- [ ] **Step 3:** Commit `docs: tab stop kinds`.
- [ ] **Step 4:** Hand-test checklist for the owner (`npm run tauri dev`, never an installed build): type `1111.0010111` and `0.1111` on separate lines each starting with a tab, add one stop at about 1.2 inches, click its marker three times to reach decimal and confirm both "." line up; try center and right; drag a decimal stop sideways and confirm it stays decimal; pull a stop onto several lines; put a decimal stop in a numbered-list item and confirm the number is not involved and Tab still nests; zoom the page in and out and confirm alignment holds; open an old note and confirm its stops are all left.
- [ ] **Step 5:** Finish per CLAUDE.md: merge `--no-ff` into `dev` (in the `dev-run` worktree), remove this worktree, ask before deleting branches. Do not go live.
