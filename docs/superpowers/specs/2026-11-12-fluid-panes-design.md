# Fluid panes: resizable, collapsible, independently zoomed

Date: 2026-11-12. Status: prototype approved by the owner ("the prototype feels right"); this
document is awaiting written approval.

Reference implementation: `docs/prototypes/fluid-panes.html`. It is a working throwaway
prototype (vanilla JS, sample data). The owner tuned the feel against it over many rounds, so
where this text and the prototype disagree on a number or a behaviour, the prototype wins and
this text should be fixed. A live copy exists at https://claude.ai/artifact/5nJfDA3eVPCiGuCNjgKJQi
(owner access only; do not rely on it).

## Intent

The app currently shows four fixed columns (`220px 380px 1fr 290px`, `min-width: 1280px`, see
`.app` in `src/styles.css`). The owner finds this rigid: the panes feel stuck to the page. While
reading they want the PDF wide and the notes narrow; while writing, the reverse. They want the
notebook tree and the highlight library out of the way until needed, and the PDF and notes to
zoom independently of how wide their panes are.

The point is feel, not features. The owner rejected the first prototype as "clunky" and approved
a later one only after the motion followed the pointer exactly and settled with the speed the
pointer was released at. A build that has every feature but moves like the first prototype fails.

## Goals

1. Every pane boundary can be dragged. PDF and notes trade width freely.
2. The notebook tree (left) and highlight library (right) can each be **pinned** (docked beside
   their pane) or **unpinned** (collapsed to a thin strip that slides over the neighbouring pane
   on demand and closes by itself).
3. PDF zoom and notes zoom are independent of pane width and of each other.
4. Motion is direct while the pointer is down and physical after release (see Feel).
5. Layout survives a restart.

## Non-goals

- Moving panes to other positions, tabbing or stacking panes, detaching windows.
- Resizing the PDF pane or the notes pane down to a strip. They only trade width (minimums below).
- A hover-to-open behaviour on the strips. The owner explicitly does not want any automatic show.
- Layout presets. The prototype's "Balanced / Read the textbook / Write notes" buttons were
  demo controls, not a feature. (My call; ask if the owner wants them.)
- Touch and trackpad-gesture polish beyond what pointer events give for free.
- Any change to what the panes contain (tree, PDF rendering, editor, library cards).

## Anti-goals (a failure even if it technically works)

- Anything that lags the pointer during a drag, or eases toward it.
- Two controls that do the same job. The owner found a seam arrow plus a sidebar button
  confusing; each side bar has exactly one control, the pin.
- Anything opening on its own. Bars open only on click (or `[` / `]`).
- A pane that can be dragged narrower than its collapsed strip.
- Reflowing or re-rendering the PDF on every drag frame.

## Layout

A window of **cards** separated by 8 px gaps, replacing today's bordered columns: notebook bar,
PDF, notes, highlights. Each card keeps its own chrome (no app header, as in `docs/ui-design.md`).
Visual tokens are the existing ones (teal accent, `#EEF0F4` surface, Atkinson Hyperlegible,
JetBrains Mono). Cards have a 10 px radius; this is a visual change from the current
border-only columns and the owner has seen and approved it in the prototype.

Sizes (px):

| Thing | Default | Min | Max |
|---|---|---|---|
| Strip (collapsed side bar) | 40 | 40 | 40 |
| Notebook bar, open | 220 | 170 | 360 |
| Highlights, open | 290 | 170 | 460 |
| PDF pane | 380 | 240 | whatever leaves notes at its minimum |
| Notes pane | the rest | 260 | none |

The `min-width: 1280px` on `.app` goes away. The smallest working window is about 640 px
(two strips, PDF minimum, notes minimum, gaps). Below that, horizontal scroll is acceptable.

## Side bars: pin, strip, floating

Both side bars behave identically (mirrored). Three states:

- **Pinned (docked).** The bar is in the layout beside its pane. Header shows a pin button,
  highlighted. Clicking it **unpins**, which collapses the bar to the strip.
- **Collapsed (strip).** A 40 px card with a sidebar-icon button and a vertical label
  (the notebook name; "Highlights" plus a count badge). Clicking anywhere on the strip opens
  the bar as **floating**.
- **Floating.** The full bar slides over the neighbouring pane (PDF for the left bar, notes for
  the right), with a shadow, without moving anything underneath. Its header pin button is not
  highlighted. Clicking it **pins**, which docks the bar and shifts the layout. A floating bar
  closes when: the pointer has been outside it (and the strip) for 350 ms, the user clicks
  elsewhere, presses Esc, or picks an item in the tree. A closing bar must not catch clicks.

Nothing opens on hover. A pinned bar never auto-closes.

Left bar header order: pin, notebook switcher. Highlights header order: title and count, then
the pin at the right end. The pin sits in the same screen corner as the strip's button so the
eye does not move.

## Exact appearance (matches the prototype)

Every item here is what the prototype shows. Build to this; do not restyle.

