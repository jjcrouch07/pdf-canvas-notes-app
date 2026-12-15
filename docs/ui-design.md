# UI Design

Date: 2026-11-11. Status: mockup approved by the author in chat. The draft spec
the original design spec was amended to match on
2026-11-11, except the items under "Still open".

Mockups live on a private Claude canvas: https://claude.ai/artifact/Y4LFEbAJ3pqRLbcuAz9P5F
(author access only). Treat this file as the durable record; the canvas can disappear.

## Screen model

Designed for a 1440 px wide window (Mac). Three regions, left to right: the notebook tree, a
**workspace**, and the highlight library. Since 2026-11-13 the workspace replaces the fixed PDF
and notes columns (see "Workspace" below). The tree and highlight library can be pinned or
collapsed to a strip and every boundary is draggable
the original design spec. The free-panes spec,
the original design spec, overrides this section where they differ.

| Region | Width | Job |
|---|---|---|
| Notebook tree | 220 | Pick a notebook; pick a textbook or a note |
| Workspace | flexible (at least 420) | Any number of panes, each with tabs that are notes or textbooks |
| Highlight library | 290 | Highlights of the open notebook |

### Workspace

A tiling layout of panes: split side by side or stacked, nested, resizable with thin bars
(a pane never shrinks below about 12% of its split). Each pane has a tab strip; a tab is one
**note** or one **textbook**, and the pane shows the PDF header and viewer for a textbook or the
notes ribbon, ruler and page for a note. One pane is allowed; closing the last tab closes the
pane, and an empty workspace accepts drops.

- **Getting things in:** click a tree item (opens a tab in the focused pane) or drag it onto a
  pane: left or right quarter splits, top or bottom fifth stacks, the tab strip or middle adds a
  tab. Tabs drag between panes and to edges. Drags use pointer events. Every drag action also has
  a button or the tab menu ("⋯" or right-click: Split right, Split below, Move to other pane).
- **One home per note:** a note is open in at most one tab; opening it again focuses that tab.
  A textbook can be open in several tabs ("Biology 2e (2)") with its own page, zoom, rail and
  search; highlights belong to the book and show in every copy.
- **Clip target:** exactly one note pane receives clips (yellow "Clips go here" chip; other
  note panes show "Clip here"). With no note pane, clip actions say so and change nothing.
- **Focus:** the last-focused pane. Tree and library clicks never change it.
- **Remembered per notebook** in local storage: the pane tree and sizes, every pane's tabs, each
  tab's page, zoom and rail view, the clip target and the focused pane. A notebook with no saved
  workspace opens as one textbook pane beside one note pane.
- **Notebook manager** ("Manage notebooks…" in the switcher): Open, Rename (display name only),
  Remove (only forgets it in the list; files stay) and New.

There is **no app-wide header**. Each pane carries its own chrome, and all panes share one look
so the app reads as one thing.

### Notebook = the whole course

A notebook holds its textbooks and its notes together. The tree has two groups: **Textbooks**
and **Notes**. Clicking a PDF or a note opens it as a tab in the focused workspace pane (or
drag it onto a pane). The tree tags what is open (`PDF`, `Note`).

**Notebook switcher:** the dropdown at the top of the tree. It lists notebooks with textbook
and note counts, a search box, and New notebook. Switching swaps the tree, both panes' open
tabs and the highlight library together. Each notebook remembers what was open.

**Updated 2026-11-20:** the tree and the switcher were reworked; see
the original design spec. Main changes: names wrap
instead of being cut off (usable at 200 px wide), notes can have one level of sub-notes,
rename / move / duplicate / delete from an Edit toggle, `+` and `⋯` menus, double-click or F2,
and removing a textbook sticks across restarts. `notes.json` is now version 3 (sections became
parent notes; the old file is kept as `notes.v2.json.bak`). Dock CSS lives in
`src/ui/docks/docks.css` (`dk-` classes). `scripts/makeLongNameNotebook.mjs <folder>` makes a
fixture notebook with very long names.

### PDF pane

One slim header: file name and the rail toggle. The tab strip above it picks the textbook;
there is no Read/Pages/Outline row.

- **Contents:** since 2026-11-13 it lives in the pages rail (a Pages / Contents control at the
  top of the rail, remembered per textbook tab), not a drawer. Filter box; chapter and
  section titles with page numbers; the current chapter highlighted. Clicking an entry jumps to
  that page and keeps the rail open. A dot beside a chapter means it is tagged in your notes.
