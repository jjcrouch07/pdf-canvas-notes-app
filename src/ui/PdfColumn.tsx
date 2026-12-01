import type { PDFDocumentProxy } from "pdfjs-dist";
import { Bookmark, ChevronLeft, ChevronRight, ClipboardPaste, Highlighter, MousePointer2, PanelLeft, Route, Search, Type } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import type { ContentsEntry } from "../core/toc";
import { HL_COLORS, colorVar } from "../core/highlight";
import type { Highlight, HlColor } from "../core/types";
import { ZoomControl } from "./panes/ZoomControl";
import { FindBar } from "./FindBar";
import type { SearchHit } from "../core/pdfSearch";
import { PageBox } from "./PageBox";
import { Thumbnails } from "./Thumbnails";
import type { BookmarksPanelProps } from "./BookmarksPanel";
import { PdfPane, type BoxActions, type PdfPaneHandle, type PdfSelection } from "./PdfPane";
import type { PdfTool } from "../core/pdfTool";

interface Props {
  fileName: string;
  pdf: PDFDocumentProxy;
  highlights: Highlight[];
  entries: ContentsEntry[];
  currentEntryId: string | null;
  taggedIds: Set<string>;
  flashEntryId: string | null;
  currentPage: number;
  labelOf: (page: number) => string;
  /** The file page a typed printed page number means, or null. */
  resolvePage: (text: string) => number | null;
  offset: number | null;
  hasLabels: boolean;
  travel: boolean;
  canClip: boolean;
  initialPage?: number;
  paneRef: RefObject<PdfPaneHandle | null>;
  /** Committed PDF zoom (1 = 100%); 0 means fit once. */
  zoom: number;
  onZoomCommit: (z: number) => void;
  /** The tool in use: Select shows a pop-up for a text selection, Highlight highlights at once, Text box places a box. */
  tool: PdfTool;
  color: HlColor;
  onTool: (t: PdfTool) => void;
  /** Text boxes placed on the pages with the Text box tool. */
  boxes: BoxActions;
  onColor: (c: HlColor) => void;
  /** Go to a file page (from the page box). */
  onGoto: (page: number) => void;
  onSelect: (s: PdfSelection | null) => void;
  onPageClick: (page: number) => void;
  onHighlightClick: (id: string) => void;
  onPageChange: (page: number) => void;
  onStep: (delta: number) => void;
  onTravel: (on: boolean) => void;
  onClip: () => void;
  onGotoEntry: (e: ContentsEntry) => void;
  onSetOffset: (printedOfCurrent: number | null) => void;
  onAddEntry: (title: string, printedPage: number) => void;
  /** Search text to restore: the find bar opens with it. */
  initialSearch?: string;
  /** The find bar's text whenever it changes ("" when the find bar closes). */
  onSearchChange?: (query: string) => void;
  /** The left rail: off, page thumbnails, Contents, or bookmarks. */
  rail: "off" | "pages" | "toc" | "marks";
  onRail: (r: "off" | "pages" | "toc" | "marks") => void;
  /** The bookmarks list for the Marks view. */
  bookmarks: BookmarksPanelProps;
  /** Bookmark the current page, or remove its bookmark. */
  onToggleBookmark: () => void;
}


