import type { Extensions } from "@tiptap/core";
import Blockquote from "@tiptap/extension-blockquote";
import Bold from "@tiptap/extension-bold";
import Code from "@tiptap/extension-code";
import CodeBlock from "@tiptap/extension-code-block";
import Heading from "@tiptap/extension-heading";
import Highlight from "@tiptap/extension-highlight";
import HorizontalRule from "@tiptap/extension-horizontal-rule";
import Italic from "@tiptap/extension-italic";
import { BulletList } from "@tiptap/extension-list";
import Strike from "@tiptap/extension-strike";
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

/**
 * Markdown typing shortcuts (`- ` for a bullet, `# ` for a heading, `**bold**` and so on) are turned off: these formats
 * come from the ribbon and the usual Cmd shortcuts only. The numbered-list markers (`1. `, `A. `) and typo autocorrect
 * are this app's own input rules and stay.
 */
const NO_TYPING_RULES = { addInputRules() { return []; } };

/** The note editor's extensions. Pass `mention` to enable the `@` chapter menu. */
export function noteExtensions(
  quote?: Partial<HighlightQuoteOptions>,
  tag?: Partial<ChapterTagOptions>,
  mention?: Partial<ChapterMentionOptions>,
  comment?: Partial<CommentOptions>,
): Extensions {
  const exts: Extensions = [
    StarterKit.configure({
      orderedList: false, link: { openOnClick: false },
      blockquote: false, bold: false, bulletList: false, code: false, codeBlock: false, heading: false, horizontalRule: false, italic: false, strike: false,
    }),
    Blockquote.extend(NO_TYPING_RULES), Bold.extend(NO_TYPING_RULES), BulletList.extend(NO_TYPING_RULES), Code.extend(NO_TYPING_RULES),
    CodeBlock.extend(NO_TYPING_RULES), Heading.extend(NO_TYPING_RULES), HorizontalRule.extend(NO_TYPING_RULES), Italic.extend(NO_TYPING_RULES),
    Strike.extend(NO_TYPING_RULES),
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
