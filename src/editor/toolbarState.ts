import type { Editor } from "@tiptap/core";

export interface ToolbarState {
  bold: boolean; italic: boolean; underline: boolean; bullets: boolean; numbers: boolean;
  style: "h1" | "h2" | "h3" | "p"; words: number;
}

/**
 * What the toolbar shows for the current selection. useEditorState can hand this a destroyed editor
 * (its snapshot keeps the old one after the editor is replaced), and a destroyed editor has no schema,
 * so treat it like no editor.
 */
export function toolbarState(editor: Editor | null): ToolbarState {
  const e = editor && !editor.isDestroyed ? editor : null;
  return {
    bold: !!e?.isActive("bold"), italic: !!e?.isActive("italic"), underline: !!e?.isActive("underline"),
    bullets: !!e?.isActive("bulletList"), numbers: !!e?.isActive("orderedList"),
    style: e?.isActive("heading", { level: 1 }) ? "h1" : e?.isActive("heading", { level: 2 }) ? "h2" : e?.isActive("heading", { level: 3 }) ? "h3" : "p",
    words: (e?.getText().trim().match(/\S+/g) ?? []).length,
  };
}