- Toolbar: previous/next page, highlight color swatches, **Clip to note**.
- Under the toolbar: page position and zoom.

### Notes pane

Tabs for open notes; a ribbon-tabs row (Home, Insert, Draw, Layout, View); one toolbar row
(style, size, bold, italic, underline, bullets, numbering, select, text box, pen); the ruler
with tab stops; the page; a status bar.

**Comments.** Select text and add a plain-text comment (Insert tab, Comment, or Cmd+Option+M). The text itself is not changed:
the comment is a `comment` mark on the selection (attributes `id` and `text`, saved in the note) drawn as a soft teal tint with
an underline. Hovering the commented text (or putting the caret in it) shows a box floating outside the page, level with the text:
right of the page when there is room, else left, else inside the pane. The box opens after about 150 ms, stays while the pointer
is on the text or the box, and closes about 250 ms after leaving both or when the pane scrolls. Click the box text to edit; Enter
or leaving the box saves, Shift+Enter is a new line, Escape saves, an empty comment is removed, and Delete removes it. A comment
follows its text and disappears with it. Pasted text arrives without comments. There are no authors, dates, replies or Resolve,
and comments are not printed or exported.

**Text boxes.** Insert tab, Text box adds a plain-text box on the note page, level with the caret's line and against the right
edge of the text area, with the caret ready inside it. It is a block in the note (so it is saved with the note and undo works) drawn
out of the text flow at its saved position (pixels from the text area's top left), so it never moves or reflows the text, tab
stops or rails. Drag the top bar to move it, the bottom right grip to resize it (minimum 80 by 40), the x to delete it. Boxes may
use the side margins but stay on the page. Typing saves as you go; Escape returns to the note. Pasted boxes land at the same spot
as the original. These are separate from comments: a comment is tied to text, a text box is tied to the page.

**Tab stop kinds.** Each tab stop is left, center, right or decimal. Left, center and decimal place the text after the
tab (decimal puts the first "." on the stop, or ends the text there when it has none). Right works the other way round:
everything before the Tab, back to the line start or the previous Tab, ends exactly on the stop, and the next segment
starts on it. So `C144 ⇥ 1 ⇥ 4` with right stops puts each chunk flush right at its own stop, with no spaces. It works by
a zero-width spacer (a decoration, never saved) at the start of each segment; spaces typed before the Tab count as part of
the segment. A segment already past the stop skips it like any tab, but typing cannot cause that: a character that would
make the text before a right tab too wide for its column (so the tab would skip to the next stop) is refused. Each ruler marker is a small chip with its kind
letter (L, C, R, D); dragging moves it, and clicking one opens a menu (see **Editing a stop** below). Notes saved before kinds existed load with
every stop left; a stop saved as the short-lived "split" kind loads as right.

**Editing a stop.** A *column* is the run of consecutive lines that share a stop with the same kind. Edits have a scope:
with only a caret, the ruler menu acts on the stop's whole column; with a selection it acts on the selected lines only.
The menu header, the menu's remove item and the status bar say which ("Column · 5 lines", "Selection · lines 2–3").
Menu items: the four kinds, **Position (px)** (a whole number from 1 to the text width; anything else shows an inline
message and changes nothing), **Match stops of line above**, **Remove stop from column/selection**, and, with no
selection, **Remove from this line only**. Hovering a remove item draws the lines it would strip as red dashed rails.
The caret on a line with no stop shows an empty ruler. Rails in the note are a faint 1px line (stronger while the
caret is in that column), with no tint. Rails only take the pointer while **Command** or **Option** is held, so plain
clicks and drags always reach the text. Hold Command within 20px of a rail (the line turns solid): a click picks its
column's stop (the text selection is left alone), then **Delete** removes it and the **Left/Right arrows** nudge it 1px (Shift: 10px, no grid
snap); Command-drag moves it, Command-double-click opens the same menu for exactly that column, Option-click removes it.
The picked stop (and its end handles, which resize the column) lasts until another key, a click elsewhere or a selection
change.

**Tab and line keys.** Tab with spaces directly before the caret deletes those spaces and inserts the tab (one undo
step). Shift+Enter starts a new paragraph with no tab stops (indent, alignment and typing format kept); in a list it
makes a continuation line or the next item, also with no stops. Enter copies the stops to the next line as before.
**Show spaces** (View tab) draws a dot over each space and an arrow on each tab. It is a display setting only: nothing
is saved, no width changes, and it is off in every new editor.

