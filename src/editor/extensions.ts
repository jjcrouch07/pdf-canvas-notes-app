import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { StyledOrderedList } from "./orderedListStyle";

/** The note editor's extensions. Task 8 part C adds the highlight quote and mention here. */
export function noteExtensions(): Extensions {
  return [StarterKit.configure({ orderedList: false }), StyledOrderedList];
}
