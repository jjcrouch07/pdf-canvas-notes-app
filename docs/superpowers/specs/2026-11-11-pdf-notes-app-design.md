# PDF Notes App: Design

Date: 2026-11-11. Status: draft for owner approval.

Amended 2026-11-11 to match the owner's decisions in `docs/ui-design.md`: a notebook holds
several textbooks, notes are the owner's own sections and pages, free text boxes and ink are in,
`@` tags a chapter, and the layout is four columns. Amended items are marked **(amended)**.
Designer calls inside them still need confirming.

## Intent and why

A Mac-only desktop app for taking typed notes on a PDF textbook and studying from it.
It replaces the Obsidian plugin at `~/dev/Coding/Personal/obsidian-pdf-canvas-notes`
(read-only reference; do not modify it).

The owner is leaving Obsidian because Canvas cards were embedded markdown editors with a
read/write mode toggle. That seam was the main complaint, and the plugin depended on a lot of
private Obsidian DOM that could not be removed. The new app must have **no read/write
modes anywhere**: whatever you see is editable.

Primary use: lecture notes across a whole chapter, taken beside the textbook PDF, plus
flashcard study tied to the book.

## Goals

- PDF on one side, WYSIWYG notes on the other. Notes are always editable, including
  free-positioned text boxes and pen ink. **(amended)**
- Persistent highlights, kept in their own **Highlights library**, separate from the notes.
- Bring highlights into notes on demand, with a `p.N` pill that jumps back to the page, and a
  jump from the highlight forward to its place in the notes.
- Notes are the owner's own sections and pages. Typing `@` tags a chapter from the textbook's
  table of contents; a tag covers everything below it until the next tag. **(amended)**
- **Printed page numbers** everywhere: `p.1` is the page that says 1, with front matter
  (preface, roman-numeral pages) excluded from the count.
- A TOC viewer.
- Sticky notes: typed notes pinned to a spot on a PDF page.
- A "travel" tool: with it on, clicking a spot on the PDF jumps to the matching place in the
  notes.
- Flashcards with Quizlet-style study, linked to the book, with a chapter on each card.
- Storage the owner can read without the app: one folder per notebook.

## Non-goals

- No infinite pan/zoom canvas or React Flow in this version. Free-positioned text boxes and
  pen ink on a note page are in scope. **(amended)** A pan/zoom view may come back later as an
  optional view; the data model must not block that.
- No sync, accounts, or network features.
- Not cross-platform. macOS only.
- Not a port of the Obsidian UI. Reuse tested logic, rewrite every screen.
- No spaced-repetition scheduling (the plugin deliberately has none).

## Anti-goals (a failure even if it technically works)

- Any view that needs a mode toggle before you can type.
- Notes that go stale because the same text was copied in two places. Notes reference
  highlights; they do not own copies that can drift.
- Asking the user to decide "where does this go?" before typing.
- A flashcard UI as clunky as the plugin's.

## Constraints and decisions

Decided by the owner:

- **Stack (firm):** Tauri 2 + TypeScript + PDF.js + TipTap (ProseMirror). The canvas was
  dropped, so React Flow is no longer a candidate. Not up for re-evaluation in the spike.
- **No migration.** Existing plugin highlights, notes and decks do not carry over. The new
  storage format is designed freely; no importer.
- **Layout (amended):** four columns: notebook tree, PDF, notes, Highlights library (on the
  right). No app-wide header; each pane has its own chrome. Details in `docs/ui-design.md`.
- **Highlights:** selecting text makes a highlight that persists. It never copies anything
  into the notes by itself.
- **Getting a highlight into notes (amended):** drag from the library; **Add to note** on a
  library card; select in the PDF and choose **Clip to note** (insert at cursor). It lands as a
  quote with a `p.N` pill. `@` is not used for highlights.
- **Free-typed notes carry no PDF link.** Only inserted highlights, sticky notes and `@`
  chapter tags carry one. **(amended)**
- **Notebook and notes structure (amended).** A notebook holds several textbooks plus the
  owner's own note sections and pages. Chapters are not documents; they are tags. Typing `@`
  opens a menu of the open textbook's contents entries, filtered as you type. Enter inserts a
  chapter chip (for example `@4 Receptor kinases`, with its page) that jumps to that chapter in
  the PDF. A tag covers everything below it on the page until the next tag.
- **Travel (amended):** clicking a PDF page resolves the page to its chapter via the TOC, then
  scrolls to the note text tagged with that chapter. If a note linked to that spot or page
  exists, scroll to it instead.
- **Flashcards:** keep decks, books bound to decks, cloze generation, progress as checks minus
  crosses (mastered at net two; a wrong answer sends it back), review, and browse with filters.
  Add a chapter to each card. Redesign the UI.
- **Storage (amended):** one folder per notebook containing its textbook PDFs, `notes.json`
  (sections, pages, boxes, ink), `annotations.json` and `decks.json`. Exact schema is the
  builder's.
- **Markdown export** of notes (and cards).
- **No GitHub for now.** Git is local only. "Go live" means building a local macOS `.app`;
  nothing is pushed or deployed.

Calls made by the designer (not the owner; confirm on review):

- Highlights and sticky notes live in a separate `annotations.json` in the notebook folder.
- Sticky notes appear in the Highlights library next to highlights and can be inserted into
  notes the same way.
