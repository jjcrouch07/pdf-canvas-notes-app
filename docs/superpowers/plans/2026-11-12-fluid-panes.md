# Fluid Panes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the four fixed grid columns with resizable cards, pinnable/collapsible side bars, and independent PDF and notes zoom, matching the approved prototype.

**Architecture:** Pure, unit-tested logic lives in `src/layout/` (spring and snap math, an imperative animator, saved-layout parsing and clamping, zoom math, pointer helpers). A `PaneShell` React component in `src/ui/panes/` owns the cards, drag handles and side bars; during a drag or animation it writes styles straight to element refs (no React state per frame) and commits to React state, and to `localStorage`, only when a gesture ends. `App.tsx` swaps its `.app` grid for `PaneShell`; zoom moves out of `PdfColumn` state into the saved layout.

**Tech Stack:** Tauri 2, React 19, TypeScript, Vite, vitest (jsdom, `tests/**/*.test.ts` only), TipTap, pdfjs-dist, lucide-react. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-12-fluid-panes-design.md`. Reference implementation: `docs/prototypes/fluid-panes.html` (read its `tick()`, `soft()`, `rubber()`, `applySide()`, `dragSide()`, `grab()` and pointermove auto-close handler; where this plan and the prototype differ on a number, the prototype wins).

## Global Constraints

- Sizes in px: strip 40; notebook bar open 220 (min 170, max 360); highlights open 290 (min 170, max 460); PDF default 380, min 240; notes min 260; gaps 8; window padding 8; app minimum about 640.
- Release rule (side bars): `projected = w + v * 0.099` (v px/s); under 120 collapses to 40, otherwise rests at `clamp(w, 170, max)`. Spring: critically damped, response 0.34 s, real frame time (clamped to 1/30 s), two sub-steps per frame.
- Floating bar closes 350 ms after the pointer has been outside it (6 px margin) and its strip; also on outside pointer-down, Esc, picking a tree item. Nothing opens on hover. Keyboard actions (`[`, `]`, Esc, arrow nudges 16 px / 48 px with Shift) are instant.
- Zoom: PDF steps 25, 33, 50, 60, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400 percent, clamped 25 to 400; 100% = one PDF point per CSS px. Notes clamped 60 to 220, `Fit` = 100%. Zoom never changes on pane resize.
- Saved under new `localStorage` key `pdfnotes.layout`, read defensively, clamped on load and on every window resize (notes absorbs; PDF shrinks only when notes would fall under 260).
- Visual values: 12 px window radius, 10 px card radius, headers 40, toolbars 48, strips 26, grab zone 18, grip 4x44 (72 and teal while dragging), floating shadow `0 18px 40px rgba(23,32,46,.22), 0 2px 6px rgba(23,32,46,.12)`, pin icon 18 px in a 28 px button. Use existing tokens in `src/styles.css`; icons from `lucide-react`.
- Owner rules: no native dialogs, visible focus rings, respect `prefers-reduced-motion` (release settles instantly; dragging stays 1:1). Mac only; no new Rust.
- Git: work in a new worktree off `dev`; merge `--no-ff`; never push, never touch `main`; never commit `HANDOFF.md`.

## Review Focus

Inputs and conditions the spec implies but does not spell out, most likely to bite first:

1. Corrupt, missing or out-of-range saved layout (non-JSON, wrong types, NaN, negative, absurd widths): load defaults or clamp, never throw (Task 3).
2. Window smaller than the saved widths, including after a display change: clamp, notes absorbs, bars keep their pinned state (Task 3).
3. Flick edge cases: zero, negative and enormous velocity; release exactly at the 120 threshold; releasing below the 40 px strip width (Task 1).
4. Interruption: grabbing a bar mid-spring, or retargeting a spring mid-flight, must not jump or lose velocity (Task 2).
5. Zoom extremes and bad input: at limits, `Fit` with zero or NaN widths, wheel deltas of 0 (Task 4); a notebook with no textbook, or no notebook, with a bar floating or a modal open (Tasks 5 to 7, manual check).

---

### Task 1: Motion math

**Files:**
- Create: `src/layout/constants.ts`, `src/layout/motion.ts`
- Test: `tests/layout/motion.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `constants.ts` exports every size and timing in Global Constraints as named constants: `RAIL, MIN_OPEN, TREE_DEFAULT, TREE_MAX, HL_DEFAULT, HL_MAX, PDF_DEFAULT, PDF_MIN, NOTES_MIN, GAP, WINDOW_PAD, COLLAPSE_BELOW (120), PROJECTION (0.099), CLOSE_MS (350), SPRING_RESPONSE (0.34)`. `motion.ts` exports `interface Spring { x: number; v: number; t: number }`, `springStep(s: Spring, dt: number, response?: number): Spring`, `isSettled(s: Spring, tol: number, speed: number): boolean`, `rubberBand(over: number, dimension?: number): number`, `softClamp(w: number, lo: number, hi: number): number`, `restingWidth(w: number, v: number, max: number): number`.

