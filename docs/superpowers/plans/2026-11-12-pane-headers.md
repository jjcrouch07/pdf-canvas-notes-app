# Pane Headers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the notes pane a Word-style ribbon (Home, Insert, View) with a ruler, and the PDF pane a three-row viewer header (strip, navigation row, tools row) with page box, thumbnails, highlight tools and search.

**Architecture:** Editor capabilities (font, colour, strike, align, indent, undo state) are added as TipTap extensions plus a wider `toolbarState`, so the ribbon is a thin, prop-driven view over `Editor`. The PDF header is `PdfColumn` restructured into rows; tool and colour state live in `App` (which already owns selection and highlight creation). Highlights gain an optional `color`. Pure logic (colour fallback, page-input parsing, ruler geometry, search) lives in `src/core` or `src/ui/ribbon` and is unit-tested; layout and look are checked against the mockup in the real window.

**Tech Stack:** React, TypeScript, TipTap 3.33, pdf.js 6 (`pdfjs-dist`), lucide-react, vitest, Tauri 2 (Mac only).

**Spec:** `docs/superpowers/specs/2026-11-12-pane-headers-design.md`. Reference mockup (its look wins): `docs/prototypes/pane-headers.html`.

## Global Constraints

- Light theme only; use existing tokens and classes (`.btn`, `.btn.ghost`, `.btn.icon`, `.field`, `.sep`, `.tabs`, `.statusbar`, `.zoom-ctl`). No literal colours that duplicate a token.
- PDF header rows are 44 px; every control in them is 30 px; side padding 10 px; gap 6 px; all centred on one line.
- Ribbon tab row is 30 px; the ribbon is about 84 px tall; groups have a 10.5 px label underneath and a hairline between them. **Home ends at Paragraph** (no Styles gallery, no Textbook group).
- Existing saved notes and highlights must open unchanged. Highlights with no `color` read as yellow.
- In-app `Modal` instead of `alert`/`confirm`/`prompt`; any async action shows loading state and blocks double submits.
- Ribbon buttons must not steal the editor selection (`onMouseDown={(e) => e.preventDefault()}`), as the current toolbar does.
- No student, staff or parent data, and no real notebook paths, in tests, fixtures or logs (K-12 school account).
- Vitest includes only `tests/**/*.test.ts` (no `.tsx` tests). Keep `npm test`, `npm run typecheck`, `npm run build` green after every task. Baseline: 255 tests.
- Never push; never touch `main`; merge with `--no-ff` (`Merge <branch>: <what it does>`); never commit `HANDOFF.md`. Commit messages end with the `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` line.

## Review Focus

1. A notebook saved before this work (highlights without `color`, notes without `indent`, `fontFamily` or `fontSize`) loads and saves back without losing data. Tested in Tasks 1 and 2.
2. Indent pushed past either end (decrease at 0, increase at 8) clamps; inside a list it nests or lifts the item instead of shifting margins. Tab stops added twice at the same spot, off the page, or at a negative position never duplicate or break the paragraph. Tested in Tasks 2 and 4.
3. A page-box entry that is empty, `0`, past the last page, decimal, or not a number does nothing and restores the box to the current page. Tested in Task 5.
4. Search with an empty query, a regex-special query (`(`, `[`, `.*`), or a query that changes mid-run neither throws, hangs, nor reports stale hits; a match that spans two text items still gets marks, and a page with empty text items does not shift marks onto the wrong words. Tested in Tasks 7 and 8.
5. The Highlight tool or Clip with no open textbook or note does nothing harmful (no highlight created without a book; "Open or create a note first." shown for Clip). Verified in Task 5 by reading `addHighlight`'s `bookId` guard and by the manual check in Task 8.

---

## Setup (before Task 1)

- [ ] **Merge the docs branch into `dev`.** In `.claude/worktrees/dev-run` (clean apart from an untracked `HANDOFF.md`): `git merge --no-ff docs/pane-headers -m "Merge docs/pane-headers: pane headers design, mockup and plan"`.
- [ ] **Create the work branch.** From the main checkout: `git worktree add .claude/worktrees/feat-pane-headers -b feat/pane-headers dev`; `git push -u origin` is skipped (no remote). Work in that worktree: `cd .claude/worktrees/feat-pane-headers && npm install`.
- [ ] **Baseline.** Run `npm test` (expect 255 passing), `npm run typecheck`, `npm run build`.

## File Structure

