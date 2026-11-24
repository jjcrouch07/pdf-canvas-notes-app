# Pane headers: a Word-style notes ribbon and a PDF viewer toolbar

Date: 2026-11-12. Status: mockup approved by the owner ("it looks good, start the plan").
This document has not had a separate written review; the owner approved the mockup, and the
calls I made beyond it are listed at the end.

Reference mockup: `docs/prototypes/pane-headers.html`. It is a clickable throwaway page that
reuses the app's real tokens, fonts, row heights and card chrome (copied from `src/styles.css`
and `src/ui/panes/panes.css`). Where this text and the mockup disagree on a look or a spacing,
the mockup wins. A live copy exists at https://claude.ai/artifact/DpMNGu5UQQcGMhbZsNipnk
(owner access only; do not rely on it).

## Intent

The owner finds the current headers thin. The notes header is one row (paragraph-style select,
bold, italic, underline, two list buttons). The PDF header is a strip plus one row (previous,
page label, next, a lone highlight swatch, Travel, Clip to note). They want the notes header to
feel like Word, with grouped, labelled commands, and the PDF header to behave like a real
viewer, with a page box, thumbnails and search. The owner was unsure what the PDF header should
look like, so the mockup is the answer.

## Goals

1. **Notes ribbon.** Under the existing tab row: Home, Insert and View tabs, then a ribbon.
   - Home, left to right, as labelled groups: Undo (undo, redo); Font (family, size, bold,
     italic, underline, strikethrough, highlight colour, text colour); Paragraph (bullets,
     numbering, decrease indent, increase indent, align left, centre, right). **Home ends at
     Paragraph.** The owner removed the Styles gallery and the Textbook group.
   - Insert: Table (3 × 3 with a header row; while the caret is in a table the group also offers
     add or delete row, add or delete column, delete table), Divider, Link; Chapter tag,
     Highlight quote (the Textbook group).
   - View: Ruler on or off; notes zoom presets 80, 100, 125 %.
2. **Ruler.** A strip under the ribbon showing the page width in inches with a first-line
   indent marker, a left-indent marker and tab stops. It follows the owner's earlier request
   for a tab-stop ruler (see `docs/ui-design.md`). View > Ruler toggles it. Default on.
   **Tab stops are drawn** on the ruler for the paragraph the caret is in. Clicking the ruler
   adds a stop (snapped to 1/8 in); dragging a stop off the ruler or double-clicking it removes
   it. Stops are stored on the paragraph and round-trip through the saved note. **The Tab key
   jumps to the next stop**: in an ordinary paragraph or heading it inserts a tab that stretches
   to the next stop (or the next 0.5 in when the paragraph has no stops). In a list item Tab still
   nests the item, and in a table cell it still moves to the next cell.
3. **PDF header, three rows plus the existing status bar.**
   - Strip (unchanged position): filename on the left; Search and Contents on the right.
   - Navigation row: page-thumbnails toggle; previous, page box, "/ total", next; a pill with
     the page number printed on the page; Travel on the far right.
   - Tools row: Select and Highlight tools; a divider; three colour swatches (yellow, teal,
     pink); Clip to note on the far right.
   - Both rows are 44 px, every control is 30 px, side padding 10 px, gap 6 px, all centred on
     one line. The owner said an earlier version "doesn't quite align right"; keeping the
     edges and centre lines uniform is a requirement, not polish.
4. **Page box.** Typing a file page and pressing Enter jumps to it. The pill shows the printed
   number via the existing `labelOf` (offset-aware). Both stay in step as the reader scrolls.
5. **Thumbnails.** A toggleable rail (about 104 px) left of the pages, showing the neighbouring
   pages with the current one outlined. Clicking one jumps there. Default off.
6. **Highlight tools.** Select (today's behaviour: selecting text shows the Highlight and Clip
   popover). Highlight (selecting text highlights it at once, in the chosen colour). The
   swatches choose the colour for new highlights and switch to the Highlight tool.
7. **Search.** The Search button opens a find box over the PDF with next and previous result.
   **Matches are highlighted on the pages** (all matches in a soft colour, the current one
   stronger) and the current one scrolls into view. Marks are drawn over the page and never
   change the textbook's highlights or the notebook data. They clear when the box closes.
8. **Highlight library cards show the highlight's colour** (the card's colour chip and a
   coloured left edge), so a yellow, teal or pink highlight is recognisable in the list.
