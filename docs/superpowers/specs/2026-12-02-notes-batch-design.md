# Notes batch: list fixes, two bugs, five features

Branch: `feature/notes-batch` (long-lived, off `dev`). One branch, built in three groups, each tested and committed separately.

## Intent

The owner's own list after using the app: lists misbehave in an outline, two things are broken, and five things are missing. Everything lands in one branch so it can be hand-tested together.

## Goals / non-goals / anti-goals

- Goals: every item below works in `npm run tauri dev`; old notes and old notebook files still load.
- Non-goals: new list styles beyond today's five; cloud or online spell services; moving PDFs between notebooks.
- Anti-goals: any text, note content or tag leaving the machine (school privacy). No native `alert/confirm/prompt`.

## Group 1: list and editor fixes (owner's words in quotes)

| # | Item | Design |
|---|------|--------|
| 1a | "list markers don't change font" | A list item's marker takes the font family, size and colour of the item's first text, and a new empty item inherits the previous item's text style (carried as stored marks on Enter). |
| 1b | "II. then type 2. doesn't change the list" | Reproduce first (systematic-debugging); today only an empty item whose text is exactly the marker restyles. |
| 1c | "keep a. because it is the same level" | A new nested list remembers the style used at that depth earlier in the same top-level outline and reuses it, falling back to the 1. / a. / i. ladder. |
| 1d | "numbered to bullet keeps the level" | Converting keeps nesting depth; the item stays at its current level. |
| 1e | "`1)` doesn't create a list" | `1)`, `a)`, `i)` etc. start a list. Rendered with `)` via a `listSuffix` attribute and a CSS `@counter-style`. (Builder's call if counter-style fails in WKWebView: fall back to showing `.`.) |
| 1f | "Tab doesn't work after shift-tabbing out" | Reproduce first. Goal: Tab on the paragraph just left by Shift+Tab sinks it back into the list at the level it came from. |

## Group 2: bugs

- **New-section typing jumps to the name field.** Cause found: `Modal.tsx` focus effect depends on `onCancel`, which changes every render. Fix: keep the latest `onCancel` in a ref; focus only on mount. Regression test.
- **Screen drifts left, dead space on the right.** `.panes` is `min-width: 640px; overflow: hidden`, and something scrolls it programmatically. Reproduce in the app first; fix the cause (likely focus or `scrollIntoView` on a hidden-overflow ancestor), not the symptom.

## Group 3: features

- **Name a bookmark.** Bookmarks already carry `title`. Add rename (double-click or menu) in `BookmarksPanel.tsx`, reusing `InlineRename`.
- **Tags (approach 1: free-form).** `tags?: string[]` on `NotePage` and on `NotebookData`. Autocomplete from tags already used in that scope. Notebook tags copied into the recent list (like counts) so the switcher can filter without opening notebooks. Switcher: filter chips. Notes list: "group by tag" toggle. Old files: no tags. Tags normalise by trim + case-insensitive match, shown in first-used spelling.
- **Move a note to another notebook.** Menu entry on a note: pick a notebook, note copies into it, then leaves the source; ordering appended. Chapter tags and quote links point at the source notebook's textbooks, so they cannot follow: the confirm modal says so and they become plain text. Write target first, delete source second, so a failure never loses the note. Loading spinner and disabled buttons while it runs.
- **Typo flagging.** Turn on the web view's native spellcheck in the note editor (red underline, right-click suggestions). Runs on the device; nothing is sent anywhere.
- **Autocorrect.** Spike first in the real app: does the native correction work in the Tauri web view? If not, a small built-in list of common typos (teh, adn, recieve) replaced on space as a TipTap input rule, with Cmd+Z undoing it. Owner approves the spike result before more is built.

## Approaches considered

- Tags: free-form on both (chosen by owner), fixed two fields (rigid), reuse semester sections (conflicts with sections meaning semester).
- Autocorrect: native only (unknown if it works), own list only (misses most typos), native-first with own list as fallback (chosen, my call).

## Constraints

No custom Rust. Pure logic in `src/core/` with tests in `tests/core/`. Old `HANDOFF.md` files stay uncommitted. Fixtures use invented text only.

## Left to the builder

Exact UI for tag chips and the move picker (match the dock style); where `listSuffix` is stored if counter-style fails.

## My calls (please check)

1. Marker font follows the item's first text, not the paragraph default.
2. Moving a note drops cross-notebook links to plain text rather than refusing to move.
3. Autocorrect spike before building; own typo list as fallback.
4. `1)` shows `)` rather than `.`.
5. Tags are case-insensitive, shown as first typed.