| File | Responsibility |
|------|----------------|
| `src/core/types.ts`, `src/core/highlight.ts` | `HlColor`, `Highlight.color`, `HL_COLORS`, `colorOf`, `colorVar` |
| `src/editor/indent.ts` (new) | `Indent` extension: paragraph and heading indent attribute; `indentMore` / `indentLess` / `setIndent` commands |
| `src/editor/tabStops.ts` (new) | `TabStops` extension: per-paragraph tab-stop list; `addTabStop` / `removeTabStop` commands |
| `src/editor/tabNode.ts` (new) | Inline `tab` node, Tab key, `nextTabStop`, post-layout width plugin |
| `src/editor/extensions.ts`, `src/editor/toolbarState.ts` | Register new extensions (including the table nodes); widen `ToolbarState` |
| `src/editor/palette.ts` (new) | `TEXT_COLORS`, `MARK_COLORS` for the ribbon colour menus |
| `src/ui/ribbon/NotesRibbon.tsx`, `ColorMenu.tsx`, `ribbon.css` (new) | The Home / Insert / View ribbon |
| `src/ui/ribbon/rulerGeometry.ts`, `Ruler.tsx` (new) | Pure ruler maths; the ruler strip |
| `src/ui/NotesPane.tsx` | Replace the one-row toolbar with the ribbon and ruler |
| `src/core/pageInput.ts` (new) | `parsePageInput` |
| `src/ui/PdfColumn.tsx`, `src/ui/pdfHeader.css` (new) | Strip, navigation row, tools row |
| `src/ui/Thumbnails.tsx` (new) | Thumbnail rail |
| `src/core/pdfSearch.ts`, `src/ui/FindBar.tsx` (new) | Search and its shared text helpers (`pageText`, `findAll`) |
| `src/core/searchMarks.ts` (new) | Pure mapping from search hits to pieces of text-layer spans |
| `src/ui/LibraryPane.tsx` | Card colour chip and edge |
| `src/ui/App.tsx`, `src/ui/PdfPane.tsx`, `src/styles.css` | Tool and colour state, highlight colour rendering, search marks, popover guard, table styles |

---

### Task 1: Highlight colour

**Files:**
- Modify: `src/core/types.ts`, `src/core/highlight.ts`, `src/ui/PdfPane.tsx` (the `.hl` div in `PdfPage`), `src/styles.css`, `src/ui/App.tsx` (`addHighlight`)
- Test: `tests/core/highlightColor.test.ts` (new); a case in `tests/core/notebook.test.ts`

**Interfaces:**
- Produces: `type HlColor = "yellow" | "teal" | "pink"` and `Highlight.color?: HlColor` in `types.ts`; in `highlight.ts`: `const HL_COLORS: readonly HlColor[]`, `function colorOf(h: { color?: unknown }): HlColor` and `function colorVar(c: HlColor): string` (`"var(--hl)"`, `"var(--hl-teal)"`, `"var(--hl-pink)"`); `addHighlight(sel: PdfSelection, color: HlColor = "yellow"): Highlight | null` in `App.tsx`.

- [ ] **Step 1: Write the failing tests**

