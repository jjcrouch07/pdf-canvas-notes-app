import type { Editor, JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";

/**
 * Loads another chapter into the editor as a fresh state: no update event, and nothing on the
 * undo stack, so Cmd+Z can never bring back the previous chapter's text.
 */
export function replaceDocument(editor: Editor, json: JSONContent): void {
  const { state } = editor.view;
  const doc = state.schema.nodeFromJSON(json);
  editor.view.updateState(EditorState.create({ schema: state.schema, doc, plugins: state.plugins }));
}
