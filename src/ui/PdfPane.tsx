import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type Ref } from "react";
import { ClickGuard } from "../core/clickGuard";
import { colorOf, hitTest, pageOfRects, rectsFromClientRects } from "../core/highlight";
import type { SearchHit } from "../core/pdfSearch";
import { locateMatches } from "../core/searchMarks";
import { clipRangeToPage } from "../core/selectionRange";
import { PDF_ZOOM_MAX, PDF_ZOOM_MIN } from "../layout/constants";
import { fitZoom } from "../layout/zoom";
import { useZoom } from "./panes/useZoom";
import type { PdfTool } from "../core/pdfTool";
import { isBox, rectFromDrag } from "../core/textBox";
import type { Highlight, HlRect } from "../core/types";
import { PdfTextBox } from "./PdfTextBox";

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
  /** Zoom to the next button step. */
  zoomStep(dir: 1 | -1): void;
  /** Zoom so the page fills the pane width. */
  zoomFit(): void;
}

const ZOOM_LIMITS = [PDF_ZOOM_MIN, PDF_ZOOM_MAX] as const;

/** What the owner does with text boxes (highlights with `box`). `create` returns the new box's id. */
export interface BoxActions {
  create(page: number, rect: HlRect): string;
  text(id: string, text: string): void;
  rect(id: string, rect: HlRect): void;
  /** An empty box that was never typed into: drop it without asking. */
  discard(id: string): void;
  /** The delete button: the owner confirms first. */
  remove(id: string): void;
}

interface BoxApi {
  create(page: number, rect: HlRect): void;
  startEdit(id: string): void;
  stopEdit(): void;
  draft(id: string, text: string): void;
  text(id: string, text: string): void;
  rect(id: string, rect: HlRect): void;
  discard(id: string): void;
  remove(id: string): void;
}

interface Props {
  pdf: PDFDocumentProxy;
  highlights: Highlight[];
  /** The tool in use; with "textbox", a click or drag on a page places a box. */
  tool?: PdfTool;
  boxes?: BoxActions;
  onSelect: (sel: PdfSelection | null) => void;
  onPageClick: (page: number, p: { x: number; y: number }) => void;
  onHighlightClick: (id: string) => void;
  onPageChange: (page: number) => void;
  /** Committed zoom, 1 = 100% (one PDF point per CSS px). 0 means "fit the pane once, on first display". */
  zoom: number;
  /** Called once a zoom move has settled; the new value is the committed zoom. */
  onZoomCommit: (z: number) => void;
  /** Called as the zoom being shown or headed to changes (for the percentage readout). */
  onZoomShown?: (z: number) => void;
  /** Scroll here once the first layout is ready (opening a textbook from a chapter tag). */
  initialPage?: number;
  /** The live search, so matches can be marked on the pages. */
  search?: { query: string; active: SearchHit | null };
  ref?: Ref<PdfPaneHandle>;
}