8. Zoom and Fit stay in each pane's status bar, exactly as built in fluid panes. The PDF
   header has no zoom controls.

## Non-goals

- Dark mode. The app is light-only and so is the mockup.
- A Styles gallery or any heading-level control on the ribbon (the owner removed it). Heading
  keyboard shortcuts that already work in the editor are untouched.
- Tab leaders (dotted fill), right, centre or decimal tab stops. All stops are left tabs.
- Table features beyond the basics (merge cells, column resizing, cell colours).
- Changes to the fluid-pane layout, the tree, the highlight library's layout and behaviour
  (only the card colour is added), or the editor's saved document shape beyond the new
  optional attributes and the table nodes (existing notes must still open unchanged).
- Printing, export, page rotation, annotation tools other than highlight.

## Anti-goals (a failure even if it technically works)

- Controls that do not line up: mixed heights, a lone control hanging off an edge, two rows
  with different side padding.
- The header eating the reading space so the pages feel cramped. The ribbon is about 84 px
  plus the ruler; it must not push the editor below the fold on a 1280 px window.
- Any ribbon button that steals the editor's selection (use mouse-down prevent-default, as the
  current toolbar does) or loses its pressed state while the caret moves.
- Search or thumbnails that freeze scrolling in a 600-page PDF.
- Showing the owner's real notebook paths or any student, staff or parent data in tests,
  fixtures or logs. This is a K-12 school account.

## Constraints

- Mac-only Tauri 2 app, React, TipTap 3, pdf.js 6. Reuse the existing `.btn`, `.field`,
  `.sep`, `.tabs`, `.statusbar` and `.zoom-ctl` classes and tokens; add only what the ribbon
  and header need.
- In-app modals instead of `alert`, `confirm` or `prompt`. Any async action shows loading
  state and blocks double submits.
- Existing saved highlights have no colour; they must keep working and read as yellow.
- Tests: vitest picks up only `tests/**/*.test.ts`. Keep `npm test`, `npm run typecheck` and
  `npm run build` green.

## How it works (the parts the owner decided)

- The layout, grouping, labels, icon style and row sizes are exactly the mockup.
- Notes ribbon tabs sit in a 30 px row under the notes tab row. Ribbon groups have a small
  label under them, separated by a hairline.
- The PDF swatches are the app's `--hl`, `--hl-teal`, `--hl-pink`.

## Left to the builder

- Icons come from `lucide-react`, which the app already uses; match the mockup's choices.
- Whether font family and size are stored as TipTap marks (text-style) or another mechanism.
  They must round-trip through the saved note JSON.
- How indent maps to the editor: list indent for lists; a block-level indent for paragraphs.
- How tab stops are stored (a per-paragraph attribute is the plan's choice) and how the ruler
  markers are drawn, within the behaviour above.
- Search implementation (pdf.js text content per page, incremental), as long as it never
  blocks scrolling.
- Thumbnail rendering (low scale, lazy, cached).

## Calls I made (check these)

1. **Table** uses the TipTap table extension (a new dependency, `@tiptap/extension-table`). The
   default is 3 × 3 with a header row. Divider and Link use StarterKit.
2. **Insert > Chapter tag and Highlight quote** reuse the existing editor commands
   (`insertChapterTag`, `insertHighlightQuote`).
3. **Highlight colour is new data.** Add an optional `color` ("yellow" | "teal" | "pink") to
   `Highlight`; missing means yellow. Library cards show it (goal 8); the quote blocks inside
   notes keep their current yellow edge for now.
4. **Search** is built after the header and can be dropped without affecting the rest. Its page
   marks use pdf.js's own text-layer text so a mark lands on the words it found; if a page's
   text layer is not drawn yet, marks appear when it is.
8. **Tab key aligns to stops.** The owner said yes to this after I flagged it as larger work.
   A tab is an inline node whose width is measured after layout, so it follows zoom and
   wrapping. All stops are left tabs.
5. **Removed from the notes header:** the Paragraph / Heading select that exists today. Headings
   lose their only UI. If the owner wants a compact style dropdown back, it goes in the
   Paragraph group.
6. **Printed-page pill** is read-only in this version. Editing the offset stays in the Contents
   drawer.
7. **Strikethrough, text colour and font family and size** are new capabilities, not in the app
   today.
