import type { PDFDocumentProxy } from "pdfjs-dist";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type RefObject } from "react";
import type { ContentsEntry } from "../core/toc";
import type { Highlight } from "../core/types";
import { usePaneShell } from "./panes/PaneShell";
import { ZoomControl } from "./panes/ZoomControl";
import { ContentsDrawer } from "./ContentsDrawer";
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


/** One header, one toolbar, a position strip, the pages, and the Contents drawer. No file tabs. */
export function PdfColumn(p: Props) {
  const shell = usePaneShell();
  const [drawer, setDrawer] = useState(false);
  const [zoomShown, setZoomShown] = useState(p.zoom > 0 ? p.zoom : 1);
  return (
    <section className="col pdf-col" aria-label="Textbook">
      <div className="strip">
        <span className="fname">{p.fileName}</span>
        <span className="spacer" />
        <button className="btn tint" onClick={() => { if (!drawer) shell.closeFloating("tree"); setDrawer((o) => !o); }} aria-expanded={drawer}>Contents</button>
      </div>
      <div className="toolbar">
        <button className="btn icon" onClick={() => p.onStep(-1)} aria-label="Previous page" disabled={p.currentPage <= 1}><ChevronLeft size={16} strokeWidth={2} /></button>
        <span className="mono" style={{ fontSize: 12, minWidth: 40, textAlign: "center" }}>{p.labelOf(p.currentPage)}</span>
        <button className="btn icon" onClick={() => p.onStep(1)} aria-label="Next page" disabled={p.currentPage >= p.pdf.numPages}><ChevronRight size={16} strokeWidth={2} /></button>
        <span className="sep" />
        <span className="swatches" aria-label="Highlight colour"><i style={{ background: "var(--hl)", boxShadow: "0 0 0 2px var(--surface), 0 0 0 4px var(--hl)" }} /></span>
        <span className="spacer" />
        <button className="btn" aria-pressed={p.travel} onClick={() => p.onTravel(!p.travel)} title="With Travel on, clicking a PDF page opens the notes tagged for that chapter">Travel</button>
        <button className="btn pri" onClick={p.onClip} disabled={!p.canClip} title={p.canClip ? undefined : "Select text in the PDF first"}>Clip to note</button>
      </div>
      <PdfPane
        ref={p.paneRef}
        pdf={p.pdf}
        highlights={p.highlights}
        zoom={p.zoom}
        onZoomCommit={p.onZoomCommit}
        onZoomShown={setZoomShown}
        initialPage={p.initialPage}
        onSelect={p.onSelect}
        onPageClick={p.onPageClick}
        onHighlightClick={p.onHighlightClick}
        onPageChange={p.onPageChange}
      />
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