```ts
describe("colorOf", () => {
  it("reads yellow for a highlight saved before colours existed", () => expect(colorOf({})).toBe("yellow"));
  it("reads yellow for an unknown stored value", () => expect(colorOf({ color: "purple" })).toBe("yellow"));
  it.each(["yellow", "teal", "pink"] as const)("keeps %s", (c) => expect(colorOf({ color: c })).toBe(c));
  it("HL_COLORS lists the three swatches in order", () => expect(HL_COLORS).toEqual(["yellow", "teal", "pink"]));
  it("colorVar maps each colour to its token", () => expect(HL_COLORS.map(colorVar)).toEqual(["var(--hl)", "var(--hl-teal)", "var(--hl-pink)"]));
});
```
And in `notebook.test.ts`, next to the existing annotations-load cases (reuse that file's fake-fs helper): a saved `annotations.json` containing one highlight with `color: "teal"` and one without loads with both highlights present, the first still `teal`, and saving then reloading keeps `color` unchanged.

- [ ] **Step 2: Run** `npx vitest run tests/core/highlightColor.test.ts tests/core/notebook.test.ts`. Expected: FAIL (`colorOf` not defined).
- [ ] **Step 3: Implement** the types and `colorOf`/`HL_COLORS`. In `PdfPage` add `data-color={colorOf(h)}` to each `.hl` div. In `styles.css` add `.hl[data-color="teal"]` and `.hl[data-color="pink"]` overriding background and border-bottom with `--hl-teal` / `--hl-pink` (same `color-mix(... 55%, transparent)` as `.hl`). In `addHighlight` add the `color` param and store `color` on the new `Highlight`. The notebook loader already keeps unknown fields; do not change it unless the notebook test fails.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: highlights remember a colour (yellow, teal or pink)`.

---

### Task 2: Editor capabilities and toolbar state

**Files:**
- Modify: `package.json` (add `@tiptap/extension-text-style`, `@tiptap/extension-highlight`, `@tiptap/extension-text-align`, `@tiptap/extension-table`, all `^3.33.1`), `src/editor/extensions.ts`, `src/editor/toolbarState.ts`
- Create: `src/editor/indent.ts`, `src/editor/palette.ts`
- Test: `tests/editor/indent.test.ts`, `tests/editor/ribbonMarks.test.ts` (new); extend `tests/editor/toolbarState.test.ts`

**Interfaces:**
- Produces: `Indent` extension with commands `indentMore()` / `indentLess()`, constants `INDENT_PX = 24`, `MAX_INDENT = 8`. `noteExtensions` now also registers TextStyle (with Color, FontFamily, FontSize), Highlight (`multicolor: true`), TextAlign (`types: ["heading", "paragraph"]`, alignments left/center/right), `Indent`, and the table nodes (`Table`, `TableRow`, `TableHeader`, `TableCell` from `@tiptap/extension-table`, `resizable: false`); StarterKit's Link is configured `openOnClick: false`. `ToolbarState` also gains `inTable: boolean`. `palette.ts`: `TEXT_COLORS: readonly string[]` (6 hex values, first is the ink `#17202e`) and `MARK_COLORS: readonly string[]` (5 hex values starting `#f5c542`, `#5eead4`, `#f9a8d4`).
- `ToolbarState` gains: `strike: boolean; align: "left" | "center" | "right"; fontFamily: string | null; fontSize: number | null; color: string | null; indent: number; canUndo: boolean; canRedo: boolean`. `toolbarState(null)` and a destroyed editor still return a safe empty value (existing tests stay green).

- [ ] **Step 1: Write the failing tests**
  - `indent.test.ts`: in a paragraph, `indentMore()` three times gives indent 3 and rendered `margin-left: 72px`; a ninth call stays at 8 (`MAX_INDENT`); `indentLess()` at 0 stays 0 (Review Focus 2). In a bullet list with two items, `indentMore()` on the second nests it under the first; `indentLess()` lifts it back; the paragraph `indent` attr stays 0.
  - `ribbonMarks.test.ts`: `toggleStrike`, `setFontFamily("Georgia")`, `setFontSize("18px")`, `setColor("#b3261e")`, `toggleHighlight({ color: "#5eead4" })` and `setTextAlign("center")` each round-trip: `editor.getJSON()` re-loaded into a fresh editor gives the same JSON. A doc saved with none of these attributes (a plain paragraph, a bullet list, a quote node, a chapter-tag node) loads and `toolbarState` reports `indent: 0, align: "left", fontFamily: null, fontSize: null, color: null` (Review Focus 1).
  - `tests/editor/table.test.ts` (new): `insertTable({ rows: 3, cols: 3, withHeaderRow: true })` gives a table node with 3 rows whose first row is `tableHeader` cells; the JSON round-trips; `addRowAfter`, `addColumnAfter`, `deleteRow`, `deleteColumn`, `deleteTable` change the shape as named; `toolbarState(e).inTable` is true with the caret in a cell and false outside; a doc with no table is unchanged on load.
  - `toolbarState.test.ts`: after `toggleStrike` the state has `strike: true`; `canUndo` is false on a fresh editor and true after an edit; destroyed editor still does not throw.
- [ ] **Step 2: Run** `npx vitest run tests/editor`. Expected: FAIL.
- [ ] **Step 3: Implement.** `npm install` the three packages. `Indent`: a global attribute `indent` (default 0, `rendered` through `style` as `margin-left`) on `paragraph` and `heading`; `indentMore` / `indentLess` call `sinkListItem("listItem")` / `liftListItem("listItem")` when the selection is in a list item and otherwise clamp-adjust the attribute. Widen `toolbarState` using `editor.getAttributes("textStyle")`, `isActive({ textAlign })`, `can().undo()`. Keep the destroyed-editor guard.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: editor gains font, colour, strike, align and indent`.

---

### Task 3: Notes ribbon

**Files:**
- Create: `src/ui/ribbon/NotesRibbon.tsx`, `src/ui/ribbon/ColorMenu.tsx`, `src/ui/ribbon/ribbon.css`
- Modify: `src/ui/NotesPane.tsx`, `src/main.tsx` (import `ribbon.css`), `src/ui/App.tsx` (the `.popover, .toolbar` selection guard also matches `.ribbon`; new props below)

**Interfaces:**
- Consumes: `ToolbarState`, `TEXT_COLORS`, `MARK_COLORS` (Task 2), `Modal` (existing).
- Produces: `NotesRibbon(props: { editor: Editor | null; state: ToolbarState | undefined; disabled: boolean; ruler: boolean; onRuler: (on: boolean) => void; onZoomPreset: (z: number) => void; onInsertTag: () => void; onInsertQuote: () => void; canQuote: boolean })` (renders Home, Insert, View; owns the active-tab state and the Link `Modal`). `NotesPane` gains props `onInsertTag: () => void; onInsertQuote: () => void; canQuote: boolean`. `ColorMenu(props: { label: string; colors: readonly string[]; current: string | null; onPick: (c: string | null) => void; icon: ReactNode })`.

- [ ] **Step 1: Layout test of record.** There are no `.tsx` tests in this repo, so this task's check is `npm run typecheck`, `npm run build` and the manual comparison in Task 8. Before coding, open `docs/prototypes/pane-headers.html` and copy its Home groups (Undo, Font, Paragraph), Insert (Table, Divider, Link, Chapter tag, Highlight quote) and View (Ruler, 80 / 100 / 125 %) literally.
- [ ] **Step 2: Implement `ribbon.css`** with the mockup's `.rtabs`, `.rtab`, `.ribbon`, `.grp`, `.gl`, `.bigbtn` rules, tokens only.
- [ ] **Step 3: Implement `NotesRibbon` and `ColorMenu`.** Buttons are `.btn.ghost.icon` (28 px inside the ribbon), pressed state from `state` (`aria-pressed`), icons from `lucide-react` matching the mockup. Font family options: Atkinson Hyperlegible, Georgia, Arial, Courier New; sizes 10, 12, 14, 18, 24 (stored as `px`). Colour buttons open `ColorMenu` (swatch popover, Escape and outside click close it, "None" clears). Link opens a `Modal` with an `input` (URL) and applies `setLink` to the selection; empty selection does nothing. Divider = `setHorizontalRule`. Table inserts 3 × 3 with a header row; while `state.inTable` the Insert tab shows a second group, "Table" (add row, add column, delete row, delete column, delete table). Add table styles to `styles.css` under `.notes-editor`: `table { border-collapse: collapse; width: 100%; margin: 8px 0 }`, cells with a 1 px `--line-strong` border and `6px 8px` padding, header cells on `--chrome` with bold text, and a selected-cell tint from `--accent-tint`. Undo / redo disabled from `canUndo` / `canRedo`. Insert > Chapter tag and Highlight quote call the props; Highlight quote is disabled with a title "Select text in the PDF first" unless `canQuote`.
- [ ] **Step 4: Wire into `NotesPane`.** Replace the `div.toolbar` block and its `run`/`keep` helpers with `<NotesRibbon …/>`; remove the now-unused imports (`Bold`, `Italic`, …). The status bar and zoom stay as they are. View > zoom presets call `zoomApi.to(z)`.
- [ ] **Step 5: Wire `App`.** `onInsertTag`: take `entryChain(entries, currentPage)[0]` and the active book; if none, `say("No contents entry covers this page, so there is nothing to tag.")`; if no open note, `needNote()`; else `notesRef.current?.insertTag({ bookId, entryId, title, page })`. `onInsertQuote={() => clipToNote(selection)}`, `canQuote={!!selection}`. Add `.ribbon` to the selection-clearing guard so clicking the ribbon does not drop the PDF selection.
- [ ] **Step 6: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 7: Commit** `feat: Word-style notes ribbon with Home, Insert and View`.

---

### Task 4: Ruler and tab stops

**Files:**
- Create: `src/ui/ribbon/rulerGeometry.ts`, `src/ui/ribbon/Ruler.tsx`, `src/editor/tabStops.ts`
- Modify: `src/editor/extensions.ts`, `src/editor/toolbarState.ts` (adds `tabStops: number[]`), `src/ui/NotesPane.tsx` (render `Ruler` between the ribbon and the work area), `src/ui/ribbon/ribbon.css`
- Test: `tests/ui/rulerGeometry.test.ts`, `tests/editor/tabStops.test.ts`

**Interfaces:**
- Consumes: `INDENT_PX`, `MAX_INDENT`, `ToolbarState.indent` (Task 2); the notes zoom value (`zoomApi.shown`).
- Produces: `inchTicks(contentPx: number, pxPerInch: number): { x: number; major: boolean; label?: number }[]`; `indentToX(level: number, zoom: number): number` (= `level * INDENT_PX * zoom`); `xToIndent(x: number, zoom: number): number` (rounds to the nearest level, clamped 0 to `MAX_INDENT`); `snapTabStop(px: number, contentPx: number): number | null` (snaps to `TAB_SNAP_PX = 12`, i.e. 1/8 in at 96 dpi; `null` when below `TAB_SNAP_PX` or beyond `contentPx`). `TabStops` extension: global attribute `tabStops: number[]` (default `[]`, sorted, unique, in unzoomed px) on `paragraph` and `heading`; commands `addTabStop(px: number)` and `removeTabStop(px: number)`. `Ruler(props: { zoom: number; contentPx: number; indent: number; tabStops: number[]; disabled: boolean; onIndent: (level: number) => void; onAddTab: (px: number) => void; onRemoveTab: (px: number) => void })`. The ruler visibility flag is stored in `localStorage` key `pdfnotes.ruler` (default on) by `NotesPane`.

- [ ] **Step 1: Write the failing tests:** `xToIndent(indentToX(n, z), z) === n` for n 0 to 8 and z in 0.5, 1, 2; `xToIndent(-40, 1) === 0`; `xToIndent(9999, 1) === MAX_INDENT`; `inchTicks(576, 96)` has a major tick with `label` 1 at x 96 and minor ticks between; `inchTicks(0, 96)` returns `[]`. `snapTabStop(100, 576) === 96`; `snapTabStop(3, 576) === null`; `snapTabStop(-20, 576) === null`; `snapTabStop(9999, 576) === null`. `tabStops.test.ts` (Review Focus 2): `addTabStop(96)` twice leaves `[96]`; adding 192 then 96 stores `[96, 192]` (sorted); `removeTabStop(96)` leaves `[192]`; removing a stop that is not there changes nothing; the attribute round-trips through `getJSON`; a paragraph from an older note (no attribute) reads `[]`; `toolbarState(e).tabStops` follows the caret between two paragraphs with different stops.
- [ ] **Step 2: Run** `npx vitest run tests/ui/rulerGeometry.test.ts tests/editor/tabStops.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the geometry functions and the `TabStops` extension (commands normalise through `snapTabStop`-style rounding to the 12 px grid, dedupe and sort). In `Ruler.tsx`, draw ticks, the left-indent marker (the mockup's two triangles; moving either moves the paragraph's indent), draggable with pointer events (capture the pointer, call `onIndent` only when the snapped level changes), and one tab-stop marker (the mockup's `.mk`) per entry of `tabStops`. Clicking an empty part of the ruler calls `onAddTab` with the snapped position; double-clicking a marker, or dragging it more than 20 px above or below the ruler and releasing, calls `onRemoveTab`. Markers carry `aria-label="Tab stop at N inches"`. Positions scale with `zoom`.
- [ ] **Step 4: Wire** `Ruler` into `NotesPane`: `tabStops` from `ui.tabStops`, `onAddTab` / `onRemoveTab` call the editor commands, `contentPx` is the note page's content width in unzoomed px (page width minus its horizontal padding); `indent` from `ui.indent`, `onIndent` sets the level via a new `editor.commands` call that sets the attribute directly (add `setIndent(level: number)` to `Indent` and cover it in `tests/editor/indent.test.ts`: `setIndent(99)` gives `MAX_INDENT`). View > Ruler toggles it. When no note is open the ruler is hidden.
- [ ] **Step 5: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 6: Commit** `feat: notes ruler with a draggable indent marker and tab stops`.

---

### Task 5: PDF header, page box, tools

**Files:**
- Create: `src/core/pageInput.ts`, `src/ui/pdfHeader.css`
- Modify: `src/ui/PdfColumn.tsx`, `src/ui/App.tsx`, `src/main.tsx` (import `pdfHeader.css`)
- Test: `tests/core/pageInput.test.ts`

**Interfaces:**
- Produces: `parsePageInput(text: string, total: number): number | null` (trimmed whole number from 1 to `total`, else `null`). `PdfColumn` gains props `tool: "select" | "highlight"; color: HlColor; onTool: (t: "select" | "highlight") => void; onColor: (c: HlColor) => void; onGoto: (page: number) => void`. `App` holds `pdfTool` and `hlColor` state (with refs, like `travel`).
- Consumes: `HL_COLORS`, `colorOf` mapping to the `--hl`, `--hl-teal`, `--hl-pink` tokens (Task 1); `addHighlight(sel, color)`.

- [ ] **Step 1: Write the failing tests** (Review Focus 3): `parsePageInput("47", 612) === 47`; `" 47 "` → 47; `"1"` → 1; `"612"` → 612; `""`, `"0"`, `"613"`, `"4.5"`, `"abc"`, `"-3"`, `"1e2"` → `null`.
- [ ] **Step 2: Run** `npx vitest run tests/core/pageInput.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `parsePageInput`.
- [ ] **Step 4: Restructure `PdfColumn`** to the mockup: **strip** (filename; Contents on the right), **navigation row** (previous, page box, `/ total`, next, the printed-page pill from `labelOf(currentPage)`, spacer, Travel), **tools row** (Select and Highlight icon buttons with `aria-pressed`, `.sep`, three swatch buttons (background `colorVar(c)`) with `aria-pressed` for the current colour, spacer, Clip to note). Page box: controlled input showing `currentPage`, commits on Enter or blur through `parsePageInput`; invalid input restores the current page and does nothing else. Clicking a swatch calls `onColor` and `onTool("highlight")`. Put the row sizing in `pdfHeader.css` exactly as the mockup's "PDF header alignment" block (rows 44 px, controls 30 px, `.sep` 20 px). Remove the old `.swatches` single-swatch markup.
- [ ] **Step 5: Wire `App`.** `stableSelect`: when `pdfToolRef.current === "highlight"` and the selection is non-null, call `addHighlight(s, hlColorRef.current)` (which already returns without a highlight when no book is open) instead of showing the popover. In `select` mode behaviour is unchanged (popover with Highlight and Clip to note; its Highlight button uses `hlColorRef.current`). `onGoto={(p) => pdfRef.current?.toPage(p)}`.
- [ ] **Step 6: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 7: Commit** `feat: PDF header with page box, printed page, highlight tools and colours`.

---

### Task 6: Thumbnails

**Files:**
- Create: `src/ui/Thumbnails.tsx`
- Modify: `src/ui/PdfColumn.tsx` (toggle button at the start of the navigation row; rail beside `PdfPane`), `src/ui/pdfHeader.css`

**Interfaces:**
- Produces: `Thumbnails(props: { pdf: PDFDocumentProxy; current: number; labelOf: (page: number) => string; onGo: (page: number) => void })`. Open state is stored in `localStorage` key `pdfnotes.thumbs` (default off) inside `PdfColumn`.

- [ ] **Step 1: Implement.** Rail 104 px wide on `--chrome` with a right border, scrolling; one fixed-size placeholder button per page (72 × 94 px plus a label) so 600 pages cost almost nothing. Render a page's canvas at width 72 × devicePixelRatio only while its placeholder is within 600 px of the rail's viewport (`IntersectionObserver`), and release the canvas (`width = 0`) when far, the same pattern `PdfPage` uses. The current page has a 2 px `--accent` outline and its label bold; scroll it into view (`block: "nearest"`) when `current` changes. Clicking calls `onGo`. Each button has `aria-label="Page N"` and `aria-current` for the current one.
- [ ] **Step 2: Wire** the toggle (`aria-pressed`, `aria-label="Page thumbnails"`) and place the rail in a flex row with `PdfPane`; the PDF pane keeps its zoom behaviour.
- [ ] **Step 3: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass. Open a 600-page textbook later in Task 8 to check scrolling stays smooth.
- [ ] **Step 4: Commit** `feat: toggleable page thumbnails in the PDF pane`.

---

### Task 7: Search

**Files:**
- Create: `src/core/pdfSearch.ts`, `src/ui/FindBar.tsx`
- Modify: `src/ui/PdfColumn.tsx` (Search button in the strip, left of Contents; `search` state), `src/ui/pdfHeader.css`
- Test: `tests/core/pdfSearch.test.ts`

**Interfaces:**
- Produces, in `pdfSearch.ts`: `pageStrings(items: { str?: string }[]): string[]` (the `str` of every item that has one, empty strings included, in order); `pageText(strs: readonly string[]): string` (`strs.join(" ")`); `findAll(text: string, query: string): number[]` (start offsets of case-insensitive, plain-text, non-overlapping matches; `[]` for an empty or whitespace-only query); `interface SearchHit { page: number; index: number }` (1-based page; `index` is the hit's position within that page); `searchPdf(pdf: { numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string }[] }> }> }, query: string, opts: { signal: AbortSignal; onHit: (h: SearchHit) => void }): Promise<void>`. It resolves without error when aborted and yields to the event loop (`setTimeout 0`) every 10 pages.
- `FindBar(props: { pdf: PDFDocumentProxy; onClose: () => void; onGoto: (page: number) => void; onChange: (s: { query: string; active: SearchHit | null }) => void })`. `onChange` fires whenever the query or the current hit changes (and with `{ query: "", active: null }` on close); Task 8 consumes it.

- [ ] **Step 1: Write the failing tests** with a fake pdf (3 pages of invented sentences about photosynthesis): `"calvin"` finds hits on the right pages in order; matching is case-insensitive; two hits on one page get `index` 0 and 1; an empty or whitespace-only query reports no hits and does not read any page; `"("`, `"["` and `".*"` are matched literally and never throw (Review Focus 4); aborting after the first hit stops further `getPage` calls and reports no more hits; a query whose characters are absent from the text reports nothing. `findAll("a b a", "a")` is `[0, 4]`; `pageStrings` keeps an empty string item so offsets agree with the text layer.
- [ ] **Step 2: Run** `npx vitest run tests/core/pdfSearch.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers and `searchPdf` (`findAll` lowercases both sides and advances by `query.length` after each hit).
- [ ] **Step 4: Implement `FindBar`:** a floating bar at the top of the PDF scroll area (input, "n of m", previous, next, close). Typing starts a new search after 250 ms and aborts the previous one through its `AbortController`, so stale hits are never shown (Review Focus 4). Enter or next goes to the next hit, Shift+Enter or previous to the one before, Escape closes. Going to a hit calls `onGoto(hit.page)` and reports it through `onChange`. Show a spinner while a search is running and "No matches" when it finishes empty. The Search button toggles the bar and carries `aria-pressed`. `PdfColumn` keeps the latest `{ query, active }` in state for Task 8.
- [ ] **Step 5: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass.
- [ ] **Step 6: Commit** `feat: search a textbook from the PDF header`.

