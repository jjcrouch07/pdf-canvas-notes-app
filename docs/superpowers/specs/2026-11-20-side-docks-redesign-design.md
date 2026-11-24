# Side docks redesign: Notebook and Highlights

Date: 2026-11-20. Status: draft for owner approval. Mockup (working, 1440 x 900, both docks live):
`docs/prototypes/side-docks-window.html`. Open it in a browser. The private Claude canvas copy is
`https://claude.ai/artifact/Tr5NTMSt5XCM4QRaixttKK` (owner only; the file in the repo is the durable record).

This is item #1 of the owner's Nov 13 list ("Highlights redesign"), widened on Nov 20 to rework **both side
docks**: the notebook tree on the left and the highlight library on the right. It overrides the Notebook tree
and Highlight library parts of `docs/ui-design.md`. Pin, strip, resize and floating behaviour from
`2026-11-12-fluid-panes-design.md` and the workspace from `2026-11-13-free-panes-design.md` stay as they are.

## Why

- Text runs out of the docks. Highlight cards are as wide as their longest line (a long quote or a web address
  pushes the card past the 290 px dock edge, so you scroll sideways). Tree names do not wrap and long
  notebook names overflow the header.
- It is not clear where to edit things. Today a notebook can be renamed or removed only through
  switcher > "Manage notebooks..." > modal. Textbooks, sections and notes cannot be renamed or deleted from the
  tree at all.
- "Add a note" and "add a section" are two different kinds of thing the owner does not want to think about.
- The owner called the first reworks "not polished": loud selection fill, heavy buttons repeated on every card,
  edit buttons crowding every row.

## Goals

1. **No text ever runs out of a dock, and nothing is cut off with "...".** Every name and quote shows in full by
   wrapping; unbreakable strings break anywhere. Rows and cards grow taller instead.
2. **Every edit has an obvious home**: rename, add, move, delete for notebooks, textbooks, notes and highlights.
3. **One kind of note.** A note can hold sub-notes. No separate "section".
4. **Calm, polished chrome.** Quiet until needed, one accent colour, controls appear on hover, focus or selection.
5. Keep what works: drag a highlight into a note, Add to note, Go to page, "In note" jump, filters, pin and strip.

## Non-goals

- Changing the PDF pane, notes pane, ribbon, ruler, tab rails or the workspace tiling.
- Drag-to-reorder or drag-to-nest notes in the tree (a "Move to..." picker covers moving). Not now.
- More than one level of sub-notes (see Decisions; this is a call, flagged below).
- A new design system or icon set. The app's tokens (`src/styles.css`), Atkinson Hyperlegible and JetBrains Mono stay.
- Cloud sync, sharing, or any change to where notebooks live on disk.

## Anti-goals (a failure even if it "works")

- Any "..." truncation of a name or quote inside a dock.
- Browser `alert`/`confirm`/`prompt`. Every confirmation is an in-app dialog (global rule).
- A delete that is one click from a safe action. Delete lives in a menu and always asks.
- Edit controls that are invisible to someone who has not hovered. The header **Edit** toggle exists for this.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. Wrap-only CSS fix: `overflow-wrap`, `min-width: 0` on the existing cards and rows | Smallest. Fixes spill. Leaves edit points hidden, keeps sections vs notes, leaves the heavy look | Rejected: owner asked for a complete rework |
| B. Rework both docks, keep the sections-and-notes model | Fixes layout and edit points. Keeps two "new" actions the owner dislikes | Rejected |
| C. Rework both docks and unify sections and notes into one note type with sub-notes | Fixes all of it. Costs a data-model change and a one-time migration | **Chosen** (owner asked for a single kind of note) |

Highlights layout was left to the owner as Cards or Compact. Decision: ship **both** behind a toggle in the
dock header (default Cards). Cards read a few highlights carefully; Compact manages dozens.

## Design

### Shared rules (both docks)

- Dock width 200-420 (tree) and 240-460 (highlights) when resized; defaults 250 and 310. The existing strip,
  pin and floating behaviour is unchanged. Header height 44 px. Selected row or card gets a white surface,
  1 px line, and a 3 px accent bar on the left edge. No tinted fill, no bold for selection.