export const PdfPane = memo(function PdfPane({ pdf, highlights, tool = "select", boxes, onSelect, onPageClick, onHighlightClick, onPageChange, zoom, onZoomCommit, onZoomShown, initialPage, search, ref }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  /** Width of page 1 at scale 1, in CSS px; 0 until known. */
  const [baseWidth, setBaseWidth] = useState(0);
  const width = zoom > 0 && baseWidth > 0 ? baseWidth * zoom : 0;
  const [ratio, setRatio] = useState(1.3);
  const ratios = useRef(new Map<number, number>());
  const visible = useRef(new Map<number, number>());

  // Zoom: previewed with a transform, rendered once when the motion settles. The reading position (the page at the
  // top of the viewport and how far down it, plus the horizontal centre) is remembered at commit and restored after.
  const previewing = useRef(false);
  const anchor = useRef<{ page: number; frac: number; cx: number } | null>(null);
  const readAnchor = () => {
    const sc = scroller.current;
    if (!sc) return null;
    for (const el of sc.querySelectorAll<HTMLElement>("[data-page]")) {
      if (el.offsetTop + el.offsetHeight > sc.scrollTop) {
        return { page: Number(el.dataset.page), frac: (sc.scrollTop - el.offsetTop) / Math.max(1, el.offsetHeight), cx: (sc.scrollLeft + sc.clientWidth / 2) / Math.max(1, sc.scrollWidth) };
      }
    }
    return null;
  };
  const zoomApi = useZoom({
    key: "zoomPdf",
    committed: zoom > 0 ? zoom : 1,
    limits: ZOOM_LIMITS,
    onCommit: (z) => { anchor.current = readAnchor(); onZoomCommit(z); },
    paint: (live, committed) => {
      const el = pages.current;
      const sc = scroller.current;
      if (!el) return;
      if (live === committed) {
        el.style.transform = "";
        el.style.transformOrigin = "";
        previewing.current = false;
        return;
      }
      if (!previewing.current) {
        // scale about the point at the top and centre of the viewport, so what you are reading stays put
        previewing.current = true;
        if (sc) el.style.transformOrigin = `${sc.scrollLeft + sc.clientWidth / 2 - el.offsetLeft}px ${sc.scrollTop - el.offsetTop}px`;
      }
      el.style.transform = `scale(${live / committed})`;
    },
  });
  const onZoomShownRef = useRef(onZoomShown);
  onZoomShownRef.current = onZoomShown;
  useEffect(() => { onZoomShownRef.current?.(zoomApi.shown); }, [zoomApi.shown]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.addEventListener("wheel", zoomApi.wheel, { passive: false });
    const types = ["gesturestart", "gesturechange", "gestureend"];
    for (const t of types) el.addEventListener(t, zoomApi.gesture, { passive: false });
    return () => {
      el.removeEventListener("wheel", zoomApi.wheel);
      for (const t of types) el.removeEventListener(t, zoomApi.gesture);
    };
  }, [zoomApi.wheel, zoomApi.gesture]);

  const fitTarget = () => fitZoom((scroller.current?.clientWidth ?? 0) - 32, baseWidth, ZOOM_LIMITS);
  // First display with no saved zoom: fit the pane once.
  useEffect(() => {
    if (zoom === 0 && baseWidth > 0) onZoomCommit(fitTarget());
  }, [zoom, baseWidth]); // eslint-disable-line react-hooks/exhaustive-deps -- fit once when the page size becomes known

  // After a committed zoom change, put the remembered reading position back.
  useLayoutEffect(() => {
    const sc = scroller.current;
    const a = anchor.current;
    anchor.current = null;
    if (!sc || !a) return;
    const el = sc.querySelector<HTMLElement>(`[data-page="${a.page}"]`);
    if (el) sc.scrollTop = el.offsetTop + a.frac * el.offsetHeight;
    sc.scrollLeft = a.cx * sc.scrollWidth - sc.clientWidth / 2;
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
        setBaseWidth(v.width);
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
    zoomStep(dir) { zoomApi.step(dir); },
    zoomFit() { zoomApi.to(fitTarget()); },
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
  const clickGuard = useRef(new ClickGuard());
  const latest = useRef({ highlights, onSelect, onPageClick, onHighlightClick, tool, boxes });
  latest.current = { highlights, onSelect, onPageClick, onHighlightClick, tool, boxes };
  const [editing, setEditing] = useState<string | null>(null);
  const boxApi = useMemo<BoxApi>(() => ({
    create: (page, rect) => { const id = latest.current.boxes?.create(page, rect); if (id) setEditing(id); },
    startEdit: (id) => setEditing(id),
    stopEdit: () => setEditing(null),
    draft: (id, text) => latest.current.boxes?.text(id, text),
    text: (id, text) => { setEditing(null); latest.current.boxes?.text(id, text); },
    rect: (id, rect) => latest.current.boxes?.rect(id, rect),
    discard: (id) => { setEditing(null); latest.current.boxes?.discard(id); },
    remove: (id) => { setEditing(null); latest.current.boxes?.remove(id); },
  }), []);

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
      clickGuard.current.selected();
      latest.current.onSelect({ page: found.page, text, rects, anchor: { x: last.left, y: last.top + last.height } });
    };
    const onMouseDown = () => clickGuard.current.pressed();
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mouseup", onMouseUp);
    return () => { document.removeEventListener("mousedown", onMouseDown); document.removeEventListener("mouseup", onMouseUp); };
  }, []);

  const onPageClickInner = useCallback((e: MouseEvent<HTMLDivElement>, page: number) => {
    if (latest.current.tool === "textbox") return; // the pointer-up already placed a box
    if (clickGuard.current.consume()) return; // the click that ends a drag-select, already handled
    if (!window.getSelection()?.isCollapsed) return; // the end of a drag-select, not a click
    const b = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
    const hit = hitTest(latest.current.highlights.filter((h) => !isBox(h)), page, p); // a text box handles its own clicks
    if (hit) latest.current.onHighlightClick(hit.id);
    else latest.current.onPageClick(page, p);
  }, []);

  return (
    <div className="pdf-scroll" ref={scroller} data-tool={tool} onScroll={() => latest.current.onSelect(null)}>
      <div className="pdf-pages" ref={pages}>
      {width > 0 &&
        Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((n) => (
          <PdfPage
            key={n}
            pdf={pdf}
            pageNumber={n}
            width={width}
            ratio={ratios.current.get(n) ?? ratio}
            highlights={byPage.get(n) ?? NO_HIGHLIGHTS}
            tool={tool}
            editingId={editing}
            boxApi={boxApi}
            query={search?.query ?? ""}
            activeIndex={search?.active?.page === n ? search.active.index : null}
            root={scroller}
            onRatio={setPageRatio}
            onVisible={reportVisible}
            onClick={onPageClickInner}
          />
        ))}
      </div>
    </div>
  );
});

