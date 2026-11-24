import type { PDFDocumentProxy } from "pdfjs-dist";
import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { Bookmark, LayoutGrid, List } from "lucide-react";
import { ContentsPanel, type ContentsPanelProps } from "./ContentsPanel";
import { BookmarksPanel, type BookmarksPanelProps } from "./BookmarksPanel";

interface Props {
  pdf: PDFDocumentProxy;
  /** The file page being read. */
  current: number;
  labelOf: (page: number) => string;
  onGo: (page: number) => void;
  /** Which view the rail shows, and a request to change it. */
  view: "pages" | "toc" | "marks";
  onView: (v: "pages" | "toc" | "marks") => void;
  contents: ContentsPanelProps;
  bookmarks: BookmarksPanelProps;
}

const THUMB_W = 72;

/** The left rail: a Pages / Contents / Marks switch over page thumbnails, the chapter list or the bookmarks. Every page gets a fixed-size placeholder; only the ones near the rail's viewport are drawn. */
export function Thumbnails({ pdf, current, labelOf, onGo, view, onView, contents, bookmarks }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rail.current?.querySelector<HTMLElement>(`[data-thumb="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, view]);
  return (
    <div className={"rail rail-" + view}>
      <div className="rail-seg" role="group" aria-label="Rail view">
        <button type="button" className="btn ghost" aria-label="Pages" title="Pages" aria-pressed={view === "pages"} onClick={() => onView("pages")}><LayoutGrid size={14} strokeWidth={2.2} /><span className="lbl">Pages</span></button>
        <button type="button" className="btn ghost" aria-label="Contents" title="Contents" aria-pressed={view === "toc"} onClick={() => onView("toc")}><List size={14} strokeWidth={2.2} /><span className="lbl">Contents</span></button>
        <button type="button" className="btn ghost" aria-label="Marks" title="Bookmarks" aria-pressed={view === "marks"} onClick={() => onView("marks")}><Bookmark size={14} strokeWidth={2.2} /><span className="lbl">Marks</span>{bookmarks.marks.length > 0 && <span className="cnt">{bookmarks.marks.length}</span>}</button>
      </div>
      {view === "pages" ? (
        <div className="thumbs" ref={rail} role="list" aria-label="Page thumbnails">
          {Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((n) => (
            <Thumb key={n} pdf={pdf} n={n} label={labelOf(n)} active={n === current} root={rail} onGo={onGo} />
          ))}
        </div>
      ) : view === "toc" ? (
        <ContentsPanel {...contents} />
      ) : (
        <BookmarksPanel {...bookmarks} />
      )}
    </div>
  );
}

interface ThumbProps { pdf: PDFDocumentProxy; n: number; label: string; active: boolean; root: RefObject<HTMLDivElement | null>; onGo: (page: number) => void }

const Thumb = memo(function Thumb({ pdf, n, label, active, root, onGo }: ThumbProps) {
  const box = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    if (!near) { c.width = 0; c.height = 0; return; }
    let cancelled = false;
    let task: { cancel(): void } | null = null;
    (async () => {
      const page = await pdf.getPage(n);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const dpr = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: (THUMB_W * dpr) / base.width });
      const off = document.createElement("canvas");
      off.width = Math.floor(viewport.width);
      off.height = Math.floor(viewport.height);
      const rendering = page.render({ canvas: off, canvasContext: off.getContext("2d")!, viewport });
      task = rendering;
      await rendering.promise;
      if (cancelled) return;
      c.width = off.width;
      c.height = off.height;
      c.getContext("2d")?.drawImage(off, 0, 0);
    })().catch(() => {});
    return () => { cancelled = true; task?.cancel(); };
  }, [near, pdf, n]);

  return (
    <button ref={box} type="button" role="listitem" className="thumb" data-thumb={n} aria-label={`Page ${n}`} aria-current={active ? "true" : undefined} onClick={() => onGo(n)}>
      <i><canvas ref={canvas} /></i>
      <span>{label}</span>
    </button>
  );
});