- [ ] **Step 1: Write the failing tests** in `tests/layout/motion.test.ts`: `springStep converges to target without overshoot` (critically damped: from x=0,t=100 over 120 frames of 1/60 s, x never exceeds 100 and ends within 0.3); `springStep carries initial velocity` (v=+500 reaches further in the first frame than v=0); `springStep is stable on a long frame` (dt=1 clamps to 1/30, finite result); `softClamp is identity inside the limits and resists outside` (value past `hi` is above `hi` but less than the raw overshoot); `restingWidth collapses under 120` (w=100, v=0 gives 40); `restingWidth flick shuts` (w=300, v=-2000 gives 40); `restingWidth flick open keeps width` (w=100, v=+2000, max=360 gives 170 or more); `restingWidth clamps to max` (w=500, v=0, max=360 gives 360); `restingWidth at the threshold` (w + v*0.099 exactly 120 stays open at 170); `restingWidth below the strip` (w=10 gives 40).
- [ ] **Step 2: Run** `npx vitest run tests/layout/motion.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** both files. Spring: semi-implicit Euler, `k = (2π/response)²`, `c = 2√k`, dt clamped to 1/30, two sub-steps (mirror the prototype's `tick()` inner loop). `rubberBand`: the prototype's `rubber()`. `softClamp`: the prototype's `soft()`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Also `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: add pane motion math`.

### Task 2: Animator

**Files:**
- Create: `src/layout/animator.ts`
- Test: `tests/layout/animator.test.ts`

**Interfaces:**
- Consumes: `Spring`, `springStep`, `isSettled`, `SPRING_RESPONSE` from Task 1.
- Produces: `type AnimKey = "tree" | "hl" | "pdf" | "treePeek" | "hlPeek" | "zoomPdf" | "zoomNotes"`; `class Animator { constructor(opts: { onFrame: () => void; reduceMotion: () => boolean; schedule?: (cb: (ts: number) => void) => number; cancel?: (id: number) => void }); constructor sets initial values via set(); get(key: AnimKey): number; velocity(key: AnimKey): number; target(key: AnimKey): number; set(key, x: number): void  /* direct write, cancels motion, zero velocity */; go(key, target: number, velocity?: number, instant?: boolean): void; stop(key): void; dispose(): void }`. `onFrame` fires after every value change (direct sets included).

- [ ] **Step 1: Write failing tests** (inject a manual `schedule` that queues callbacks and a helper that advances N frames of 16.7 ms): `go animates to target and settles exactly`; `instant jumps and fires onFrame once`; `reduceMotion true behaves as instant`; `set cancels a running animation`; `retargeting mid-flight keeps velocity` (go to 100, advance 5 frames, go to 0 without velocity argument: first frame after still moves toward 100, not a jump); `go with seeded velocity starts moving at that velocity`; `settled keys stop scheduling frames` (no callbacks queued after settle); `dispose cancels pending frame`.
- [ ] **Step 2: Run** `npx vitest run tests/layout/animator.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `Animator`: one shared frame loop over live keys; settle tolerance 0.3 px and 8 px/s for widths, 0.002 and 0.05 for the three unit-less keys (`treePeek`, `hlPeek`, zoom keys), exactly as the prototype's `tick()`; frame time from the timestamps, first frame assumes 1/60.
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: add pane animator`.

### Task 3: Saved layout

**Files:**
- Create: `src/layout/layoutState.ts`
- Test: `tests/layout/layoutState.test.ts`

**Interfaces:**
- Consumes: constants (Task 1); `KeyValueStore` from `src/core/recent.ts`.
- Produces: `interface BarLayout { pinned: boolean; width: number }`; `interface PaneLayout { tree: BarLayout; hl: BarLayout; pdfWidth: number; zoomPdf: number; zoomNotes: number }`; `const LAYOUT_KEY = "pdfnotes.layout"`; `const DEFAULT_LAYOUT: PaneLayout`; `parseLayout(raw: unknown): PaneLayout`; `clampLayout(l: PaneLayout, containerWidth: number): PaneLayout`; `loadLayout(store: KeyValueStore): PaneLayout`; `saveLayout(store: KeyValueStore, l: PaneLayout): void`. Defaults: both bars pinned, widths 220 and 290, `pdfWidth` 380, `zoomPdf` 0 (a sentinel meaning "fit once on first display", applied by Task 8; `parseLayout` accepts 0 for this field only, otherwise values must be within the zoom limits), `zoomNotes` 1.

- [ ] **Step 1: Write failing tests** with a `Map`-backed store: `loadLayout returns defaults when nothing is saved`; `round-trips a layout`; `survives non-JSON and wrong shapes` (`"{"`, `"null"`, `"[]"`, `{"tree":5}`); `drops NaN, Infinity, negative and string widths per field and keeps valid siblings`; `clampLayout raises widths to minimums and lowers to maximums` (bar 5000 gives 360 / 460; pdf 1 gives 240); `clampLayout in a narrow window shrinks the PDF but never below 240` (container 700, both bars pinned at 220/290); `clampLayout leaves pinned flags alone`; `clampLayout counts an unpinned bar as 40` (container 1000, tree unpinned: PDF max = 1000 − 16 − 40 − 290 − 24 − 260); `parseLayout keeps zoomPdf 0 but rejects 0 for zoomNotes`; `saveLayout swallows a throwing store`.
- [ ] **Step 2: Run** `npx vitest run tests/layout/layoutState.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** PDF max = `container − 2*WINDOW_PAD − slot(tree) − slot(hl) − 3*GAP − NOTES_MIN`, floored at `PDF_MIN`, where `slot(bar)` is `bar.width` if pinned else `RAIL`. Zoom values: finite and within the Task 4 limits (inline the two limit pairs as constants here; Task 4 imports them from this file's neighbour `constants.ts`, so add `PDF_ZOOM_MIN/MAX`, `NOTES_ZOOM_MIN/MAX` to `constants.ts` in this task).
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: add saved pane layout`.

### Task 4: Zoom and pointer helpers

**Files:**
- Create: `src/layout/zoom.ts`, `src/layout/pointer.ts`
- Test: `tests/layout/zoom.test.ts`, `tests/layout/pointer.test.ts`

**Interfaces:**
- Consumes: zoom limits from `constants.ts` (Task 3).
- Produces: `ZOOM_STEPS: readonly number[]`; `stepZoom(z: number, dir: 1 | -1, limits: readonly [number, number]): number`; `wheelZoom(z: number, deltaY: number, limits): number` (exponential, `z * exp(-deltaY * 0.01)`, clamped); `fitZoom(availableWidth: number, pageWidth: number, limits): number` (returns the lower limit's clamp of the ratio; returns 1 clamped if either input is not a positive finite number); `formatZoom(z: number): string` (`"60%"`). `pointer.ts`: `interface RectLike { left: number; right: number; top: number; bottom: number }`; `pointInside(x: number, y: number, r: RectLike, margin: number): boolean`; `isTypingTarget(t: EventTarget | null): boolean` (true for inputs, textareas, selects, contenteditable); `nudge(width: number, key: string, shift: boolean): number | null` (`ArrowLeft`/`ArrowRight` give ±16, ±48 with shift as a signed delta added by the caller; other keys return null).

- [ ] **Step 1: Write failing tests**: `stepZoom from 60 goes to 75 and back to 50`; `stepZoom stops at both limits` (at 4 going up returns 4; at 0.25 going down returns 0.25; works for the notes limits 0.6 and 2.2 when the current value is between steps, e.g. 0.65 up gives 0.75, down gives 0.6); `wheelZoom zero delta is identity`; `wheelZoom clamps`; `fitZoom basic ratio` (352 / 600); `fitZoom guards zero, negative, NaN and Infinity`; `formatZoom rounds`; `pointInside honours the margin`; `isTypingTarget` for an input, a contenteditable div, a button (false), null (false); `nudge` for both arrows, with shift, and `Enter` returning null.
- [ ] **Step 2: Run** `npx vitest run tests/layout/zoom.test.ts tests/layout/pointer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both files to those signatures.
- [ ] **Step 4: Run** the tests; `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add zoom and pointer helpers`.

### Task 5: PaneShell with cards and the PDF/notes handle

**Files:**
- Create: `src/ui/panes/PaneShell.tsx`, `src/ui/panes/ResizeHandle.tsx`, `src/ui/panes/panes.css`
- Modify: `src/ui/App.tsx` (the `.app` wrapper and the `session`/`!session` branches around lines 553 to 677), `src/styles.css` (remove `.app` grid and `min-width: 1280px`; make `.col` borderless inside the shell)
- Test: none new (pure logic is covered); verification below.

**Interfaces:**
- Consumes: `Animator` (Task 2), `PaneLayout` helpers (Task 3), constants.
- Produces: `interface BarSlot { pin: ReactNode }`; `interface PaneShellProps { layout: PaneLayout; onLayoutChange: (l: PaneLayout) => void; tree: (bar: BarSlot) => ReactNode; hl?: (bar: BarSlot) => ReactNode; pdf?: ReactNode; notes?: ReactNode; welcome?: ReactNode; treeLabel: string; hlCount?: number }`; `function PaneShell(props: PaneShellProps): JSX.Element`; `ResizeHandle` props `{ orientation: "vertical"; label: string; onPointerDown…}` as needed; context hook `usePaneShell(): { closeFloating(side: "tree" | "hl"): void }` (stub until Task 6). When `welcome` is set, only the notebook bar and the welcome card are shown, and the welcome card fills the remaining width.

- [ ] **Step 1: Build the shell.** Four `div.pane-card` slots in a flex row with 8 px gaps (window padding 8, radius 12), a handle between each pair. Layout writes go through one `Animator` owned by the shell (created once, disposed on unmount); `onFrame` writes `flex-basis` of the PDF card and the two bar widths directly on refs. In this task the bars render as plain docked cards at their saved widths (strips come in Task 6) and only the PDF/notes handle works: `grab` pattern from the prototype (pointer capture, 1:1 width via `animator.set("pdf", softClamp(...))`, no momentum, on release spring back inside limits if past a limit, then `onLayoutChange` with the new `pdfWidth`). Handle: 8 px gap, 18 px grab zone, focus-visible grip, `role="separator"`, `aria-orientation="vertical"`, arrow nudges via `nudge()` (instant), double-click toggles PDF width between 380 and 640 (animated). `document.body` gets class `dragging` during a drag (col-resize cursor, no text selection).
- [ ] **Step 2: Wire `App.tsx`.** Load layout once with `loadLayout(store())`; keep it in React state; pass `onLayoutChange` that updates state and calls `saveLayout`. Render `<PaneShell …>` in place of `<div className="app">`, passing the existing `NotebookTree`, `PdfColumn` (or the "Add a textbook" welcome card), notes cell, and `LibraryPane` as slots; when `!session` pass the existing welcome `<main>` as `welcome`. Keep `aria-busy`, the popover, backdrop, toast and modals outside the shell as they are.
- [ ] **Step 3: Verify.** `npm run typecheck`, `npm test` (existing 159 plus new tests pass), `npm run build`. Then run the real window: `npm run tauri dev` from the worktree (quit any other dev window first; port 1420), open a notebook, drag the PDF/notes handle both ways. Expected: panes follow the pointer with no lag, PDF stops at 240 and notes at 260, no console errors, welcome screen still fills the space when no notebook is open.
- [ ] **Step 4: Commit** `feat: card layout with draggable PDF and notes handle`.

### Task 6: Side bars (pin, strip, floating)

**Files:**
- Create: `src/ui/panes/SideBar.tsx`
- Modify: `src/ui/panes/PaneShell.tsx`, `src/ui/panes/panes.css`, `src/ui/NotebookTree.tsx` (accept `pin: ReactNode`, render it first in the header `.strip`), `src/ui/LibraryPane.tsx` (accept `pin: ReactNode`, render it last in its header; header order: title, count, spacer, pin)
- Test: none new; verification below.

**Interfaces:**
- Consumes: Task 5 shell, `Animator`, `restingWidth`, `softClamp`, `pointInside`, `CLOSE_MS`, `RAIL`.
- Produces: `SideBar` renders, for one side (`"tree" | "hl"`), the 40 px strip card, the full bar card (absolutely positioned, moved with `transform`, crossfaded with the strip over 50 px of revealed width, `inert` and `visibility: hidden` when hidden, `pointer-events: none` while closing), the pin button (`Pin` icon, `aria-pressed`, tooltips from the spec) and the handle. Shell animator keys used: `"tree"`, `"hl"` (slot width, 40 to open width), `"treePeek"`, `"hlPeek"` (0 to 1). `usePaneShell().closeFloating(side)` now works.

- [ ] **Step 1: Implement the three states** per spec: pinned (slot width = open width; pin highlighted; click unpins: animate slot to 40, peek 0); collapsed (strip only; click anywhere on it floats the bar: peek 1; strip shows the sidebar icon button, vertical label `treeLabel` or "Highlights" plus a count badge from `hlCount`); floating (full bar over the neighbour with the floating shadow; its pin click pins: animate slot to open width, peek 0). Revealed width `r = max(slot, 40 + peek*(open − 40))`; bar `transform: translate3d(dir*(r − open), 0, 0)`, opacity `clamp((r − 40)/50)`.
- [ ] **Step 2: Implement the side handle** (left bar's handle sits right of its slot, highlights' handle left of its slot): 1:1 drag with `softClamp(w, RAIL, max)` floored at 40, remembers the open width whenever `w >= 170`, release hands `restingWidth(w, v, max)` and the release velocity to `animator.go`; velocity from the last ~90 ms of pointer samples. Grabbing mid-spring stops that key first. Double-click toggles pinned and collapsed (animated). Arrow nudges instant.
- [ ] **Step 3: Implement auto-close** with a document `pointermove` check using `pointInside` against the floating bar (6 px margin) and its strip (0): start a `CLOSE_MS` timer when outside and none is pending, clear it when inside; closes on outside `pointerdown`, on Esc (instant), and when a tree row is chosen. Never open on hover. A drag that starts inside the bar and ends outside must not close it while the button is held; while any modal (`.backdrop` present) is open, skip pointer-out closing.
- [ ] **Step 4: Verify** `npm run typecheck`, `npm test`, `npm run build`. In the real window: pin and unpin both bars; click a strip, move away, wait about 0.35 s (closes); pin from floating (docks); flick a bar shut and drag one slowly to 200 px (stays); try to drag narrower than the strip (cannot); interrupt a settling bar by grabbing it. Expected: matches the prototype's feel; nothing opens on hover; no console errors.
- [ ] **Step 5: Commit** `feat: pinnable collapsible side bars`.

### Task 7: Persistence, window resize, shortcuts, drawer

**Files:**
- Modify: `src/ui/panes/PaneShell.tsx`, `src/ui/PdfColumn.tsx` (open-drawer handler calls `usePaneShell().closeFloating("tree")`)
- Test: `tests/layout/layoutState.test.ts` (extend only if a gap appears)

**Interfaces:**
- Consumes: `clampLayout`, `isTypingTarget`, Task 6 side bars.
- Produces: shell commits `PaneLayout` through `onLayoutChange` on every gesture end and every pin change (never per frame); `window` `resize` re-clamps with `clampLayout(layout, shell.clientWidth)` and animates nothing; global `keydown`: `[` and `]` toggle the left and right bar instantly, ignored when `isTypingTarget(e.target)` or a modifier is held; Esc closes floating bars.

- [ ] **Step 1: Wire commits and resize**; on mount clamp the loaded layout once.
- [ ] **Step 2: Wire `[`, `]`, Esc** per Global Constraints; opening the Contents drawer closes a floating left bar; the drawer stays inside the PDF card with the floating bar drawn above it.
- [ ] **Step 3: Verify** `npm run typecheck`, `npm test`. In the real window: pin states, widths and PDF width survive quitting and relaunching; shrinking the window keeps the PDF at 240 or more and lets notes absorb; `[`/`]` do nothing while typing in a note, work otherwise; a floating bar stays open while a modal is up.
- [ ] **Step 4: Commit** `feat: remember pane layout, clamp on resize, add shortcuts`.

### Task 8: Independent zoom

**Files:**
- Create: `src/ui/panes/ZoomControl.tsx`
- Modify: `src/ui/PdfColumn.tsx` (drop `ZOOMS`/`zi` state and the `posbar`; bottom strip becomes page position left, `ZoomControl` right; no file name in the bottom strip), `src/ui/PdfPane.tsx`, `src/ui/NotesPane.tsx`, `src/ui/App.tsx`, `src/styles.css`
- Test: none new (math is covered in Task 4).

**Interfaces:**
- Consumes: `stepZoom`, `wheelZoom`, `fitZoom`, `formatZoom`, limits, `Animator` keys `zoomPdf`/`zoomNotes` (animated for buttons and `Fit`, direct for wheel).
- Produces: `ZoomControl` props `{ label: string; value: number; onStep: (dir: 1 | -1) => void; onFit: () => void }` rendering `−`, mono percentage (min width 44), `+`, `Fit` as flat 22 px buttons. `PdfPane` prop `zoom` now means absolute scale (1 = 100%); it renders each page at `baseWidth * zoom` where `baseWidth` is page 1's scale-1 width (set alongside the existing `ratio` state), no longer measures the container width, and gains `fit(): number` on `PdfPaneHandle` returning `fitZoom(scroller.clientWidth − 32, baseWidth, limits)`. Ctrl/Cmd+wheel on the PDF scroller applies a live CSS transform to the pages container and commits the zoom (re-render) after 150 ms of no wheel events; the text layer and highlight overlays stay aligned because they re-render at the committed scale. Notes zoom sets CSS `zoom` on `.notes-page` only. Both zoom values live in `PaneLayout` (`zoomPdf`, `zoomNotes`) and are saved with it; a saved `zoomPdf` of 0 means "fit once on first display".

- [ ] **Step 1: Build `ZoomControl`** and place it in both bottom strips; PDF strip shows the existing page-position text (`Page {label} · file page {n} of {total}`) on the left.
- [ ] **Step 2: Rework `PdfPane` sizing** as above and delete the `ResizeObserver` width measure; keep `startPage` restore working (it keys off `width`, so key it off `baseWidth` becoming known).
- [ ] **Step 3: Wire buttons, `Fit`, wheel zoom, notes zoom and persistence** through `App.tsx` and the animator.
- [ ] **Step 4: Verify** `npm run typecheck`, `npm test`, `npm run build`. In the real window: zoom the PDF to 150%, widen and narrow its pane (zoom unchanged, page scrolls sideways when wider than the pane, centres when narrower); `Fit` fills the pane width; Ctrl+scroll zooms smoothly and sharpens on settle; highlight rectangles and text selection still line up at 60%, 100% and 200%; notes zoom scales note text only; limits hold (25 to 400, 60 to 220); relaunch restores both.
- [ ] **Step 5: Commit** `feat: independent PDF and notes zoom`.

### Task 9: Exact appearance, motion preferences, acceptance

**Files:**
- Modify: `src/ui/panes/panes.css`, `src/styles.css`, `src/ui/NotebookTree.tsx`, `src/ui/LibraryPane.tsx`, `src/ui/PdfColumn.tsx`, `src/ui/NotesPane.tsx` (markup and CSS only)
- Test: none.

- [ ] **Step 1: Match the spec's "Exact appearance" section** against `docs/prototypes/fluid-panes.html` side by side (open the prototype in a browser): window and card radii, header, toolbar and strip heights, strip contents and vertical labels, badge, pin button size and states, tooltips, floating shadow, handle grip, zoom control. Keep the controls the prototype omits (`New note`, `Add textbook`, `Travel`, notes ribbon and ruler, library sort and colour filters) in place.
- [ ] **Step 2: Reduced motion.** With `prefers-reduced-motion: reduce`, release and zoom button changes settle instantly (the animator's `reduceMotion` option reads `matchMedia`), the floating bar's slide becomes a short opacity change, dragging stays 1:1.
- [ ] **Step 3: Acceptance run** in the real window against the spec's six acceptance checks; record the result of each in the task's commit message body.
- [ ] **Step 4: Full verification** `npm test`, `npm run typecheck`, `npm run build`; expected: all pass, no console errors. Update `docs/ui-design.md` (screen model, columns table, "narrow-window layout" under Not designed yet) to point to the fluid-panes spec.
- [ ] **Step 5: Commit** `feat: match fluid panes design exactly`, then finish the branch per the owner's rules (merge `--no-ff` into `dev`, remove the worktree, ask before deleting the branch).