interface PageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  ratio: number;
  highlights: Highlight[];
  tool: PdfTool;
  editingId: string | null;
  boxApi: BoxApi;
  /** The search text to mark on this page ("" for none), and which of its matches is the current hit. */
  query: string;
  activeIndex: number | null;
  root: React.RefObject<HTMLDivElement | null>;
  onRatio: (page: number, r: number) => void;
  onVisible: (page: number, ratio: number) => void;
  onClick: (e: MouseEvent<HTMLDivElement>, page: number) => void;
}

const PdfPage = memo(function PdfPage({ pdf, pageNumber, width, ratio, highlights, tool, editingId, boxApi, query, activeIndex, root, onRatio, onVisible, onClick }: PageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  // The page's own height-to-width ratio (known once it has rendered), so its box scales with the zoom at once.
  const [own, setOwn] = useState<number | null>(null);
  // The text layer's own spans and strings (they line up one to one), kept so search matches can be located in them.
  const layerInfo = useRef<{ divs: HTMLElement[]; strs: string[] } | null>(null);
  const [textTick, setTextTick] = useState(0);
  const [marks, setMarks] = useState<{ index: number; rects: HlRect[] }[]>([]);
  const [draft, setDraft] = useState<HlRect | null>(null);
  const plain = useMemo(() => highlights.filter((h) => !isBox(h)), [highlights]);
  const boxes = useMemo(() => highlights.filter(isBox), [highlights]);

  // With the Text box tool, a press on the page starts a box: a click makes one of the default size, a drag spans the corners.
  const startBox = (e: PointerEvent<HTMLDivElement>) => {
    const el = box.current;
    if (tool !== "textbox" || e.button !== 0 || !el || (e.target as Element).closest(".tbox")) return;
    e.preventDefault();
    const b = el.getBoundingClientRect();
    const at = (ev: { clientX: number; clientY: number }) => ({ x: (ev.clientX - b.left) / b.width, y: (ev.clientY - b.top) / b.height });
    const a = at(e);
    setDraft(rectFromDrag(a, a));
    const move = (ev: globalThis.PointerEvent) => setDraft(rectFromDrag(a, at(ev)));
    const up = (ev: globalThis.PointerEvent) => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      setDraft(null);
      boxApi.create(pageNumber, rectFromDrag(a, at(ev)));
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  };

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
      layerInfo.current = null;
      setTextTick((t) => t + 1);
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
      setOwn(base.height / base.width);
      const dpr = window.devicePixelRatio || 1;
      // Render off screen and copy over when done, so re-rendering at a new zoom never shows a blank page.
      const off = document.createElement("canvas");
      off.width = Math.floor(viewport.width * dpr);
      off.height = Math.floor(viewport.height * dpr);
      const rendering = page.render({ canvas: off, canvasContext: off.getContext("2d")!, viewport, transform: [dpr, 0, 0, dpr, 0, 0] });
      task = rendering;
      const tl = text.current;
      tl.replaceChildren();
      tl.style.setProperty("--scale-factor", String(viewport.scale));
      tl.style.setProperty("--total-scale-factor", String(viewport.scale));
      const textLayer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport });
      layer = textLayer;
      await Promise.allSettled([rendering.promise, textLayer.render()]);
      const c = canvas.current;
      if (!cancelled && c && off.width > 0) {
        c.width = off.width;
        c.height = off.height;
        c.getContext("2d")?.drawImage(off, 0, 0);
      }
      if (!cancelled) {
        layerInfo.current = { divs: textLayer.textDivs, strs: textLayer.textContentItemsStr };
        setTextTick((t) => t + 1);
      }
    })().catch(() => {});
    return () => { cancelled = true; task?.cancel(); layer?.cancel(); };
  }, [near, pdf, pageNumber, width, onRatio]);

  // Mark the search matches that are on this page, as rects drawn over it. They are never saved with the notebook.
  useEffect(() => {
    const info = layerInfo.current;
    const el = box.current;
    if (!query || !info || !el) { setMarks((m) => (m.length ? [] : m)); return; }
    const pageBox = el.getBoundingClientRect();
    if (pageBox.width === 0) return;
    const found = locateMatches(info.strs, query).map((pieces, index) => {
      const client: DOMRect[] = [];
      for (const pc of pieces) {
        const node = info.divs[pc.span]?.firstChild;
        if (!node || node.nodeType !== Node.TEXT_NODE) continue;
        const len = node.textContent?.length ?? 0;
        const r = document.createRange();
        r.setStart(node, Math.min(pc.from, len));
        r.setEnd(node, Math.min(pc.to, len));
        client.push(...Array.from(r.getClientRects()));
      }
      return { index, rects: rectsFromClientRects(client, { left: pageBox.left, top: pageBox.top, width: pageBox.width, height: pageBox.height }) };
    });
    setMarks(found.filter((m) => m.rects.length > 0));
  }, [query, textTick, width]);

  // Bring the current hit into view. Waits a moment so it lands after the jump to this page has settled.
  const scrolledFor = useRef("");
  useEffect(() => {
    if (activeIndex === null || !marks.some((m) => m.index === activeIndex)) return;
    const key = `${query}:${activeIndex}`;
    if (scrolledFor.current === key) return;
    const t = window.setTimeout(() => {
      scrolledFor.current = key;
      box.current?.querySelector(".sm.active")?.scrollIntoView({ block: "center", inline: "nearest" });
    }, 400);
    return () => window.clearTimeout(t);
  }, [activeIndex, marks, query]);
  useEffect(() => { if (activeIndex === null) scrolledFor.current = ""; }, [activeIndex]);

  return (
    <div className="pdf-page" data-page={pageNumber} ref={box} style={{ width, height: width * (own ?? ratio) }} onPointerDown={startBox} onClick={(e) => onClick(e, pageNumber)}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%" }} />
      <div className="textLayer" ref={text} />
      <div className="search-layer" aria-hidden>
        {marks.flatMap((m) => m.rects.map((r, i) => (
          <div key={`${m.index}-${i}`} className={"sm" + (m.index === activeIndex ? " active" : "")} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
        )))}
      </div>
      <div className="hl-layer">
        {plain.flatMap((h) =>
          h.rects.map((r, i) => (
            <div key={`${h.id}-${i}`} data-hid={h.id} data-color={colorOf(h)} className="hl" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
          )),
        )}
      </div>
      <div className="box-layer">
        {boxes.map((h) => (
          <PdfTextBox
            key={h.id}
            box={h}
            fontPx={Math.max(8, width * 0.016)}
            editing={editingId === h.id}
            pageEl={() => box.current}
            onStartEdit={boxApi.startEdit}
            onChange={boxApi.text}
            onDiscard={boxApi.discard}
            onRect={boxApi.rect}
            onDelete={boxApi.remove}
            onStopEdit={boxApi.stopEdit}
            onDraft={boxApi.draft}
          />
        ))}
        {draft && <div className="tbox-draft" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }} />}
      </div>
    </div>
  );
});
