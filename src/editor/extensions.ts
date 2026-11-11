import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { ChapterMention, type ChapterMentionOptions } from "./chapterMention";
import { ChapterTag, type ChapterTagOptions } from "./chapterTag";
import { HighlightQuote, type HighlightQuoteOptions } from "./highlightQuote";
import { StyledOrderedList } from "./orderedListStyle";

/** The note editor's extensions. Pass `mention` to enable the `@` chapter menu. */
export function noteExtensions(
  quote?: Partial<HighlightQuoteOptions>,
  tag?: Partial<ChapterTagOptions>,
  mention?: Partial<ChapterMentionOptions>,
): Extensions {
  const exts: Extensions = [
    StarterKit.configure({ orderedList: false }),
    StyledOrderedList,
    HighlightQuote.configure(quote ?? {}),
    ChapterTag.configure(tag ?? {}),
  ];
  if (mention) exts.push(ChapterMention.configure(mention));
  return exts;
}
