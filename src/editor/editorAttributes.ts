/**
 * Attributes of the note editor's DOM. `spellcheck` uses the Mac's on-device spellchecker (red underlines, right-click
 * suggestions); nothing typed is sent anywhere. Autocorrect is the app's own list (see autocorrect.ts), so it behaves
 * the same everywhere and Backspace undoes it; the system's is switched off so the two never fight.
 */
export const NOTE_EDITOR_ATTRIBUTES: Record<string, string> = {
  class: "notes-editor",
  "aria-label": "Note",
  spellcheck: "true",
  autocorrect: "off",
  autocapitalize: "off",
};
