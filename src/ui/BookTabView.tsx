import type { JSONContent } from "@tiptap/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { HlColor, Highlight, HlRect, Textbook } from "../core/types";
import type { PdfTool } from "../core/pdfTool";
import { contentsEntries, entryChain, type TocEntry } from "../core/toc";
import { defaultBookmarkTitle, sortedBookmarks } from "../core/notebookOps";
import { taggedEntryIds } from "../core/tags";
import { pageFromLabel, pageLabel } from "../core/pageNumbers";
import type { BookTab } from "../workspace/model";
import { PdfColumn } from "./PdfColumn";
import type { BoxActions, PdfPaneHandle, PdfSelection } from "./PdfPane";

export interface BookTabViewProps {
  tab: BookTab;
  book: Textbook;
  /** The loaded runtime of the book. */
  runtime: { pdf: PDFDocumentProxy; labels: (string | null)[] | null; entries: TocEntry[] };
  highlights: Highlight[];
  /** Every note's document, so chapter tags can be marked in the Contents rail. */
  pages: { id: string; doc: JSONContent }[];
  /** Registry of the live PDF handles by tab id; this view registers its own while mounted. */
  pdfRefs: Map<string, PdfPaneHandle>;
  /** True when a selection (from any pane) can be clipped. */
  canClip: boolean;
  tool: PdfTool;
  color: HlColor;
  onTool: (t: PdfTool) => void;
  /** Text box edits; `create` also gets the textbook and returns the new box's id. */
  boxActions: {
    create: (bookId: string, page: number, rect: HlRect) => string;
    text: (id: string, text: string) => void;
    rect: (id: string, rect: HlRect) => void;
    discard: (id: string) => void;
    remove: (id: string) => void;
  };
  onColor: (c: HlColor) => void;
  /** Asks to flash a Contents entry; changing `nonce` re-triggers it. */
  flash?: { entryId: string; nonce: number } | null;
  onSelect: (sel: PdfSelection | null, bookId: string, tabId: string) => void;
  onHighlightClick: (id: string) => void;
  /** Called with the book and file page of a click on a PDF page (the caller checks travel itself using `travel`). */
  onPageClick: (bookId: string, page: number, travel: boolean) => void;
  onPageChange: (tabId: string, page: number) => void;
  onZoomCommit: (tabId: string, zoom: number) => void;
  onClip: () => void;
  onSetOffset: (bookId: string, currentPage: number, printedOfCurrent: number | null) => void;
  onAddEntry: (bookId: string, title: string, printedPage: number) => void;
  /** The tab's search text changed (kept in the model so a rebuilt tab restores it). */
  onSearchChange: (tabId: string, query: string) => void;
  /** Bookmark a file page of the book, or remove its bookmark when it has one. */
  onToggleBookmark: (bookId: string, page: number, title: string) => void;
  onRemoveBookmark: (bookId: string, id: string) => void;
  onRenameBookmark: (bookId: string, id: string, title: string) => void;
  /** The rail view of the tab changed (stored on the tab). */
  onRail: (tabId: string, rail: BookTab["rail"]) => void;
}

const FLASH_MS = 1300;

