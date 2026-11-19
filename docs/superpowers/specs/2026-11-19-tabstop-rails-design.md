# Tab stop rails (design, small change)

**Intent.** Word's ruler applies tab stops to whatever is selected, and you cannot see afterwards which lines took them. The owner wants the scope visible in the notes themselves. Approved concept: the interactive mockup "Concept A, guide rails" (owner picked it over inline strips, said strips were clunky).

**What changes**
- A stop is drawn as a dotted vertical **rail** through the page, only beside the consecutive lines (paragraphs and headings) that have that stop. A line missing the stop breaks the rail, so gaps are visible.
- **Create:** select lines (normal text selection), then drag a stop off the ruler onto the page and drop it. Dropping inside the selection applies it to every selected line; dropping on an unselected line applies it to that line only and selects it. A plain click on the ruler still adds the stop to the selection.
- **Edit:** drag a rail's round end to cover more or fewer lines, drag the rail sideways to move the stop on all its lines, hover it and press its **×** to remove it from all of them. Double-click is left alone so it can place the caret (see double-click caret).
- The ruler shows only the stops every selected line has.

**Growing below the text.** Dragging a rail's bottom end below the last line adds blank lines as it goes, so a stop can run down into empty space to type in. Pulling back takes away the blank lines that drag added, never lines with content, and never moves the caret.

**Non-goals.** Section strips, literal-space tabs (owner dropped them), tab leaders, non-left stops, keyboard control of rails, rails inside table cells (stops there are measured from the table, not the text column; those lines never join a rail).

**Approaches considered.** (1) Word-style per-selection only: rejected, scope invisible. (2) Strips in the text: rejected by owner as clunky and needs a new block type. (3) Rails over the existing per-paragraph `tabStops` attribute: chosen, no change to the saved note shape.

**Builder calls (mine).** Rails are an overlay beside the editor, not ProseMirror decorations, so they never enter the document. Line order is document order across lists. Rail position is measured from the DOM and divided by the live scale so CSS zoom needs no special case. Dragging live-applies, so one drag can create several undo steps.