**Exact stops.** Option-click a character in the note to put a stop at that character's left edge on the selected
lines (whole px, no eighth-inch snap, within the text column). Option-click a rail to remove its stop. Ruler clicks
and dragging still snap to the eighth-inch grid.

**Pasting tab stops.** A pasted first line brings its stops when the line it lands in has none; a line that already has
stops keeps them. Whole lines pasted after the first keep their own stops. Tab characters in pasted plain text become
tabs.

**No markdown typing.** Typing `- `, `* `, `# `, `> `, ``` ``` ```, `---`, `**bold**`, `*italic*`, `~~strike~~` or `` `code` `` stays plain text.
Bullets, headings, quotes, code, dividers and the text marks come from the ribbon and the usual Cmd shortcuts only. The numbered-list
markers below and typo autocorrect are the only typing rules.

**Lists.** Typing `1.`, `1)`, `a.`, `A.`, `i.` or `I.` (then a space) starts a numbered list; `)` markers show a `)`.
A marker typed at the start of a list item (even one with text) restyles it; on a later item the items above keep their
style. A new nested list reuses the style last used at that level in the same outline, else the 1. / a. / i. ladder. The
marker (number or bullet) takes the font, size and color of the item's first text. Shift+Tab out of a list, then
Tab, puts the line back into that list (at its end, or at the start of the list below when it was the first item).
At the start of an item's text, one Backspace highlights its marker and a second takes the marker off: the item keeps
its place, its sub-items and the items below stay put, and the hidden marker does not use up a number. Tab on that
line (caret anywhere in its first line) puts the marker back. Backspace on the empty first line of such an item
deletes just that line; the item's other lines and nested items stay put. Backspace on an empty bullet that has a
sibling in its list deletes the bullet and puts the caret at the end of the line above; the siblings stay where they
are. If the empty bullet holds sub-items, they move under the bullet above and keep their indent. (The only item of a
list still lifts out of it.) Tab on the first item of a list joins the same kind of list right above it and nests under that list's last item;
with no such list it indents the item one more level inside an invisible placeholder item (no marker, no line of its
own; it disappears when the item is lifted back out). Tab never moves focus to the toolbar.
Tab and Shift+Tab move only the line the caret is on: its sub-items keep their indent (they become its siblings when
it moves in; an invisible placeholder holds the level they skip when it moves out) and the items after it keep theirs.
Ctrl+Tab and Ctrl+Shift+Tab move the item together with everything under it. (A top-level item with sub-items still
takes them along when it leaves the list.) Switching numbers to bullets keeps the level.

**Tables.** Insert tab, Table adds a 3 by 3 table after the block the caret is in. Each row owns its cell widths, so rows may
break at different x positions: a label cell can sit exactly under the bit cells it names (`11000010` over `C144`). The table
is always the text width (a fixed pixel total per row, so it never overflows the page); a cell is at least 24 px wide; a cell
may span rows (a label centered across two bit lines), and then every row it covers keeps a boundary at both its edges. Tables
are top level only, never inside a list item or another cell; a cell holds paragraphs and lists, and the tab-stop code skips
table lines. While the caret is in a table, the Insert tab shows a Table group with the cell commands below and Delete table.

- **Keys.** Tab and Shift+Tab move cell to cell (Tab in the last cell adds a row with the current row's widths; spans from above
  are not continued). Left and Right at a cell's edge move to the neighbouring cell. Up and Down on the first or last line of a
  cell go to the cell in the next row whose x-range holds the caret's x, not the neighbour by index. Inside a list in a cell, Tab and
  Shift+Tab keep their list meaning; they move cell only when the list keys decline.
- **Boundary drag.** Hover a boundary to get a hit zone with a chip: "This row" or "N rows that line up" (adjacent rows with a
  boundary at the same x). Click the chip, or hold Shift while dragging, to move the whole run. The edge of a merged cell is
  labelled "Rows 1-2 (merged cell)" and always moves every row it covers. The neighbour on the other side gives the width back,
  so the table never grows. The boundary snaps to neighbouring rows' boundaries within 6 px; hold Alt to turn snap off. The
  widths preview live and are written once on release (one undo step); Escape cancels.
- **Cell selection.** Drag across cells, or Shift+arrows from a cell's edge, selects the rectangle between anchor and head by
  x-range over the rows between them (a spanning cell that is touched is included whole). Escape collapses to the caret; Delete or
  Backspace clears the cells' contents. Plain arrows collapse the range to a caret.
- **Cell formatting** (Insert tab, in-table group, applies to the range or the caret's cell): horizontal align, vertical
  align (top, middle, bottom), fill colour, and four borders (all, none, or each side). Each cell owns its four sides; a shared
  edge is drawn if either cell has it. **Highlight cells** colours the text in every selected cell with the usual highlight
  colours (text only; the gaps and cell backgrounds are not coloured, use fill for that) and removes it again when all of it
  already has that colour.
- **Structure.** Insert row above or below (the new row copies that row's widths and formatting; inside a spanning cell the
  span grows). Delete row (not the last). Insert cell left or right (halves the cell it is beside) and Delete cell (a neighbour
  takes the width). **Split into N** (the menu offers 2 to 8) replaces a cell with N equal cells, the content staying in the first; a
  spanning cell becomes N spanning cells; it refuses when a piece would be under 24 px. **Merge down** needs the cell below to have
  the same x-range and appends its content after the upper cell's. **Split merged** gives the top row the content and
  the rows below empty cells. New cells inherit align, vertical align, fill and borders from the cell they came from.
- **Swap handle.** A small mouse-only handle follows the hovered cell (or the cell with the caret). Drag it onto another cell to
  swap their contents; widths, spans and formatting stay with their cells. One undo step. It is hidden over a multi-cell range.
- **Copy, cut and paste.** Copying a cell range puts cells (widths, spans, formatting) on the clipboard for this app, plus
  tab-separated, newline-separated plain text for other apps. Cut also clears the cells. Pasting into a table (cell range, or
  caret in a cell) overwrites contents and formatting of the cells in reading order and never changes the table's shape; extra
  cells are ignored. Plain text pastes the same way (tab between cells, newline between rows) when a cell range is selected.
  Pasting copied cells with no table under the caret inserts a new table after the block, stretched to the text width.
  Clipboard data is untrusted, so it is checked: it must be well-formed cells (no nested tables, at most 2000 cells); align, vertical align
  and borders fall back to defaults; colours must be plain CSS colours (hex, `rgb()`/`hsl()`, or a colour word); font size and
  family are pattern-checked; links must be `http`, `https` or `mailto`. A mark with a bad value is dropped and its text stays; a
  payload that fails outright pastes as plain text. An HTML table from another app pastes through the stock paste (text, no table).
- **Old notes.** The earlier stock table is gone. A saved stock table node is dropped, with its text, when the note loads, so
  the note still opens.

Not built yet: bit-line auto-split (typing `11000010` fills one cell per bit), converting tab-stop lines to a table, a bit-number
header row, a monospace default font per table, locked boundaries, and table width or zoom.
Only unit-tested so far (jsdom, no layout), not yet checked in a real window: boundary drag handles and snap, span layout, the
selection paint, the swap handle, and the clipboard round trip.

**Tags (not chapter tags).** Notebooks and notes carry free-form tags. A notebook's tags (for example Gen-Ed, Major)
are set from its menu in the switcher while it is open, are cached in the recent list, and filter the switcher with
chips. A note's tags (for example Test 1) are set from its row menu; the Notes header has a "Group by tag" toggle.

**Move a note.** A note's row menu has "Move to notebook…". The note is written into the other notebook first, then
removed here. Chapter tags and quotes cannot follow (they point at this notebook's textbooks) and become plain text.

**Bookmarks and typing aids.** Adding a bookmark opens the Marks rail with its name ready to type. The note editor
uses the Mac's on-device spellchecker for underlines and suggestions (nothing is sent anywhere) and a built-in list
for autocorrecting common typos when a word is finished; Backspace right after undoes it.

**`@` tags a chapter.** Typing `@` in a note opens a menu of the open textbook's chapters
(from its table of contents), filtered as you type. Enter inserts a chapter chip such as
`@4 Receptor kinases`, with its page. The chip jumps to that chapter in the PDF. `@` means
chapters only; it does not insert highlights. A tag covers everything below it on the page
until the next tag.

### Highlight library (separate from the tree)

A docked right panel, scoped to the open notebook (for example "14 in Biology 101").

- Tabs: All, This page, Unused. Search; color filters; sort.
- Cards grouped by textbook and page. Each card: color chip, page, the quote, and **Go to
  page** / **Add to note**. A card already in a note shows an "In note" tag.
- Footer hint: drag a highlight into the note.
- A highlight gets into a note three ways: drag it from the library, **Add to note** on its
  card, or **Clip to note** in the PDF toolbar. There is no `@` insert for highlights.

**Updated 2026-11-20:** reworked, see
the original design spec. Main changes: Cards and
Compact layouts, color filter dots, quotes wrap with More / Less (a card clamps at 4 lines, a
compact row at 2) and are never cut with an ellipsis, and the dock works down to 200 px wide.
Where this section differs from the spec, the spec wins.

## Look

- One light chrome across all panes: tab strips and ribbon tabs on `#EDEFF3`, toolbars on
  white, working surfaces on `#EEF0F4`, pages white.
