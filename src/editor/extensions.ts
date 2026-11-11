import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { HighlightMention, type HighlightMentionOptions } from "./highlightMention";
import { HighlightQuote, type HighlightQuoteOptions } from "./highlightQuote";
import { StyledOrderedList } from "./orderedListStyle";

/** The note editor's extensions. Pass `mention` to enable the `@` highlight picker. */
export function noteExtensions(quote?: Partial<HighlightQuoteOptions>, mention?: Partial<HighlightMentionOptions>): Extensions {
  const exts: Extensions = [StarterKit.configure({ orderedList: false }), StyledOrderedList, HighlightQuote.configure(quote ?? {})];
  if (mention) exts.push(HighlightMention.configure(mention));
  return exts;
}
