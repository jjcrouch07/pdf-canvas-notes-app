import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type MouseEvent, type Ref } from "react";
import { hitTest, pageOfRects, rectsFromClientRects } from "../core/highlight";
import { clipRangeToPage } from "../core/selectionRange";
import type { Highlight, HlRect } from "../core/types";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const NO_HIGHLIGHTS: Highlight[] = [];

export interface PdfSelection {
  page: number;
  text: string;
  rects: HlRect[];
  anchor: { x: number; y: number };
}

export interface PdfPaneHandle {
  toPage(n: number): void;
  toHighlight(id: string): void;
}

interface Props {
  pdf: PDFDocumentProxy;
  highlights: Highlight[];
  onSelect: (sel: PdfSelection | null) => void;
  onPageClick: (page: number, p: { x: number; y: number }) => void;
  onHighlightClick: (id: string) => void;
  onPageChange: (page: number) => void;
  /** 1 = fit the column; the column's zoom buttons change it. */
  zoom?: number;
  /** Scroll here once the first layout is ready (opening a textbook from a chapter tag). */
  initialPage?: number;
  ref?: Ref<PdfPaneHandle>;
}

export const PdfPane = memo(function PdfPane({ pdf, highlights, onSelect, onPageClick, onHighlightClick, onPageChange, zoom = 1, initialPage, ref }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(1.3);
  const ratios = useRef(new Map<number, number>());
  const visible = useRef(new Map<number, number>());

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(200, (el.clientWidth - 32) * zoom));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [zoom]);

  const startPage = useRef(initialPage);
  useEffect(() => {
    if (width > 0 && startPage.current) {
      const n = startPage.current;
      startPage.current = undefined;
      setTimeout(() => scroller.current?.querySelector<HTMLElement>(`[data-page="${n}"]`)?.scrollIntoView({ block: "start" }), 120);
    }
  }, [width]);

  useEffect(() => {
    let cancelled = false;
    pdf.getPage(1).then((p) => {
      if (!cancelled) {
        const v = p.getViewport({ scale: 1 });
        setRatio(v.height / v.width);
      }
    });
    return () => { cancelled = true; };
  }, [pdf]);

  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const reportVisible = useCallback((page: number, r: number) => {
    if (r > 0) visible.current.set(page, r);
    else visible.current.delete(page);
    let best = 0;
    let bestRatio = -1;
    for (const [p, v] of visible.current) if (v > bestRatio || (v === bestRatio && p < best)) { best = p; bestRatio = v; }
    if (best) onPageChangeRef.current(best);
  }, []);
  const setPageRatio = useCallback((n: number, r: number) => { ratios.current.set(n, r); }, []);

  useImperativeHandle(ref, () => ({
    toPage(n) {
      const el = scroller.current?.querySelector<HTMLElement>(`[data-page="${n}"]`);
      el?.scrollIntoView({ block: "start" });
      // Pages above resize once rendered; settle on the target again.
      setTimeout(() => el?.scrollIntoView({ block: "start" }), 300);
    },
    toHighlight(id) {
      const h = latest.current.highlights.find((x) => x.id === id);
      const sc = scroller.current;
      const pageEl = h && sc?.querySelector<HTMLElement>(`[data-page="${h.page}"]`);
      if (!h || !sc || !pageEl) return;
      const go = () => sc.scrollTo({ top: pageEl.offsetTop + (h.rects[0]?.y ?? 0) * pageEl.offsetHeight - 120, behavior: "smooth" });
      go();
      setTimeout(() => {
        go();
        pageEl.querySelectorAll<HTMLElement>(`[data-hid="${id}"]`).forEach((n) => {
          n.classList.remove("flash");
          void n.offsetWidth;
          n.classList.add("flash");
        });
      }, 350);
    },
  }));

  const byPage = useMemo(() => {
    const m = new Map<number, Highlight[]>();
    for (const h of highlights) m.set(h.page, [...(m.get(h.page) ?? []), h]);
    return m;
  }, [highlights]);
  const latest = useRef({ highlights, onSelect, onPageClick, onHighlightClick });
  latest.current = { highlights, onSelect, onPageClick, onHighlightClick };

  useEffect(() => {
    const onMouseUp = () => {
      const sel = window.getSelection();
      const sc = scroller.current;
      if (!sel || !sc || sel.isCollapsed || !sel.anchorNode || !sc.contains(sel.anchorNode)) return latest.current.onSelect(null);
      const startNode = sel.getRangeAt(0).startContainer;
      const startEl = (startNode instanceof Element ? startNode : startNode.parentElement)?.closest<HTMLElement>("[data-page]");
      if (!startEl) return latest.current.onSelect(null);
      const range = clipRangeToPage(sel.getRangeAt(0), startEl);
      const text = range.toString().replace(/\s+/g, " ").trim();
      if (!text) return latest.current.onSelect(null);
      const pages = Array.from(sc.querySelectorAll<HTMLElement>("[data-page]")).map((el) => {
        const b = el.getBoundingClientRect();
        return { page: Number(el.dataset.page), box: { left: b.left, top: b.top, width: b.width, height: b.height } };
      });
      const found = pageOfRects(Array.from(range.getClientRects()), pages);
      if (!found) return latest.current.onSelect(null);
      const rects = rectsFromClientRects(found.rects, found.box);
      if (rects.length === 0) return latest.current.onSelect(null);
      const last = found.rects[found.rects.length - 1];
      latest.current.onSelect({ page: found.page, text, rects, anchor: { x: last.left, y: last.top + last.height } });
    };
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, []);

  const onPageClickInner = useCallback((e: MouseEvent<HTMLDivElement>, page: number) => {
    if (!window.getSelection()?.isCollapsed) return; // the end of a drag-select, not a click
    const b = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
    const hit = hitTest(latest.current.highlights, page, p);
    if (hit) latest.current.onHighlightClick(hit.id);
    else latest.current.onPageClick(page, p);
  }, []);

  return (
    <div className="pdf-scroll" ref={scroller} onScroll={() => latest.current.onSelect(null)}>
      {width > 0 &&
        Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((n) => (
          <PdfPage
            key={n}
            pdf={pdf}
            pageNumber={n}
            width={width}
            ratio={ratios.current.get(n) ?? ratio}
            highlights={byPage.get(n) ?? NO_HIGHLIGHTS}
            root={scroller}
            onRatio={setPageRatio}
            onVisible={reportVisible}
            onClick={onPageClickInner}
          />
        ))}
    </div>
  );
});

