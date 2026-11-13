# Free panes: any number of note and textbook panes in one workspace

Date: 2026-11-13. Status: behaviour approved by the owner through a working prototype ("Looks good").
This document has not had a separate owner review; the calls I made beyond the prototype are listed at the end.

Reference prototype: `docs/prototypes/free-panes.html` (a copy of the clickable page the owner approved; a live
copy exists at https://claude.ai/artifact/3KsC272Ho5hcngQT2digCV, owner access only). The prototype's content is
invented. Where this text and the prototype disagree on behaviour, the prototype wins; its chrome (ribbon, ruler,
search, highlight library) is drawn only for context and is not a spec for those parts.

## Intent

Today the window is a fixed row of cards: notebook tree, one PDF column, one notes column, highlight library. The
owner can never see two textbooks, two notes, or a note beside a second page of the same book, and cannot run with
just one pane. They want "no more notes pane and pdf pane: just allow multiple panes, so I can have just one pane
if I want." Underneath: they study from several places in a textbook while writing, and the fixed layout fights that.

## Goals

1. **A workspace of panes.** The middle of the window (between the tree and the highlight library) becomes a
   tiling workspace. Each pane has a tab strip. A tab is one **note** or one **textbook**. A pane shows the PDF
   header and viewer when its active tab is a textbook, and the notes ribbon, ruler and page when it is a note.
   One pane is allowed; so are several, split side by side or stacked, nested.
2. **Getting things into panes.**
   - Dragging a tree item (note or textbook) over a pane previews where it lands: the left or right quarter splits
     the pane, the top or bottom fifth stacks it, the tab strip or the middle adds a tab. Releasing does it.
   - Clicking a tree item opens it as a tab in the focused pane (or focuses the tab if that note or book is already
     open in that pane). With no panes, it opens a first pane.
   - Tabs drag between panes and to pane edges. A pane's split button opens a copy of its active tab to its right.
     A pane's close button closes the pane. Closing a pane's last tab closes the pane; closing every pane shows an
     empty workspace that accepts drops.
   - **Every drag action has a non-drag equivalent** (a tab menu or buttons): "Split right", "Split below",
     "Move to other pane". Dragging is the fast path, not the only path.
3. **Resize.** A thin bar between panes drags to resize. Panes keep a minimum size (about 12% of the split).
4. **Same textbook in several panes.** Dropping or opening a book that is already open gives a second copy with
   its own page, zoom, thumbnail rail and search. Tabs of copies read "Biology 2e (2)". Highlights belong to the
   book and show in every copy.
5. **One home per note.** A note is open in at most one tab anywhere in the workspace. Opening or dropping a note
   that is already open focuses that tab. (Two editors on one note would overwrite each other.)
6. **How notes tie to the book.** Exactly one note pane is the **clip target**, shown by a yellow "Clips go
   here" chip in its ribbon row; other note panes show a dashed "Clip here" button that moves the target. Clip to
   note, Highlight quote, chapter tags and the select-text popover from any textbook pane act on the target
   pane's active note. If no note pane exists, the action says so ("No note pane is open to receive the clip.
   Drag a note in first.") and does nothing. When the target pane closes or stops showing a note, the target
   moves to the first remaining note pane. Clicking a quote in a note jumps the first pane showing that book to
   the quoted page (a pane with that book as a background tab counts); if no pane has that book open it says so.
7. **Contents moves into the pages rail.** The thumbnails toggle opens one rail with two views, Pages and
   Contents, switched by a two-button control at its top. Contents lists the chapters with page numbers, the
   current chapter highlighted as the reader scrolls; clicking one jumps there. The separate Contents button and
   drawer in the PDF strip go away. Page-offset editing stays inside Contents. The rail remembers its view per
   textbook tab.
8. **Each notebook remembers its workspace**: the pane tree and sizes, every pane's tabs and active tab, each
   textbook tab's page, zoom and rail state, each note tab's zoom, which pane is the clip target and which is
   focused. Switching notebooks restores that notebook's workspace. A notebook with no saved workspace opens like
   today: one textbook pane and one note pane side by side (the last open book and note), or one note pane or an
   empty workspace if there is no book.
9. **Notebook manager.** Opened from the notebook name at the top of the tree ("Manage notebooks…" in the existing
   dropdown). Lists every remembered notebook: name, folder, textbook and note counts, last opened. Per row:
   Open, Rename, Remove; footer: New notebook. Rename changes the **display name** (see Calls). Remove only forgets
   it in this list; the folder and its files are never touched, and the footer says so. The open notebook cannot
   be removed. The existing quick dropdown stays.
10. **Quick fixes already shipped** (search starts at the next match; the notes page is a fixed-size Letter sheet)
    stay as they are and must keep working inside panes.

## Non-goals

- The highlight library redesign. It is its own project. The library stays a side bar on the right as built; it
  keeps working against whichever textbook pane is focused (see Calls).
- Text boxes on the notes page, drawn tab stops that apply to sections of the page, free-form ink or drawing.
- Detached windows, multiple notebooks open at once, split views of one note, syncing workspaces between machines.
- Changes to what is stored in `notes.json` and `annotations.json`. The workspace is stored per notebook on this
  machine only (as `pdfnotes.open` is today).
- Changing the tree's layout, the ribbon, the ruler, search behaviour or highlight colours.

## Anti-goals (a failure even if it technically works)

- **Losing or overwriting notes.** Two editors on one note, a close that drops unsaved edits, or a notebook switch
  that discards the live note. The existing save queue must still flush before a note closes, moves between
  panes, or the notebook changes.
- **Drag that does not work in the real app.** Tauri's webview can intercept HTML5 drag-and-drop. Build the drags
  on pointer events (as the existing pane resize does), not the HTML5 drag API, and verify in the real window.
- A workspace that jams: panes squeezed to unusable widths, a resize bar that cannot be grabbed, or a layout that
  cannot be recovered. There must always be a way back to a single pane.
- Dangling references: a saved tab pointing at a deleted note or a missing textbook must be dropped quietly on
  load, never crash or blank the window.
- Slowness: several PDF panes each rendering pages must not freeze scrolling. Pages render only while visible
  (as today), and a textbook's `PDFDocumentProxy` is loaded once and shared by its copies.
- Any student, staff or parent data in tests, fixtures, logs or screenshots (K-12 school account).

## Constraints

- Mac-only Tauri 2, React, TypeScript, TipTap 3, pdfjs-dist 6. vitest picks up only `tests/**/*.test.ts`; React is
  tested with `react-dom/client` plus `act` via `createElement`.
- In-app modals, never `alert`, `confirm` or `prompt`. Async actions show a loading state and block double submits.
- Existing notebooks and their saved `pdfnotes.open` entries must still open (see goal 8's fallback).
- Reuse the existing tokens and classes. Row heights and the 44 px / 30 px control grid from the pane headers
  work stay as built.
- `npm test`, `npm run typecheck` and `npm run build` stay green.

## Approaches considered

1. **Tiling tree with tabs, built in the app (chosen).** A recursive layout (a pane, or a row or column of
   children with size weights) plus tab lists per pane, with pure functions for split, remove, move and resize that
   are unit tested, and React components on top. Cost: the most code, but it is exactly the prototype and we
   control keyboard access, saving and Tauri drag behaviour.
2. **A docking library (for example dockview or react-mosaic).** Less code for splits and drags. Cost: a large
   dependency that brings its own CSS and HTML5 drag handling (the Tauri risk above), is hard to match to the
   app's chrome, and its saved layout format becomes ours. Rejected.
3. **A fixed grid of N columns with tabs per column.** Simplest. Cost: no stacking, and it is not what the owner
   approved. Rejected.

The owner approved approach 1 by approving the prototype; the library alternative was my recommendation against.

## How it works (decided by the owner through the prototype)

- Layout, tab strips, drop zones and their labels, split and close buttons, the resize bars, the clip target chip,
  the Pages / Contents control, and the notebook manager are as in the prototype.
- Focus: clicking in a pane focuses it; the focused pane's active tab has the accent top border.
- Duplicate textbook tabs are numbered "(2)", "(3)" by the order opened.

## Left to the builder

- Where layout and workspace code lives (`src/layout/` and a new workspace module are natural), the exact JSON
  shape of the saved workspace (versioned, validated field by field like `parseLayout`), and the key naming.
- Making the existing single-instance code per pane: `App.tsx` today holds one active book, one `currentPage`,
  one PDF ref, one notes ref, one selection, one travel state, one tool and colour, and one live note. These
  become per-pane state; how is the builder's call. The loaded textbooks (`runtimes`) and `data.highlights` stay
  shared.
- How the fluid side bars (tree, highlights, with their spring animation) and the new workspace share the window
  (`PaneShell` keeps the two side bars; its PDF and notes cards are replaced by the workspace).
- Min and max pane sizes, tab overflow behaviour (scroll, shrink, or a menu), drop-zone geometry details, and the
  keyboard equivalents for splitting and moving tabs, as long as every drag action has one.
- How per-pane zoom replaces the global `zoomPdf` / `zoomNotes` (each tab keeps its own; old global values seed new
  tabs).
- Build order. A sensible one: pure workspace model and tests; single-pane parity through the new model (the app
  behaves as today); tiling UI, drag and resize; persistence; Contents in the rail; notebook manager.

## Calls I made (check these)

1. **One note, one tab.** The prototype let a note sit in two panes. I forbade it because two editors on one note
   lose edits. Opening it again focuses the existing tab.
2. **Tree click opens a tab in the focused pane** (the prototype does this too); there is no double-click.
3. **Clip target is a pane, not a note**, and exactly one exists. The owner's "how do notes tie into the book"
   question was answered by this; if they prefer each textbook pane linked to its own note, that is a change.
4. **Rename is a display name only.** The notebook's folder on disk is not renamed (renaming a folder inside
   OneDrive risks sync conflicts). The name lives with the remembered-notebook entry and may be overwritten if the
   notebook folder name changes elsewhere. The builder should check how the name is derived today.
5. **Remove only forgets.** Matches the app's rule that it never scans or deletes the disk.
6. **Workspace is stored locally, not in the notebook folder.** Keeps `notes.json` and `annotations.json`
   unchanged and avoids sync conflicts; the cost is that a notebook opened on a second machine starts with the
   default layout.
7. **Highlight library follows the focused textbook pane** until the library redesign decides otherwise. If the
   focused pane is a note, it keeps showing the last textbook pane's book.
8. **Drop zones** are my numbers (quarter, fifth); the prototype's feel is the target.
9. **Pointer-event drags, not HTML5 drag-and-drop**, because of the Tauri webview risk.
10. **Non-drag equivalents** for every drag action are my addition, for keyboard users and trackpad accuracy.
11. **Background tabs are rebuilt, not kept alive.** A textbook tab that is not its pane's active tab keeps only
    model state (page, zoom, rail view, search text); its viewer unmounts and is rebuilt from that state when it
    is activated. Scroll position is restored from the page number. Keeps memory flat with many tabs.
12. **Several editors, one save queue.** Each visible note pane has its own editor on its own note page, and one
    note is open in only one tab (goal 5), so editors never touch the same page. The single save queue must carry
    every dirty page (today it carries one live note) and flush all of them before a tab or pane closes, a note
    moves between panes, or the notebook changes. A test must show two open notes saving independently.
13. **Deleting or renaming while open.** Deleting a note or textbook closes every tab showing it (the existing
    delete confirmation already warns the owner) and the pane closes if that was its last tab. Renaming updates
    tab titles at once. A deleted clip target moves per goal 6.
14. **"Focused pane" means last-focused pane**, tracked by the app, not DOM focus. Clicking the tree or the
    library does not change it. It is what tree clicks, the highlight library and Clip to note act on.
15. **Copy numbers** ("(2)", "(3)") use the lowest number not currently in use for that textbook, so closing
    "(2)" and reopening gives "(2)" again.
16. **A name the owner types in the manager wins.** The remembered-notebook entry gets an optional custom name
    that is kept when the notebook is reopened (which today refreshes the entry); with none set, the name is
    derived as it is now.
17. **Migration.** Keep reading the old `pdfnotes.open` entry only when a notebook has no saved workspace, then
    prefer the workspace and leave the old entry alone.
18. **The tab menu is a visible "⋯" button on each tab strip** (so it works with a trackpad and for keyboard
    users), with Split right, Split below and Move to other pane. A right-click opens the same menu. Keyboard
    shortcuts are the builder's call.
