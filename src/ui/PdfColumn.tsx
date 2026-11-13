import type { PDFDocumentProxy } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, ClipboardPaste, Highlighter, MousePointer2, PanelLeft, Route, Search, TableOfContents } from "lucide-react";
import { useState, type RefObject } from "react";
import type { ContentsEntry } from "../core/toc";
import { HL_COLORS, colorVar } from "../core/highlight";
import { parsePageInput } from "../core/pageInput";
import type { Highlight, HlColor } from "../core/types";
import { usePaneShell } from "./panes/PaneShell";
import { ZoomControl } from "./panes/ZoomControl";
import { ContentsDrawer } from "./ContentsDrawer";
import { FindBar } from "./FindBar";
import type { SearchHit } from "../core/pdfSearch";
import { Thumbnails } from "./Thumbnails";
import { PdfPane, type PdfPaneHandle, type PdfSelection } from "./PdfPane";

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
  offset: number | null;
  hasLabels: boolean;
  travel: boolean;
  canClip: boolean;
  initialPage?: number;
  paneRef: RefObject<PdfPaneHandle | null>;
  /** Committed PDF zoom (1 = 100%); 0 means fit once. */
  zoom: number;
  onZoomCommit: (z: number) => void;
  /** The tool a text selection in the PDF uses: Select shows the pop-up, Highlight highlights at once. */
  tool: "select" | "highlight";
  color: HlColor;
  onTool: (t: "select" | "highlight") => void;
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
}


/** Header (strip, navigation row, tools row), the pages, the status bar, and the Contents drawer. No file tabs. */
export function PdfColumn(p: Props) {
  const shell = usePaneShell();
  const [drawer, setDrawer] = useState(false);
  const [zoomShown, setZoomShown] = useState(p.zoom > 0 ? p.zoom : 1);
  // The page box shows what is being typed; null means "follow the page being read".
  const [draft, setDraft] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  /** The live search, for marking matches on the pages. */
  const [search, setSearch] = useState<{ query: string; active: SearchHit | null } | undefined>(undefined);
  const closeFind = () => { setFinding(false); setSearch(undefined); };
  const [thumbs, setThumbs] = useState(() => { try { return localStorage.getItem("pdfnotes.thumbs") === "on"; } catch { return false; } });
  const toggleThumbs = () => {
    setThumbs((on) => {
      try { localStorage.setItem("pdfnotes.thumbs", on ? "off" : "on"); } catch { /* storage unavailable: the choice just lasts this session */ }
      return !on;
    });
  };
  const commitPage = () => {
    const n = parsePageInput(draft ?? "", p.pdf.numPages);
    setDraft(null);
    if (n !== null && n !== p.currentPage) p.onGoto(n);
  };
  return (
    <section className="col pdf-col" aria-label="Textbook">
      <div className="strip">
        <span className="fname">{p.fileName}</span>
        <span className="spacer" />
        <button className="btn ghost icon" aria-pressed={finding} aria-label="Search the textbook" title="Search the textbook" onClick={() => (finding ? closeFind() : setFinding(true))}><Search size={16} strokeWidth={2.2} /></button>
        <button className="btn tint" onClick={() => { if (!drawer) shell.closeFloating("tree"); setDrawer((o) => !o); }} aria-expanded={drawer}><TableOfContents size={15} strokeWidth={2.2} />Contents</button>
      </div>
      <div className="toolbar" role="toolbar" aria-label="PDF navigation">
        <button className="btn ghost icon" aria-pressed={thumbs} aria-label="Page thumbnails" title="Page thumbnails" onClick={toggleThumbs}><PanelLeft size={16} strokeWidth={2.2} /></button>
        <span className="sep" />
        <button className="btn icon" onClick={() => p.onStep(-1)} aria-label="Previous page" disabled={p.currentPage <= 1}><ChevronLeft size={16} strokeWidth={2} /></button>
        <span className="pageno">
          <input className="field" aria-label="File page" inputMode="numeric" value={draft ?? String(p.currentPage)}
            onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.currentTarget.select()}
            onBlur={commitPage} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setDraft(null); e.currentTarget.blur(); } }} />
          <span className="of">/ {p.pdf.numPages}</span>
        </span>
        <button className="btn icon" onClick={() => p.onStep(1)} aria-label="Next page" disabled={p.currentPage >= p.pdf.numPages}><ChevronRight size={16} strokeWidth={2} /></button>
        <span className="printed" title="The page number printed on the page">p. {p.labelOf(p.currentPage)}</span>
        <span className="spacer" />
        <button className="btn" aria-pressed={p.travel} onClick={() => p.onTravel(!p.travel)} title="With Travel on, clicking a PDF page opens the notes tagged for that chapter"><Route size={15} strokeWidth={2.2} />Travel</button>
      </div>
      <div className="tb2" role="toolbar" aria-label="PDF tools">
        <span className="tool-seg" role="group" aria-label="Tool">
          <button className="btn ghost icon" aria-pressed={p.tool === "select"} aria-label="Select text" title="Select text" onClick={() => p.onTool("select")}><MousePointer2 size={15} strokeWidth={2.2} /></button>
          <button className="btn ghost icon" aria-pressed={p.tool === "highlight"} aria-label="Highlight" title="Highlight" onClick={() => p.onTool("highlight")}><Highlighter size={15} strokeWidth={2.2} /></button>
        </span>
        <span className="sep" />
        <span className="swatches" role="group" aria-label="Highlight colour">
          {HL_COLORS.map((c) => (
            <button key={c} className="sw" aria-label={`${c[0].toUpperCase()}${c.slice(1)} highlight`} aria-pressed={p.color === c} style={{ background: colorVar(c) }} onClick={() => { p.onColor(c); p.onTool("highlight"); }} />
          ))}
        </span>
        <span className="spacer" />
        <button className="btn pri" onClick={p.onClip} disabled={!p.canClip} title={p.canClip ? undefined : "Select text in the PDF first"}><ClipboardPaste size={15} strokeWidth={2.2} />Clip to note</button>
      </div>
      <div className="pdf-main">
        {finding && <FindBar pdf={p.pdf} onClose={closeFind} onGoto={(pg) => { if (pg !== p.currentPage) p.onGoto(pg); }} onChange={setSearch} />}
        {thumbs && <Thumbnails pdf={p.pdf} current={p.currentPage} labelOf={p.labelOf} onGo={p.onGoto} />}
      <PdfPane
        ref={p.paneRef}
        pdf={p.pdf}
        highlights={p.highlights}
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
      <ContentsDrawer
        open={drawer}
        entries={p.entries}
        currentEntryId={p.currentEntryId}
        taggedIds={p.taggedIds}
        flashId={p.flashEntryId}
        labelOf={p.labelOf}
        currentPage={p.currentPage}
        offset={p.offset}
        hasLabels={p.hasLabels}
        onGoto={(e) => { p.onGotoEntry(e); setDrawer(false); }}
        onClose={() => setDrawer(false)}
        onSetOffset={p.onSetOffset}
        onAddEntry={p.onAddEntry}
      />
    </section>
  );
}