interface PageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  ratio: number;
  highlights: Highlight[];
  root: React.RefObject<HTMLDivElement | null>;
  onRatio: (page: number, r: number) => void;
  onVisible: (page: number, ratio: number) => void;
  onClick: (e: MouseEvent<HTMLDivElement>, page: number) => void;
}

const PdfPage = memo(function PdfPage({ pdf, pageNumber, width, ratio, highlights, root, onRatio, onVisible, onClick }: PageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [height, setHeight] = useState(width * ratio);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const far = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "1500px 0px" });
    const seen = new IntersectionObserver(([e]) => onVisible(pageNumber, e.intersectionRatio), { root: root.current, threshold: [0, 0.25, 0.5, 0.75, 1] });
    far.observe(el);
    seen.observe(el);
    return () => { far.disconnect(); seen.disconnect(); onVisible(pageNumber, 0); };
  }, [pageNumber, root, onVisible]);

  useEffect(() => {
    if (!near) {
      if (canvas.current) { canvas.current.width = 0; canvas.current.height = 0; }
      text.current?.replaceChildren();
      return;
    }
    let cancelled = false;
    let task: { cancel(): void } | null = null;
    let layer: { cancel(): void } | null = null;
    (async () => {
      const page = await pdf.getPage(pageNumber);
      if (cancelled || !canvas.current || !text.current) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width });
      onRatio(pageNumber, base.height / base.width);
      setHeight(viewport.height);
      const dpr = window.devicePixelRatio || 1;
      const c = canvas.current;
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      const rendering = page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport, transform: [dpr, 0, 0, dpr, 0, 0] });
      task = rendering;
      const tl = text.current;
      tl.replaceChildren();
      tl.style.setProperty("--scale-factor", String(viewport.scale));
      tl.style.setProperty("--total-scale-factor", String(viewport.scale));
      const textLayer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport });
      layer = textLayer;
      await Promise.allSettled([rendering.promise, textLayer.render()]);
    })().catch(() => {});
    return () => { cancelled = true; task?.cancel(); layer?.cancel(); };
  }, [near, pdf, pageNumber, width, onRatio]);

  return (
    <div className="pdf-page" data-page={pageNumber} ref={box} style={{ width, height: near ? height : width * ratio }} onClick={(e) => onClick(e, pageNumber)}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%" }} />
      <div className="textLayer" ref={text} />
      <div className="hl-layer">
        {highlights.flatMap((h) =>
          h.rects.map((r, i) => (
            <div key={`${h.id}-${i}`} data-hid={h.id} className="hl" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
          )),
        )}
      </div>
    </div>
  );
});
