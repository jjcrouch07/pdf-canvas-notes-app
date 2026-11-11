import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { HighlightQuote, type HighlightQuoteOptions } from "./highlightQuote";
import { StyledOrderedList } from "./orderedListStyle";

/** The note editor's extensions. Task 8 part D adds the `@` mention here. */
export function noteExtensions(quote?: Partial<HighlightQuoteOptions>): Extensions {
  return [StarterKit.configure({ orderedList: false }), StyledOrderedList, HighlightQuote.configure(quote ?? {})];
}