---

### Task 8: Search marks on the page

**Files:**
- Create: `src/core/searchMarks.ts`
- Modify: `src/ui/PdfPane.tsx` (`Props`, `PdfPage`), `src/ui/PdfColumn.tsx` (pass `search` down), `src/styles.css`
- Test: `tests/core/searchMarks.test.ts`

**Interfaces:**
- Consumes: `findAll`, `pageText`, `SearchHit` (Task 7); `HlRect`, `rectsFromClientRects`, `mergeRects` from `src/core/highlight.ts`.
- Produces: `interface MarkPiece { span: number; from: number; to: number }` (a piece of one text-layer span, offsets into that span's string); `locateMatches(strs: readonly string[], query: string): MarkPiece[][]` (one entry per match, in order; each match is split into one piece per span it touches; the single space the text is joined with is never part of a piece). `PdfPane` gains prop `search?: { query: string; active: SearchHit | null }`; `PdfPage` gains the same. Marks are drawn in a new `.search-layer` div beside `.hl-layer`, as `.sm` rects (`.sm.active` for the current hit).

- [ ] **Step 1: Write the failing tests** (Review Focus 4): with `strs = ["The Calvin", "cycle uses ATP"]`, `locateMatches(strs, "calvin")` is `[[{ span: 0, from: 4, to: 10 }]]`; `locateMatches(strs, "calvin cycle")` is one match with two pieces, `{span:0, from:4, to:10}` and `{span:1, from:0, to:5}`; `locateMatches(["a", "", "a"], "a")` returns two matches on spans 0 and 2 (an empty item does not shift later spans); an empty query returns `[]`; the count of matches always equals `findAll(pageText(strs), query).length`.
- [ ] **Step 2: Run** `npx vitest run tests/core/searchMarks.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `locateMatches`** by walking `strs` with a running offset (each item's length plus 1 for the join space) and slicing each match range across the spans it covers.
- [ ] **Step 4: Draw the marks in `PdfPage`.** Keep the pdf.js `TextLayer` instance it already creates (it exposes `textDivs` and `textContentItemsStr`, which line up one to one). After a render finishes, and whenever `search` changes, recompute: `locateMatches(layer.textContentItemsStr, search.query)`; for each piece make a DOM `Range` over the matching `textDivs[span]` first text node, take `getClientRects()`, convert with `rectsFromClientRects` against the page box and merge with `mergeRects`; store as state and render `.sm` divs (percent positions, `pointer-events: none`). Clear them when `search` is undefined or the query is empty, and drop stale ones while the page is being re-rendered at a new zoom. Marks belong to the page's render, never to `Highlight` data.
- [ ] **Step 5: Mark the current hit and scroll to it.** The active hit is the one whose `page` equals this page and whose `index` equals the position in the match list; give it `.active` and, when it is newly active, `scrollIntoView({ block: "center" })` on its first rect's element.
- [ ] **Step 6: Style** in `styles.css`: `.search-layer { position: absolute; inset: 0; pointer-events: none; z-index: 2 }`, `.sm` a `color-mix(in srgb, var(--accent) 28%, transparent)` fill with a 1 px `--accent` outline and 2 px radius, `.sm.active` a stronger fill (`55%`) and a 2 px outline.
- [ ] **Step 7: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass. Visual check of mark placement is in Task 10.
- [ ] **Step 8: Commit** `feat: highlight search matches on the PDF pages`.

---

### Task 9: Highlight library cards show colour

**Files:**
- Modify: `src/ui/LibraryPane.tsx` (the card's `.chip` at the line that renders `<span className="chip" aria-hidden />`), `src/styles.css`

**Interfaces:**
- Consumes: `colorOf`, `colorVar` (Task 1).

- [ ] **Step 1: Implement.** The chip's background and the card's 3 px left border both use `colorVar(colorOf(h))`; set them through a `style={{ "--card-hl": colorVar(colorOf(h)) }}` custom property on the card and have `.card .chip` and `.card` read `var(--card-hl, var(--hl))` in `styles.css`. The chip gets `title` and `aria-label` text ("Yellow highlight", "Teal highlight", "Pink highlight"). Card layout, drag and buttons do not change.
- [ ] **Step 2: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass; the existing `colorOf` tests from Task 1 already cover the mapping.
- [ ] **Step 3: Commit** `feat: library cards show their highlight colour`.

---

### Task 10: Tab key aligns to tab stops

**Files:**
- Create: `src/editor/tabNode.ts`
- Modify: `src/editor/extensions.ts`, `src/styles.css`
- Test: `tests/editor/tabNode.test.ts`

**Interfaces:**
- Consumes: the `tabStops` paragraph attribute and `TAB_SNAP_PX` (Task 4); the `Indent` attribute and `INDENT_PX` (Task 2).
- Produces: `DEFAULT_TAB_PX = 48` (0.5 in at 96 dpi); `nextTabStop(x: number, stops: readonly number[], every?: number): number` (the first stop greater than `x`; with no stop beyond `x`, the next multiple of `every` greater than `x`; positions are unzoomed px measured from the paragraph's content-box left edge); a `Tab` inline atom node (`group: "inline"`, `renderText: () => "\t"`, renders `<span class="tab-char" data-tab>`); command `insertTab()`. The node's width is set after layout by a ProseMirror plugin view (see Step 3).

- [ ] **Step 1: Write the failing tests.** `nextTabStop(0, [])` is 48; `nextTabStop(47, [])` is 48; `nextTabStop(48, [])` is 96; `nextTabStop(10, [96, 192])` is 96; `nextTabStop(96, [96, 192])` is 192; `nextTabStop(200, [96, 192])` is 240 (falls back to the 48 px grid). Editor tests: with the caret in an ordinary paragraph, `keyboardShortcut("Tab")` inserts one `tab` node and the document round-trips through `getJSON`; `getText()` shows a tab character and the word count in `toolbarState` is unchanged by it; in a bullet list item, Tab nests the item and inserts no tab node; with the caret in a table cell, Tab moves to the next cell and inserts no tab node; a note saved before this work (no tab nodes) loads unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/editor/tabNode.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `Tab` keyboard shortcut returns `false` inside a list item or table cell so their own handlers run, otherwise runs `insertTab()`. The plugin view, after every update and after notes zoom changes, measures each `.tab-char` in a `requestAnimationFrame`: the x of its left edge relative to its paragraph's content box, divided by the current notes zoom, gives `x`; set `style.width = (nextTabStop(x, stops) - x) * zoom px` where `stops` come from the paragraph's `tabStops`. Read all positions first and write all widths after, so one pass does not thrash layout. A tab that lands past the line end simply wraps with the browser's normal behaviour. Style `.tab-char { display: inline-block; min-width: 4px; }` in `styles.css`.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build`. Expected: pass. Visual alignment (text starting exactly on the ruler's stop, at several zooms and after wrapping) is checked in Task 11, because jsdom has no layout.
- [ ] **Step 5: Commit** `feat: Tab key aligns text to the ruler's tab stops`.

---

### Task 11: Verify and finish

**Files:** none new.

- [ ] **Step 1: Full checks.** `npm test` (expect more than 255 passing, none failing), `npm run typecheck`, `npm run build`. Report the real output.
- [ ] **Step 2: Compare with the mockup.** Run `npm run tauri dev` from the work worktree (if port 1420 is busy, quit the other window first). Side by side with `docs/prototypes/pane-headers.html`, confirm: row heights, 30 px controls, left and right edges aligned in all three PDF rows, ribbon groups and labels, Home ending at Paragraph, ruler. The headless-Chrome harness from the fluid-panes work is gone; WKWebView behaviour can only be confirmed by the owner, so say what was and was not checked.
- [ ] **Step 3: Owner checklist** (list, do not assume): ribbon buttons keep the selection; colour menus; Link modal; Insert > Table and its row and column buttons; Insert > Chapter tag and Highlight quote; View > Ruler, the indent marker, adding and removing a tab stop, then Tab landing text exactly on a stop at 80, 100 and 125 % and after the line wraps; page box with a textbook that has a page offset; thumbnails on a 600-page PDF; Highlight tool with each colour; library cards in all three colours; search with marks landing on the right words, a phrase that spans two lines, and the marks following a zoom change; reload and reopen an older notebook.
- [ ] **Step 4: Finish the branch** per the repo rules: merge `feat/pane-headers` into `dev` with `git merge --no-ff feat/pane-headers -m "Merge feat/pane-headers: Word-style notes ribbon and PDF viewer header"`, remove the worktree folder, rebuild if the app loads from a build output, and ask the owner to confirm deleting `feat/pane-headers` locally (no remote). Do not rebuild or replace `~/Applications/PDF Notes.app` without the owner's OK.