- Accent: teal `#0F766E`; selected tint `#CCEFEA`; selected text `#0B5C55`.
- Text `#17202E`; secondary text `#4A5568` (4.5:1 or better on the light surfaces).
- Highlight colors: amber `#F5C542`, teal `#5EEAD4`, pink `#F9A8D4`. Ink/accents: `#B45309`.
- Type: Atkinson Hyperlegible for UI; JetBrains Mono for page numbers, file names, ruler.
- Rows line up across panes: tab strip 40, tabs row 30, toolbar 48, strip 26.
- Icons: the mockups use text labels as placeholders. Build with one icon set (Lucide) at one
  stroke width. No emoji as icons.

## Rules carried from the author's UI rules

- No native `alert`/`confirm`/`prompt`; use in-app dialogs and toasts.
- Any async action shows visible loading feedback and blocks double submits.
- Visible focus rings, 44 px targets where a pointer is not the only input, respect
  reduced motion, full keyboard access.

## Decided against the spec (author, 2026-11-11)

The author chose the mockup over the draft spec on these points. **The spec has not been
amended yet**, so until it is, this file wins where the two disagree.

1. **A notebook holds several textbooks plus notes.** Storage can no longer be one `book.pdf`
   per notebook folder. Highlights, notes and decks are scoped to the notebook.