/** One textbook tab: the PDF column plus the per-tab state (travel, Contents, tags) the old App kept globally. */
export function BookTabView(p: BookTabViewProps) {
  const { tab, book, runtime } = p;
  const [travel, setTravel] = useState(false);
  const [flashEntryId, setFlashEntryId] = useState<string | null>(null);
  const handle = useRef<PdfPaneHandle | null>(null);

  // Mirror the handle into the shared registry for as long as this tab is mounted.
  useEffect(() => {
    const id = tab.id;
    const registry = p.pdfRefs;
    const reg = { get current() { return handle.current; } };
    const stub: PdfPaneHandle = {
      toPage: (n) => reg.current?.toPage(n),
      toHighlight: (hid) => reg.current?.toHighlight(hid),
      zoomStep: (d) => reg.current?.zoomStep(d),
      zoomFit: () => reg.current?.zoomFit(),
    };
    registry.set(id, stub);
    return () => { if (registry.get(id) === stub) registry.delete(id); };
  }, [tab.id, p.pdfRefs]);

  const flashNonce = p.flash?.nonce;
  useEffect(() => {
    if (!p.flash) return;
    const id = p.flash.entryId;
    setFlashEntryId(id);
    const t = window.setTimeout(() => setFlashEntryId((f) => (f === id ? null : f)), FLASH_MS);
    return () => window.clearTimeout(t);
  }, [flashNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const entries = useMemo(() => contentsEntries(runtime.entries, book.manualEntries), [runtime.entries, book.manualEntries]);
  const taggedIds = useMemo(() => taggedEntryIds(p.pages, book.id), [p.pages, book.id]);
  const currentEntryId = entryChain(entries, tab.page)[0]?.id ?? null;
  const labelOf = useCallback(
    (page: number) => pageLabel(page, { labels: runtime.labels, offset: book.pageOffset ?? null }),
    [runtime.labels, book.pageOffset],
  );

  const resolvePage = useCallback(
    (text: string) => pageFromLabel(text, runtime.pdf.numPages, { labels: runtime.labels, offset: book.pageOffset ?? null }),
    [runtime.pdf, runtime.labels, book.pageOffset],
  );

  const marks = useMemo(() => sortedBookmarks(book), [book]);
  const chapterOf = useCallback((page: number) => entryChain(entries, page)[0]?.title ?? "", [entries]);

  // Adding a bookmark opens the Marks rail with its name ready to type.
  const [nameNew, setNameNew] = useState<string | null>(null);
  const pendingPage = useRef<number | null>(null);
  useEffect(() => {
    if (pendingPage.current === null) return;
    const added = marks.find((m) => m.page === pendingPage.current);
    if (!added) return;
    pendingPage.current = null;
    setNameNew(added.id);
  }, [marks]);
  const clearNameNew = useCallback(() => setNameNew(null), []);

  const pageRef = useRef(tab.page);
  pageRef.current = tab.page;
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const cb = useRef(p);
  cb.current = p;

  const onSelect = useCallback((s: PdfSelection | null) => cb.current.onSelect(s, cb.current.book.id, cb.current.tab.id), []);
  const onPageClick = useCallback((page: number) => cb.current.onPageClick(cb.current.book.id, page, travelRef.current), []);
  const onHighlightClick = useCallback((id: string) => cb.current.onHighlightClick(id), []);
  const onPageChange = useCallback((page: number) => cb.current.onPageChange(cb.current.tab.id, page), []);
  const onZoomCommit = useCallback((z: number) => cb.current.onZoomCommit(cb.current.tab.id, z), []);
  const onSearchChange = useCallback((q: string) => cb.current.onSearchChange(cb.current.tab.id, q), []);

  const boxes = useMemo<BoxActions>(() => ({
    create: (page, rect) => cb.current.boxActions.create(cb.current.book.id, page, rect),
    text: (id, t) => cb.current.boxActions.text(id, t),
    rect: (id, r) => cb.current.boxActions.rect(id, r),
    discard: (id) => cb.current.boxActions.discard(id),
    remove: (id) => cb.current.boxActions.remove(id),
  }), []);

  const onRail = useCallback((r: BookTab["rail"]) => cb.current.onRail(cb.current.tab.id, r), []);

  return (
    <PdfColumn
      fileName={book.file}
      pdf={runtime.pdf}
      highlights={p.highlights}
      entries={entries}
      currentEntryId={currentEntryId}
      taggedIds={taggedIds}
      flashEntryId={flashEntryId}
      currentPage={tab.page}
      labelOf={labelOf}
      resolvePage={resolvePage}
      offset={book.pageOffset ?? null}
      hasLabels={!!runtime.labels}
      travel={travel}
      canClip={p.canClip}
      initialPage={tab.page}
      paneRef={handle as MutableRefObject<PdfPaneHandle | null>}
      zoom={tab.zoom}
      onZoomCommit={onZoomCommit}
      tool={p.tool}
      color={p.color}
      onTool={p.onTool}
      boxes={boxes}
      onColor={p.onColor}
      onGoto={(pg) => handle.current?.toPage(pg)}
      onSelect={onSelect}
      onPageClick={onPageClick}
      onHighlightClick={onHighlightClick}
      onPageChange={onPageChange}
      onStep={(d) => handle.current?.toPage(Math.min(runtime.pdf.numPages, Math.max(1, pageRef.current + d)))}
      onTravel={setTravel}
      onClip={p.onClip}
      onGotoEntry={(e) => handle.current?.toPage(e.page)}
      onSetOffset={(printed) => p.onSetOffset(book.id, pageRef.current, printed)}
      onAddEntry={(title, printed) => p.onAddEntry(book.id, title, printed)}
      initialSearch={tab.search}
      onSearchChange={onSearchChange}
      rail={tab.rail}
      onRail={onRail}
      onToggleBookmark={() => {
        const page = pageRef.current;
        if (!marks.some((m) => m.page === page)) { pendingPage.current = page; onRail("marks"); }
        p.onToggleBookmark(book.id, page, defaultBookmarkTitle(chapterOf(page), labelOf(page)));
      }}
      bookmarks={{
        marks, currentPage: tab.page, labelOf, chapterOf,
        onGoto: (pg) => handle.current?.toPage(pg),
        onRemove: (id) => p.onRemoveBookmark(book.id, id),
        onRename: (id, t) => p.onRenameBookmark(book.id, id, t),
        startEditing: nameNew, onEditStarted: clearNameNew,
      }}
    />
  );
}