- Page-number mapping: read the PDF's page labels first; fall back to a manual "PDF page N is
  printed page 1" setting; the manual setting always wins when present.
- Markdown export is one `.md` file per note page, one per deck for cards. **(amended)** How
  free boxes and ink export is open.
- Travel is a toggle in the toolbar (a tool state, not a read/write mode).
- **Contents entries in the `@` menu (amended):** the menu lists every entry in the PDF's
  outline, chapters and sections, with page numbers. Start from the plugin's `toc-sections.ts`
  behavior for reading the outline. A PDF with no usable outline gets an empty menu plus
  manual chapter creation (a title and a start page).
- **Travel with no tag (amended):** if no note is tagged for the chapter, travel says so and
  offers to add a tag. It does not guess.
- **Inserted highlight lifecycle:** the note page stores the highlight id and a cached copy of
  the quote text, so notes survive. Delete a highlight and the quote stays as plain text with
  the link removed, notes intact (the plugin's existing behavior). Recolouring changes nothing
  in the notes. The reverse jump (highlight to notes) scans the notebook's note pages for the
  id, current page first (amended); if a highlight was inserted more than once, jump to the
  first and cycle on repeat.
- **Spike highlight scope:** single-page selections, one colour, no categories. Multiple
  colours (the plugin has six) and cross-page selections come after the spike.
- **Free boxes and ink (amended):** on a note page, a box is a movable, resizable block of
  rich text, and ink is freehand strokes drawn with the Pen tool. Select, Box and Pen are tool
  states, not read/write modes. Which phase they ship in is open; proposed Phase 2.

## Note editing: OneNote-like

Typing in the notes should feel like OneNote. Rules, decided by the owner unless marked:

- **Lists start by typing the marker.** `1. ` makes a numbered list, `- ` a bullet; `A. `, `a. `,
  `I. `, `i. ` make lists in that style.
- **A marker typed on an empty list item replaces that item's marker/style** with whatever
  was typed. The change applies **from that item onward**; items above it keep their style
  (the list splits there). On the first item it restyles the whole list. An option to apply
  the change to the whole list may come later; it is not the default.
- Tab and Shift+Tab indent and outdent. The default ladder by level is 1. then a. then i.
  (my call, taken from the plugin's default scheme).
- Numbering renumbers itself and never skips. (my call, standard OneNote behavior.)
- Enter continues the list. Enter on an empty item outdents one level, then leaves the list.
  Backspace at the start of an item removes its marker. (my call, standard OneNote behavior.)
- The list style is stored on the list node, never as text in the prose.
- **Tab stops on a ruler.** A ruler sits above the notes. Click it to add a stop, drag to move
  it, drag it off to remove it. On a non-list line, Tab jumps to the next stop so text lines
  up (terms and definitions in a column, for example). Stops belong to a paragraph, and a new
  paragraph inherits the previous one's stops (my call). Phase 2, not the spike.

The owner said the plugin's `list-style.ts` is imperfect but could not name the flaws. Use it
as a reference for the rules only. Do not port it. Write the list behavior fresh on TipTap,
with explicit tests for each rule above, and let the owner try it in the spike to find
anything still wrong.

Other OneNote behaviors beyond lists and tab stops have not been specified; do not assume them.

## Reuse from the plugin

Port pure, tested logic into plain TypeScript with their tests:

- `src/decks/model.ts`, `review.ts`, `store.ts` logic, `filter.ts`, `capture.ts`
- `src/sections.ts`, `src/toc-sections.ts`, `src/page-numbers.ts`
- `src/html-to-markdown.ts`
- Highlight geometry only from `src/highlight-store.ts` (selection to page-relative rects)
- `src/card-format.ts`: evaluate; port only what TipTap does not already cover.
- `src/list-style.ts`: reference only (see Note editing); not ported.
- Do **not** port `canvas-viewport.ts` (no canvas now).
- Rewrite all UI. Drop anything that touched Obsidian internals.

## Phasing

1. **Spike (prove the feel). (amended)** Open a PDF; printed page numbers; TOC viewer;
   highlights that persist; the library; note pages as TipTap docs with OneNote-style lists;
   `@` chapter tags; the three highlight insert methods (drag, Add to note, Clip to note);
   pills and highlights that jump to each other in both directions; travel. Minimal tests.
   Throwaway-quality is acceptable, but the data format should be the real one.
2. **Sticky notes, the tab-stop ruler, and storage hardening;** markdown export; free text
   boxes and ink (proposed, **amended**).
3. **Flashcards:** port logic and tests, new UI, chapter on cards, review.

## What is left to the builder

- Exact folder and file schema inside the JSON files, as long as it is human-readable.
- How highlight links are stored inside the TipTap doc (a custom node is the likely choice).
- How a highlight's place in the notes is found for the reverse jump when the same highlight
  is inserted more than once.
- Test setup (none exists yet), and the build commands to record in `CLAUDE.md`.
- How free boxes and ink are layered over or beside TipTap content, and how their positions
  are stored. **(amended)**
- Visual design, within the four-column layout in `docs/ui-design.md` and the no-modes rule.

## Success

The owner can open a textbook, read a chapter, type lecture notes on a page and tag the
chapter with `@`,
pull in highlights without thinking about where they go, and click between the PDF and the
notes in both directions, with no mode switch and with page numbers that match the page.
