# Tab stop kinds (left, center, right, decimal)

Status: awaiting owner approval. Size: small-to-medium (editor extension, ruler, tests).

## Intent

Owner types binary/decimal worked examples such as `1111.0010111` over `0.1111` and wants the "." of each line to sit on
one tab stop, so the `0` ends exactly where the "." begins. Today every stop is a left stop, so the text after the tab
starts at the stop and the `0` is stranded at the margin.

## Goals

- Each stop has a kind: left (today's behaviour), center, right, decimal.
- Clicking a stop's marker on the ruler cycles its kind: left -> center -> right -> decimal -> left.
- The ruler marker shows the kind (an "L", centered "T", right "J"-shape, or "T with dot").
- Old notes load unchanged: every existing stop is a left stop.

## Non-goals

- No change to how stops are added, dragged, removed, or pulled across lines (rails keep working).
- No leader dots/lines, no per-kind default stops, no change to the default half-inch tab grid.
- No change to the Tab key in lists and tables (a Tab in a list item still nests it; in a table cell it still moves cell).

## Anti-goals

- Decimal alignment must never read a list marker. Bullets and numbers are drawn by the list, not stored as text, so
  only the text after the tab is measured.
- A typed `1.` or `0.` must not start a numbered list because of this work; the input rules are untouched.

## How alignment works

For a tab at x, find the next stop to the right (unchanged). The tab's width is then set so the following text lands by
kind. "Following text" is everything up to the next tab or the end of the line:

| Kind | Rule |
|------|------|
| left | text starts at the stop (today) |
| center | text is centered on the stop |
| right | text ends at the stop |
| decimal | the first "." in that text sits on the stop; no "." means the text ends at the stop (Word's rule) |

If the text does not fit before the stop (it would need a negative width), the tab collapses to the 4 px minimum, as now.
Layout stays in the existing per-frame pass in `tabNode.ts`, left to right, because each tab depends on the ones before.

## Data

Stops stay `tabStops: number[]` (px, eighth-inch grid) so old files, rails, commands and tests keep working. A second
paragraph attribute, `tabKinds`, maps a stop's px to `center | right | decimal`; a missing entry means left. It is written
only when non-empty. Moving, removing and pulling a stop carry or drop its kind with it. (Builder's call: where one px
value has different kinds on neighbouring lines, they are separate rails.)

## Approaches considered

1. **Decimal stop only.** Smallest; solves the example. Rejected: owner asked for "different alignments", and right and
   center cost little once kinds exist.
2. **Kinds on every stop, click the marker to cycle (chosen by owner).** One concept, no extra toolbar, familiar to Word
   users.
3. **Word-style kind picker at the ruler's left end, then click to place.** Rejected by owner: more UI, two steps.
4. **Change `tabStops` to objects.** Cleanest model but touches every command, the ruler, rails, saved files and tests.
   Rejected for risk; the side map gives the same result.

## Lists, tables

- Tab in a list item or table cell keeps its current meaning. Stops and kinds are still stored on the paragraphs inside
  list items, as `tabRuns` already allows; decimal measures only the paragraph's own text.
- Stops in table cells stay skipped by rails, as now.

## Tests (TDD)

- Pure function for alignment width (kind, tab x, stop, following text width, position of "." in it) in `src/core` or
  `src/editor`, no DOM.
- Kind cycle order; moving, removing, pulling a stop keeps or drops its kind; old file with no `tabKinds` loads as left.
- A paragraph inside a list item with a decimal stop measures only its text (not the number).
- Ruler marker per kind and click-to-cycle, in `tests/ui/ruler.test.ts`.
- Not checked by unit tests: real pixel widths in WKWebView. Owner hand-tests with the `0.1111` / `1111.0010111` example.

## Left to the builder

Marker artwork, exact cursor/hover feedback on the marker, how to measure text widths in the layout pass.

## Privacy

Fixtures use invented text only (numbers like those above). No student, staff or parent data.
