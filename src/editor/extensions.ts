import type { Extensions } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { ChapterMention, type ChapterMentionOptions } from "./chapterMention";
import { ChapterTag, type ChapterTagOptions } from "./chapterTag";
import { Autocorrect } from "./autocorrect";
import { Indent } from "./indent";
import { Comment, type CommentOptions } from "./commentMark";
import { NoteBox } from "./noteBox";
import { ListContinuation } from "./listContinuation";
import { ListCues } from "./listCues";
import { ListExit } from "./listExit";
import { ListItemFont } from "./listItemFont";
import { Tab } from "./tabNode";
import { ShowSpaces } from "./showSpaces";
import { TabGuard } from "./tabGuard";
import { TabLead } from "./tabLead";
import { TabStops } from "./tabStops";
import { PasteTabStops } from "./pasteTabStops";
import { OptionClickStop } from "./optionClickStop";
import { TEXT_W_PX } from "../ui/ribbon/rulerGeometry";
import { HighlightQuote, type HighlightQuoteOptions } from "./highlightQuote";
import { StyledOrderedList } from "./orderedListStyle";

/** The note editor's extensions. Pass `mention` to enable the `@` chapter menu. */
export function noteExtensions(
  quote?: Partial<HighlightQuoteOptions>,
  tag?: Partial<ChapterTagOptions>,
  mention?: Partial<ChapterMentionOptions>,
  comment?: Partial<CommentOptions>,
): Extensions {
  const exts: Extensions = [
    StarterKit.configure({ orderedList: false, link: { openOnClick: false } }),
    TextStyle, Color, FontFamily, FontSize,
    Highlight.configure({ multicolor: true }), Comment.configure(comment ?? {}),
    TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right"] }),
    Indent, TabStops, OptionClickStop.configure({ maxPx: TEXT_W_PX }), PasteTabStops, Tab, TabLead, TabGuard, ShowSpaces, ListContinuation, ListCues, ListExit, ListItemFont, Autocorrect,
    Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
    StyledOrderedList, NoteBox,
    HighlightQuote.configure(quote ?? {}),
    ChapterTag.configure(tag ?? {}),
  ];
  if (mention) exts.push(ChapterMention.configure(mention));
  return exts;
}
