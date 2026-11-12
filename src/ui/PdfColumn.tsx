import type { PDFDocumentProxy } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { useState, type Ref } from "react";
import type { ContentsEntry } from "../core/toc";
import type { Highlight } from "../core/types";
import { usePaneShell } from "./panes/PaneShell";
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
  paneRef: Ref<PdfPaneHandle>;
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

const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2, 3];

/** One header, one toolbar, a position strip, the pages, and the Contents drawer. No file tabs. */
export function PdfColumn(p: Props) {
  const shell = usePaneShell();
  const [drawer, setDrawer] = useState(false);
  const [zi, setZi] = useState(2);
  const zoom = ZOOMS[zi];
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
      <div className="posbar">
        <span>Page {p.labelOf(p.currentPage)} · file page {p.currentPage} of {p.pdf.numPages}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button className="btn ghost icon" style={{ height: 20, width: 22 }} onClick={() => setZi((i) => Math.max(0, i - 1))} aria-label="Zoom out" disabled={zi === 0}><Minus size={12} strokeWidth={2.5} /></button>
          {Math.round(zoom * 100)}%
          <button className="btn ghost icon" style={{ height: 20, width: 22 }} onClick={() => setZi((i) => Math.min(ZOOMS.length - 1, i + 1))} aria-label="Zoom in" disabled={zi === ZOOMS.length - 1}><Plus size={12} strokeWidth={2.5} /></button>
        </span>
      </div>
      <PdfPane
        ref={p.paneRef}
        pdf={p.pdf}
        highlights={p.highlights}
        zoom={zoom}
        initialPage={p.initialPage}
        onSelect={p.onSelect}
        onPageClick={p.onPageClick}
        onHighlightClick={p.onHighlightClick}
        onPageChange={p.onPageChange}
      />
      <div className="statusbar"><span>{p.fileName}</span></div>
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