**Window and cards.** A 12 px-radius window with 8 px inner padding. Cards have a 1 px border and
a 10 px radius, white, 8 px apart. Card headers are 40 px tall on the chrome tint (`#EDEFF3`)
with a bottom border; toolbars are 48 px; bottom strips are 26 px on the chrome tint.

**Notebook bar (left, 220 px open).** Header: pin button, then the notebook switcher (name and a
caret). Body: "Textbooks" and "Notes" groups; rows show the name and a small mono `PDF` or `Note`
tag; the open row uses the tint background and bold text. Header padding is 6 px so the pin lines
up with the strip's button.

**PDF card.** Header: file name (mono) left, `Contents` right. Toolbar: previous, next, highlight
swatches, `Clip to note` right. Page area on the surface tint. Bottom strip: page position left
(`Page 4 of 18`, in the app's printed-page form), zoom control right. This changes today's
`PdfColumn`: the `posbar` row under the toolbar and the file name in the bottom `statusbar` are
removed (the file name is already in the header), and the page position and zoom move to the
single bottom strip.

**Notes card.** Tab row (40 px), toolbar row (48 px), the page on the surface tint, bottom strip:
save state and page left, zoom control right.

**Highlights card (right, 290 px open).** Header: title, "14 in Biology 101", then the pin at the
right end. Filter pills (`All`, `This page`, `Unused`). Cards on the surface tint. Bottom strip:
"Drag a highlight into the note".

**Strip (collapsed bar), 40 px wide.** A white card with the sidebar-icon button at the top, then
a vertical label reading bottom to top: the notebook name on the left; on the right a count badge
(accent fill, white mono text) above the vertical word "Highlights". The strip's contents fade out
as the bar widens and the bar's contents fade in over the same 50 px of width, so the two read as
one object. The floating bar is the same card as the docked bar: same width, same contents.

**Pin button.** 18 px pin icon in a 28 px button. Pinned: tint background. Unpinned: no
background. Tooltip: "Unpin bar (float over the PDF)" / "Pin bar (dock beside the PDF)", and the
Highlights equivalents with "notes".

**Floating bar.** Shadow `0 18px 40px rgba(23,32,46,.22), 0 2px 6px rgba(23,32,46,.12)`. It slides
in from its own side while fading in; it is always the full bar width.

**Handles.** 8 px gap with an 18 px grab zone. Grip mark 4 px by 44 px, grey, shown on hover or
keyboard focus; while dragging it is 72 px tall and teal. Col-resize cursor everywhere during a drag.

**Zoom control.** Flat 22 px buttons: `−`, percentage in mono (minimum width 44 px, centred), `+`,
`Fit`. Hover darkens slightly; press scales to 0.94.

**Where the real app has controls the prototype leaves out** (the notebook bar's `New note` and
`Add textbook` buttons, the PDF toolbar's `Travel`, the notes ribbon and ruler, library sort and
colour filters), keep them in place. The prototype is simplified there; it was not a decision to
remove them. Only the differences listed above change.

## Dragging

Handles sit in the 8 px gaps with an 18 px grab zone and a short grip mark on hover or focus.

- **While the pointer is down:** the pane width equals the pointer position, 1:1. No easing, no
  transition. Past a maximum the pane resists (rubber band); the side bars never go narrower
  than the strip, with no give below it.
- **On release (side bars):** a spring carries the width to its resting value, starting at the
  release velocity. Resting value: project the flick with `w + v * 0.099` (v in px/s);
  if that is under 120 collapse to the strip, otherwise rest at the current width clamped to
  170 to max. A slow drag stays where it was left; a quick flick opens or shuts.
- **PDF / notes handle:** no momentum; the pane stops where the pointer stops.
- **Interruptible:** grabbing a handle mid-animation continues from the live position.
- **Keyboard:** handles are focusable separators. Left/right move 16 px (48 with Shift),
  instantly. Enter or double-click toggles: side bars pin/collapse; the PDF/notes handle
  alternates 380 and 640. `[` and `]` toggle the left and right bars. Keyboard actions are
  instant, never animated. Esc closes a floating bar.
- **Reduced motion:** release settles instantly; dragging itself stays 1:1.

Spring: critically damped (no bounce), response 0.34 s, semi-implicit integration at sub-steps
of half a frame, clamped frame time. Exact constants are in the prototype's `tick()`.

## Zoom

Each of the PDF pane and the notes pane has its own controls at the right end of its bottom
strip, exactly as in the prototype: `−`, the percentage, `+`, `Fit`. Ctrl or Cmd plus wheel (and
trackpad pinch, which arrives as Ctrl+wheel) zooms the pane under the pointer.

- Zoom never changes when a pane is resized, and resizing never changes zoom.
- PDF: 100% is the page's natural width. Steps: 25, 33, 50, 60, 75, 90, 100, 110, 125, 150,
  175, 200, 250, 300, 400 percent (clamped 25 to 400). A page wider than its pane scrolls
  sideways; narrower is centred. `Fit` sets zoom so the page fills the pane width at that moment.
- Notes: 100% is today's text size. Clamped 60 to 220 percent. `Fit` resets to 100%.
- Button and `Fit` changes animate on the same spring; wheel zoom is direct.

Today `PdfColumn` keeps a zoom index relative to "fit the column" and `PdfPane` renders the
canvas at `(clientWidth - 32) * zoom`. That coupling is what this removes. Notes have no zoom today.

## Persistence

Pane state is remembered across restarts: pinned or collapsed per side bar, open widths, PDF
width, both zoom levels. It is a property of the window, not of a notebook (my call), stored in
`localStorage` next to the existing `pdfnotes.recent` and `pdfnotes.open` keys under a new key,
read defensively (missing, malformed or out-of-range values fall back to the defaults and are
clamped to the minimums).

## Constraints

- Tauri 2, React 19, TipTap, pdf.js; keep to the existing stack. Mac only.
- Owner's global rules still apply: in-app dialogs (none are needed here), visible focus rings,
  44 px targets where a pointer is not the only input, reduced motion respected, loading
  feedback on async work.
- The app must never push `main` or deploy; local branches merged `--no-ff` into `dev`.
- The prototype is not production code: it is vanilla JS and writes styles directly. It shows
  behaviour and numbers; the build should be idiomatic for this codebase.

## Left to the builder

- Whether to build the drag and spring as a small hook/module or adopt a library. My view: the
  behaviours here (1:1 drag, velocity-seeded settle, strip plus floating overlay, projected
  collapse) are not what panel libraries such as `react-resizable-panels` provide out of the
  box, so a small purpose-built module is likely simpler. I have not checked any library's
  current API; the builder should decide after looking.
- Component structure, CSS organisation, naming, how pane state is exposed to `App.tsx`.
- How to keep PDF canvas work cheap while a pane resizes (the canvas should not re-render per
  frame; with independent zoom it does not need to).
- Test shape. Suggestion: pure functions (spring step, projection and snap decision, rubber
  band, clamping, persistence parsing) unit-tested under vitest; everything visual verified in
  the real Tauri window, because the jsdom render test did not reproduce the earlier crash.

## Acceptance (verify in the real app)

1. Dragging any handle tracks the pointer with no visible lag, in both directions.
2. Flicking a side bar shut collapses it; a slow drag leaves it where released; neither can go
   narrower than the strip.
3. Unpin collapses a bar to its strip; clicking the strip floats it over the neighbouring pane;
   moving away closes it after about 350 ms; pin docks it. Nothing opens on hover.
4. Zoom in the PDF, then widen and narrow its pane: zoom stays. Same for notes.
5. Quit and relaunch: pinned/collapsed state, widths and zoom are restored.
6. No console errors; typecheck and existing tests pass.

## Calls I made (from the builder check; the owner should read these)

These were open questions a builder would hit. None changes what the owner approved in the
prototype, so I settled them; each is easy to reverse.

1. **No notebook or no textbook.** The welcome screen keeps filling the space beside the notebook
   bar, as today. With a notebook but no textbook the PDF card shows its existing empty state.
   Handles, strips and saved layout behave the same either way; the pane shell sits around the
   existing conditional rendering in `App.tsx`.
2. **PDF 100% and wheel zoom.** 100% means the page at pdf.js scale 1 (one PDF point per CSS
   pixel). Button and Fit zoom re-render at the new scale. Wheel and pinch zoom scale the
   existing canvas with a CSS transform while the gesture runs and re-render once it settles,
   so a moment of softness is accepted. The text layer and highlight overlays must stay aligned
   throughout (they read `--scale-factor` at render time today); how is the builder's call.
3. **What notes zoom scales.** The note page content (text, headings, quotes, chips, lists),
   not the tab strip, toolbar or status bar. Saved per window, not per note.
4. **What closes a floating bar.** Any pointer-down outside it and its strip, Esc, picking a
   tree item, or 350 ms with the pointer outside. A drag that starts inside the bar does not
   close it while the button is held. A floating bar does not auto-close by pointer-out while a
   modal or the contents drawer is open; those layers sit above or below as they do today, and
   opening the contents drawer closes a floating left bar.
5. **Contents drawer.** It stays inside the PDF card. The floating left bar draws over the PDF
   card and the drawer.
6. **Saved layout on a different window size.** On launch and on every window resize, widths are
   clamped to the minimums and maximums. The notes pane absorbs window size changes; the PDF
   shrinks only when notes would fall under 260 px. Strips never auto-collapse or auto-open.
7. **Performance bar.** Smooth at 60 Hz and 120 Hz displays. The spring step uses the real frame
   time, so it does not depend on refresh rate; the constants in the prototype are tuned for
   feel, not for one display.
8. **Smaller ones.** `[` and `]` work whenever focus is not in the editor or another text field.
   The Highlights badge is the count already shown in the library header. A notebook with no
   name shows "Notebook" on the strip.