/** Header (strip, navigation row, tools row), the pages, the status bar, and the left rail (pages or Contents). No file tabs. */
export function PdfColumn(p: Props) {
  const [zoomShown, setZoomShown] = useState(p.zoom > 0 ? p.zoom : 1);
  const [finding, setFinding] = useState(() => !!p.initialSearch);
  /** The live search, for marking matches on the pages. */
  const [search, setSearch] = useState<{ query: string; active: SearchHit | null } | undefined>(undefined);
  const closeFind = () => { setFinding(false); setSearch(undefined); p.onSearchChange?.(""); };
  /** The view the toggle returns to after hiding the rail. */
  const lastView = useRef<"pages" | "toc" | "marks">(p.rail === "off" ? "pages" : p.rail);
  if (p.rail !== "off") lastView.current = p.rail;
  const toggleRail = () => p.onRail(p.rail === "off" ? lastView.current : "off");
  const bookmarked = p.bookmarks.marks.some((m) => m.page === p.currentPage);
  return (
    <section
      className="col pdf-col" aria-label="Textbook" tabIndex={-1}
      onKeyDownCapture={(e) => {
        if (e.nativeEvent.isComposing || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") { e.preventDefault(); p.onToggleBookmark(); }
      }}
    >
      <div className="strip">
        <span className="fname">{p.fileName}</span>
        <span className="spacer" />
        <button className="btn ghost icon star" aria-pressed={bookmarked} aria-label={bookmarked ? "Remove bookmark from this page" : "Bookmark this page"} title={(bookmarked ? "Remove bookmark" : "Bookmark this page") + " (⌘D)"} onClick={p.onToggleBookmark}><Bookmark size={16} strokeWidth={2.2} /></button>
        <button className="btn ghost icon" aria-pressed={finding} aria-label="Search the textbook" title="Search the textbook" onClick={() => (finding ? closeFind() : setFinding(true))}><Search size={16} strokeWidth={2.2} /></button>
      </div>
      <div className="toolbar" role="toolbar" aria-label="PDF navigation">
        <button className="btn ghost icon" aria-pressed={p.rail !== "off"} aria-label="Pages rail" title="Pages and contents" onClick={toggleRail}><PanelLeft size={16} strokeWidth={2.2} /></button>
        <span className="sep" />
        <button className="btn icon" onClick={() => p.onStep(-1)} aria-label="Previous page" disabled={p.currentPage <= 1}><ChevronLeft size={16} strokeWidth={2} /></button>
        <PageBox current={p.currentPage} total={p.pdf.numPages} labelOf={p.labelOf} resolve={p.resolvePage} onGoto={p.onGoto} />
        <button className="btn icon" onClick={() => p.onStep(1)} aria-label="Next page" disabled={p.currentPage >= p.pdf.numPages}><ChevronRight size={16} strokeWidth={2} /></button>
        <span className="spacer" />
        <button className="btn" aria-pressed={p.travel} onClick={() => p.onTravel(!p.travel)} title="With Travel on, clicking a PDF page opens the notes tagged for that chapter"><Route size={15} strokeWidth={2.2} />Travel</button>
      </div>
      <div className="tb2" role="toolbar" aria-label="PDF tools">
        <span className="tool-seg" role="group" aria-label="Tool">
          <button className="btn ghost icon" aria-pressed={p.tool === "select"} aria-label="Select text" title="Select text" onClick={() => p.onTool("select")}><MousePointer2 size={15} strokeWidth={2.2} /></button>
          <button className="btn ghost icon" aria-pressed={p.tool === "highlight"} aria-label="Highlight" title="Highlight" onClick={() => p.onTool("highlight")}><Highlighter size={15} strokeWidth={2.2} /></button>
          <button className="btn ghost icon" aria-pressed={p.tool === "textbox"} aria-label="Text box" title="Text box: click or drag on the page, then type" onClick={() => p.onTool("textbox")}><Type size={15} strokeWidth={2.2} /></button>
        </span>
        <span className="sep" />
        <span className="swatches" role="group" aria-label="Highlight colour">
          {HL_COLORS.map((c) => (
            <button key={c} className="sw" aria-label={`${c[0].toUpperCase()}${c.slice(1)} highlight`} aria-pressed={p.color === c} style={{ background: colorVar(c) }} onClick={() => p.onColor(c)} />
          ))}
        </span>
        <span className="spacer" />
        <button className="btn pri" onClick={p.onClip} disabled={!p.canClip} title={p.canClip ? undefined : "Select text in the PDF first"}><ClipboardPaste size={15} strokeWidth={2.2} />Clip to note</button>
      </div>
      <div className="pdf-main">
        {finding && <FindBar pdf={p.pdf} page={p.currentPage} onClose={closeFind} onGoto={(pg) => { if (pg !== p.currentPage) p.onGoto(pg); }} onChange={setSearch} initialSearch={p.initialSearch} onSearchChange={p.onSearchChange} />}
        {p.rail !== "off" && (
          <Thumbnails
            pdf={p.pdf} current={p.currentPage} labelOf={p.labelOf} onGo={p.onGoto}
            view={p.rail} onView={p.onRail}
            bookmarks={p.bookmarks}
            contents={{
              bookmarkedPages: new Set(p.bookmarks.marks.map((m) => m.page)),
              entries: p.entries, currentEntryId: p.currentEntryId, taggedIds: p.taggedIds, flashId: p.flashEntryId,
              labelOf: p.labelOf, currentPage: p.currentPage, offset: p.offset, hasLabels: p.hasLabels,
              onGoto: p.onGotoEntry, onSetOffset: p.onSetOffset, onAddEntry: p.onAddEntry,
            }}
          />
        )}
      <PdfPane
        ref={p.paneRef}
        pdf={p.pdf}
        highlights={p.highlights}
        tool={p.tool}
        boxes={p.boxes}
        zoom={p.zoom}
        onZoomCommit={p.onZoomCommit}
        onZoomShown={setZoomShown}
        initialPage={p.initialPage}
        search={search}
        onSelect={p.onSelect}
        onPageClick={p.onPageClick}
        onHighlightClick={p.onHighlightClick}
        onPageChange={p.onPageChange}
      />
      </div>
      <div className="statusbar">
        <span>Page {p.labelOf(p.currentPage)} · file page {p.currentPage} of {p.pdf.numPages}</span>
        <span className="spacer" />
        <ZoomControl label="PDF" value={zoomShown} onStep={(d) => p.paneRef.current?.zoomStep(d)} onFit={() => p.paneRef.current?.zoomFit()} />
      </div>
    </section>
  );
}