2. **Notes are the author's own sections and pages.** No chapter docs generated from the PDF
   contents; chapters are a label the author adds with `@` (see Notes pane). To resolve: the
   spec's travel tool resolved a PDF page to a chapter note through the table of contents.
   It can now resolve page to chapter to the note text tagged with that chapter. An inserted
   highlight's reverse jump scans a chapter doc, so it needs redefining against pages.
3. **Free-positioned text boxes and pen ink are kept** (Draw tab, Box and Pen tools, dashed
   boxes on the note page). This reverses the spec's no-canvas non-goal. To resolve: the
   spec's stack is TipTap documents, so positioned boxes and ink need a layer on the note
   page, and the data model must store positions.
4. **`@` is for chapters only.** The spec's third highlight-insert method (type `@`, pick a
   highlight) is dropped. Drag, **Add to note** and **Clip to note** remain.
5. **A chapter tag covers everything below it** on the page until the next tag.

The spec was amended to match on 2026-11-11 (items marked amended). The Phase 1 plan
the original design spec and the `feat/spike-phase-1` branch were
built to the old spec and have not been revisited.

## Still open

Mismatches between the mockup and the spec that the author has not decided yet. Numbering
continues from the list above.

- **Keyboard insert for highlights.** With `@` gone, a shortcut such as "insert the selected
  library highlight at the cursor" would keep a no-mouse path. Not decided.

5. **Ribbon.** The spec does not mention a ribbon. The tab-stop ruler is Phase 2 in the spec;
   the mockup shows it from the start.
6. **Highlight library position.** Spec lists the three panes as Highlights library, PDF,
   Chapter notes (library first). Mockup puts it on the right, by the author's choice this
   session.
7. **Sticky notes** appear in the library in the spec. Not drawn yet.
8. **Travel tool** (click the PDF, jump to the matching notes) is a toolbar toggle in the
   spec. Not drawn yet; its logic is described under decided point 2.
9. **Page numbers.** The spec uses printed page numbers everywhere. The mockup shows `4 / 18`
   style positions and contents page numbers; they must be printed numbers.
10. **Highlight colors.** Mockup shows three; the spec's spike has one color, and the plugin
   had six.
11. **Reverse jump.** The spec has a jump from a highlight to its place in the notes. The
    cards have Go to page and Add to note but no jump-to-notes control.

## Not designed yet

Flashcards (Phase 3), import/new-notebook flows, empty states, and dark mode. (The
narrow-window layout is covered by the fluid panes design: bars collapse to strips.)
