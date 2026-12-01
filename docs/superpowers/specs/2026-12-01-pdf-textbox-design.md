# Text box on the PDF (a highlight you type into)

## Intent
Place a text box on a textbook page and type in it. The box is a highlight, so it is saved, listed and quoted like one. Today highlights only come from selecting real text.

## Goals
- A "Text box" tool beside Select and Highlight. Click or drag on the PDF to place a box, then type.
- The typed text stays visible on the page.
- Click a box to edit its text; move, resize, delete it.
- It keeps the colour swatch in use and shows in the Marks tab. Quoting it into a note links back to its page.
- Existing notebooks load unchanged.

## Non-goals
Formatting inside the box, ink, text boxes on notes pages.

## Constraints
- No custom Rust; pure logic in `src/core/` with tests in `tests/core/`.
- No `window.alert/confirm/prompt`; delete uses an in-app modal.
- Tests and fixtures use invented text only. No student, staff or parent data.
- Loading and double-submit rules from the global CLAUDE.md apply to any async step.

## Approaches
1. **Reuse `Highlight` (chosen):** the box rect goes in `rects[0]`, the typed text in `text`. Saves, Marks tab and quoting work with little change. A box is told apart by an optional `box: true` key, which older readers ignore.
2. A separate `TextBox` type and list in the notebook file. Cleaner types, but every list, save and quote path needs a second case. Worth it only if boxes later carry formatting.

## Builder decides
Tool icon and shortcut, default box size, how edit/move/resize handles look, how a box with empty text is handled (proposal: discarded on blur).