- Names and quotes: `overflow-wrap: anywhere`, no `text-overflow`, no `-webkit-line-clamp` on names. The one
  exception is the quote on a Highlights **card**: clamp at 4 lines with a **More / Less** link (the full text is
  one click away, never lost). In Compact, a row clamps at 2 lines and the selected row shows it in full.
- Row actions (`...` and `+`) are hidden until hover, keyboard focus or selection. The header **Edit** toggle in
  the Notebook dock shows them on every row. The `...` always has an accessible name that includes the item's name.
- Destructive actions open a custom confirm dialog that names what goes with it. Escape cancels, focus starts on Cancel.
- Motion: menus and dialogs 140-180 ms ease-out (`cubic-bezier(0.23, 1, 0.32, 1)`), buttons scale 0.97 on press,
  nothing animates on keyboard actions, all of it off under `prefers-reduced-motion`.

### Notebook dock (left)

Header: pin button, "Notebook", **Edit** toggle.

- **Notebook switcher.** One block: a switch button showing the notebook name (wraps to as many lines as it needs)
  and a separate `...` button for "this notebook". The `...` menu: Rename notebook, Show in Finder, All notebooks.
  The switch button opens a panel listing every remembered notebook (name, counts) with a check on the current one.
  Each row has its own `...`: Rename (inline), Show in Finder, Remove from list (confirm; files on disk untouched,
  and the current notebook cannot be removed). Panel footer: New notebook, Open a notebook folder.
  This replaces the separate "Manage notebooks" modal, which goes away.
- **Search** this notebook, with a magnifier icon. Filters textbooks and notes; a match inside a note's
  sub-notes auto-expands that note.
- **Textbooks** (group header with a `+` that opens the PDF picker). Row: book icon, title.
  Row menu: Rename (changes the displayed title only; the PDF file name is untouched), Show in Finder, Remove from
  notebook (confirm; its highlights go with it; the PDF file is untouched).
- **Notes** (group header with a `+` that creates a top-level note). A note row: chevron (only if it has
  sub-notes), note icon, title. Sub-notes sit one level in, under a thin guide line. Clicking the chevron
  expands or collapses; clicking the title opens the note. Hover or select shows `+` (add a sub-note) and `...`.
  Note menu: Rename, Add a sub-note, Duplicate, Move to... (a picker of top-level notes, or "Top level"),
  Delete note (confirm; says how many sub-notes go with it).
- **Rename** is inline on the row: double-click the name, press F2, or choose Rename. Enter saves, Escape
  cancels, blur saves, an empty name keeps the old one. A new note starts in rename with its title selected.
- **Footer:** New note (primary), Add textbook.
- Open note and open textbook rows show as selected.

### Highlights dock (right)

Header: "Highlights", count, Cards/Compact toggle, pin. Under it: the notebook name (wraps), the tabs, search, colour dots.

- **Tabs** as one segmented control: All, This page, Unused, each with a count.
- **Search** with a magnifier icon, plus three **colour dots** that filter (tap again to clear).
- **Groups** by textbook: sticky header with the full title (wraps), a count pill, and a chevron that collapses the group.
- **Card** (default): colour edge, colour chip, page number, an "In note" pill when used (click jumps to it in the note),
  the quote (4-line clamp with More), then a hairline and the actions: **Add to note** (outlined, fills accent on hover;
  reads "Add again" when the highlight is already in a note), **Go to page** icon, `...` menu.
  Card `...` menu: Copy quote, Change colour, Delete highlight (confirm).
- **Compact:** one row per highlight (page, 2-line quote, a dot if in a note). Click selects and opens the row
  with the same actions as a card.
- The whole card or row stays draggable into a note. Footer hint: "Drag a highlight into the note."
- Colour values use the repo's `HlColor` (`yellow`, `teal`, `pink`); the mockup labels yellow "amber" for the swatch.

### Data change: one note type

Today `NotebookData` has `sections: NoteSection[]` (`{id, title, pageIds}`) and `pages: Record<string, NotePage>`.
Sections have no body, so they cannot be opened as a note. Proposal (my call, needs the owner's OK because it
changes `notes.json`):

- Add optional `parentId?: string` to `NotePage` and replace `sections` with an ordered list of top-level page ids
  plus each parent's ordered child ids. Exact shape is the builder's choice, but it must satisfy:
- **Lossless migration on load** of any existing notebook (current `notes.json` version 2): each section becomes a
  note with an empty document and its section title; its pages become that note's sub-notes in the same order;
  section order is kept; unknown extra keys on pages and sections round-trip untouched; no page, highlight or quote
  is dropped.
- A section with no pages becomes a plain top-level note with no sub-notes.
- `version` bumps to 3. Older builds already refuse a newer file (`state: "newer"` in `notebook.ts`); that stays and
  is the intended behaviour. Before migrating, copy the old file to `notes.v2.json.bak` in the notebook folder; if
  that name exists, use `notes.v2.json.bak.1`, `.2` and so on, never overwriting. Report the migration once through
  the loader's existing warnings list (shown as a toast).
- One level only. `parentId` may point only at a top-level note. The picker for Move to... enforces this.
- `addSection`, `addPage(sectionId)` and their callers in `notebookOps.ts` and `App.tsx` are replaced by
  `addNote(parentId | null)`; existing tests are updated, not deleted.
- Deleting a note deletes its sub-notes (after the confirm) and removes quotes' "In note" state only for
  highlights no longer used by any remaining note.

## Constraints

- Tauri on macOS, Vite and React. No new runtime dependencies for the docks (lucide-react is already used for icons).
- Must work from 200 px (tree) and 240 px (highlights) wide without any horizontal scrolling.
- Async actions (adding a textbook, opening a notebook, saving after rename) disable their trigger and show a
  spinner or busy state while in flight; no double-submit (global loading rule).
- Keep existing tests green; add tests for the migration, the new note operations, and the pure helpers (filtering,
  rename commit rules). The native window cannot be driven here, so UI is checked in headless Chrome and the owner
  confirms on the real window.
- Notebooks may contain student or staff names in note text and highlight quotes. Nothing in this work sends notebook
  content anywhere; the mockup uses invented text only.

## What the mockup shows that is not real

The PDF and notes panes are static stand-ins. "Worst-case text" swaps long and short names. "Show where to edit"
outlines each edit point. Menus and dialogs are interactive but do not persist.

## Decisions made without the owner (please check)

1. One level of sub-notes only.
2. Moving a note uses a "Move to..." picker, not drag.
3. Renaming a textbook changes its displayed title only.
4. The old "Manage notebooks" modal is retired; its jobs live in the switcher panel.
5. Both Cards and Compact ship, default Cards.
6. A row's `...` and `+` appear on hover, focus or selection, with a header **Edit** toggle to show them all.

## Calls made after the builder check (also mine; flag any you disagree with)

- **Removed textbooks stay removed.** `App.tsx` runs `registerUnlistedTextbooks` on every load, which would re-add a
  removed PDF as a fresh book without its highlights. Add `removedFiles: string[]` to `notes.json`; Remove from
  notebook appends the file name, auto-registration skips names in the list, and Add textbook for the same file
  name removes it from the list. Highlights of a removed book are deleted; quote blocks in notes that pointed at
  them are unlinked and keep their text, reusing `deleteHighlight`'s behaviour.
- **Titles and order in the migration.** A migrated section becomes a note with `autoTitle: false` so its name is
  never overwritten by the first line typed. Renaming any note sets `autoTitle: false`. Pages that no section lists
  (the loader's `pagesInOrder` already appends them) become top-level notes at the end. Extra keys on a section land
  as extra keys on its new parent note, which is enough for "round-trip".
- **Deleting, moving or renaming an open note.** Deleting a note (and its sub-notes) closes any pane tab showing
  one of them and activates the neighbouring tab; moving and renaming keep the tab and update its title.
  Duplicate copies the note and its sub-notes; quote blocks keep their highlight links. "In note" is a set
  lookup, so duplicates do not double count.
- **Notebook Rename is display-only**, as today (`customName` in `recent.ts`); the folder on disk is never renamed.
  Show in Finder reveals the notebook folder (or the PDF, on a textbook row).
- **Which source wins.** The mockup is authoritative for look, spacing and interaction feel. This document wins
  wherever they differ on behaviour or data.

## Left to the builder

Component split and file names; CSS organisation; exact migration code and file layout; keyboard model for the tree
(arrow keys, F2, Delete); how the Move picker is drawn; test fixtures; whether the highlight library keeps its
current flash and scroll behaviour as is (it should).
