import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { NOTES_ZOOM_MAX, NOTES_ZOOM_MIN } from "../layout/constants";
import { useZoom } from "./panes/useZoom";
import { ZoomControl } from "./panes/ZoomControl";
import type { ContentsEntry } from "../core/toc";
import type { Highlight } from "../core/types";
import { noteExtensions } from "../editor/extensions";
import { NOTE_EDITOR_ATTRIBUTES } from "../editor/editorAttributes";
import { replaceDocument } from "../editor/replaceDocument";
import { dropStockTables } from "../editor/noteTable/legacy";
import { toolbarState } from "../editor/toolbarState";
import { HIGHLIGHT_DRAG_TYPE } from "./LibraryPane";
import { NotesRibbon } from "./ribbon/NotesRibbon";
import { Ruler } from "./ribbon/Ruler";
import { TabRails } from "./TabRails";
import { useCommentBox } from "./useCommentBox";
import { TEXT_W_PX } from "./ribbon/rulerGeometry";
import { placeCaretAt } from "../editor/placeCaret";
import { blockRange, pullTarget, scopeLabel, stopScope, tabBlocks } from "../editor/tabRuns";

export interface NotesHandle {
  insertQuote(h: Highlight): boolean;
  insertTag(attrs: { bookId: string; entryId: string; title: string; page: number }): boolean;
  scrollToQuote(index: number): void;
  scrollToBlock(index: number): void;
}

interface Props {
  /** The note page this editor shows (one note per instance; the pane's tab strip lists the others). */
  pageId: string;
  /** The pane holding this note. */
  paneId: string;
  /** Changes when the page (or the notebook) changes, so the editor swaps its document. */
  resetKey: string;
  doc: JSONContent | undefined;
  highlights: Highlight[];
  labelFor: (bookId: string | null, page: number) => string;
  getBook: () => { bookId: string; entries: ContentsEntry[] } | null;
  saveLabel: string;
  /** Committed notes zoom, 1 = 100%. */
  zoom: number;
  onZoomCommit: (z: number) => void;
  onJump: (highlightId: string) => void;
  onTagJump: (target: { bookId: string; page: number; entryId: string }) => void;
  onChange: (pageId: string, doc: JSONContent) => void;
  onInsertTag: () => void;
  onInsertQuote: () => void;
  /** There is selected text in the PDF to quote. */
  canQuote: boolean;
  clipTarget: { isTarget: boolean; onSet: () => void } | null;
  ref?: Ref<NotesHandle>;
}

const NO_STOPS: number[] = [];
const EMPTY: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export function NotesPane(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const focused = useRef(false);

  const openNewComment = useRef<(id: string) => void>(() => {});
  const extensions = useMemo(
    () =>
      noteExtensions(
        { onJump: (id) => latest.current.onJump(id), labelOf: (page, bookId) => latest.current.labelFor(bookId, page) },
        { onJump: (t) => latest.current.onTagJump(t), labelOf: (page, bookId) => latest.current.labelFor(bookId, page) },
        { getBook: () => latest.current.getBook(), labelOf: (page) => latest.current.labelFor(latest.current.getBook()?.bookId ?? null, page) },
        { onAdd: (id) => openNewComment.current(id) },
      ),
    [],
  );

  const editor = useEditor({
    extensions,
    content: dropStockTables(props.doc ?? EMPTY),
    onUpdate: ({ editor: e }) => latest.current.onChange(latest.current.pageId, e.getJSON()),
    onFocus: () => { focused.current = true; },
    editorProps: {
      attributes: NOTE_EDITOR_ATTRIBUTES,
      handleDrop: (view, event) => {
        const id = event.dataTransfer?.getData(HIGHLIGHT_DRAG_TYPE);
        const h = id ? latest.current.highlights.find((x) => x.id === id) : undefined;
        if (!h) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.doc.content.size;
        editorRef.current?.chain().insertContentAt(at, { type: "highlightQuote", attrs: { highlightId: h.id, text: h.text, page: h.page, bookId: h.bookId } }).run();
        return true;
      },
    },
  });
  const editorRef = useRef(editor);
  editorRef.current = editor;

  // Swap the document when the page changes (the parent has already saved the old one).
  useEffect(() => {
    if (!editor) return;
    replaceDocument(editor, dropStockTables(latest.current.doc ?? EMPTY));
    focused.current = false;
  }, [editor, props.resetKey]);

  const [ruler, setRuler] = useState(() => { try { return localStorage.getItem("pdfnotes.ruler") !== "off"; } catch { return true; } });
  const setRulerOn = (on: boolean) => { setRuler(on); try { localStorage.setItem("pdfnotes.ruler", on ? "on" : "off"); } catch { /* storage unavailable: the choice just lasts this session */ } };

  const ui = useEditorState({ editor, selector: ({ editor: e }) => toolbarState(e) });

  const flashEl = (el: Element | undefined | null) => {
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.remove("flash-block");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("flash-block");
  };

  useImperativeHandle(props.ref, () => ({
    insertQuote(h) {
      const e = editorRef.current;
      if (!e) return false;
      const chain = focused.current ? e.chain().focus() : e.chain().focus("end");
      return chain.insertHighlightQuote({ highlightId: h.id, text: h.text, page: h.page, bookId: h.bookId }).run();
    },
    insertTag(attrs) {
      const e = editorRef.current;
      if (!e) return false;
      const chain = focused.current ? e.chain().focus() : e.chain().focus("end");
      return chain.insertChapterTag(attrs).run();
    },
    scrollToQuote(index) {
      flashEl(editorRef.current?.view.dom.querySelectorAll("blockquote[data-highlight-quote]")[index]);
    },
    scrollToBlock(index) {
      flashEl(editorRef.current?.view.dom.children[index]);
    },
  }));

  // Zoom scales the note page only (not the tabs, toolbar or status bar). The editor reflows at the live zoom.
  const pageEl = useRef<HTMLDivElement>(null);
  const workEl = useRef<HTMLDivElement>(null);
  const comments = useCommentBox(editor, workEl, pageEl);
  openNewComment.current = comments.openNew;
  const [viewPx, setViewPx] = useState(0);
  const [preview, setPreview] = useState<{ stop: number; a: number; b: number } | null>(null);
  useEditorState({ editor, selector: ({ editor: e }) => (e ? `${e.state.selection.from}:${e.state.selection.to}:${e.state.doc.nodeSize}` : "") });
  const sel = editor && !editor.isDestroyed ? editor.state.selection : null;
  const blocks = useMemo(() => (editor && !editor.isDestroyed ? tabBlocks(editor.state.doc) : []), [editor, editor?.state.doc]);
  const range = sel ? blockRange(blocks, sel.from, sel.to) : null;
  const scopeOf = (stop: number) => (sel ? stopScope(blocks, sel.from, sel.to, stop) : null);
  const [menuStop, setMenuStop] = useState<number | null>(null);
  const [pickedStop, setPickedStop] = useState<{ stop: number; a: number; b: number } | null>(null);
  const activeScope = pickedStop ? ({ ...pickedStop, mode: "column" } as const) : menuStop !== null ? scopeOf(menuStop) : null;
  const [ghost, setGhost] = useState<{ px: number; clientY: number } | null>(null);
  const dropStop = (px: number, clientY: number) => {
    if (!editor) return;
    const t = pullTarget(editor, clientY);
    if (!t) return;
    const { from, to } = editor.state.selection;
    const blocks = tabBlocks(editor.state.doc);
    const inSelection = blocks[t[0]].pos < Math.max(to, from + 1) && blocks[t[1]].pos + blocks[t[1]].size > from;
    if (!inSelection) editor.commands.setTextSelection(blocks[t[0]].pos + 1);
    editor.chain().focus().addTabStopToBlocks({ stop: px, a: t[0], b: t[1] }).run();
  };
  const [scrollLeft, setScrollLeft] = useState(0);
  useEffect(() => {
    const el = workEl.current;
    if (!el) return;
    const measure = () => setViewPx(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const zoomApi = useZoom({
    key: "zoomNotes",
    committed: props.zoom,
    limits: [NOTES_ZOOM_MIN, NOTES_ZOOM_MAX],
    onCommit: props.onZoomCommit,
    paint: (live) => { if (pageEl.current) pageEl.current.style.zoom = String(live); },
  });
  useEffect(() => {
    const el = workEl.current;
    if (!el) return;
    el.addEventListener("wheel", zoomApi.wheel, { passive: false });
    const types = ["gesturestart", "gesturechange", "gestureend"];
    for (const t of types) el.addEventListener(t, zoomApi.gesture, { passive: false });
    return () => {
      el.removeEventListener("wheel", zoomApi.wheel);
      for (const t of types) el.removeEventListener(t, zoomApi.gesture);
    };
  }, [zoomApi.wheel, zoomApi.gesture]);


  return (
    <section className="col notes-col" aria-label="Notes" data-note-pane={props.paneId}>
      <NotesRibbon editor={editor} state={ui} disabled={false} ruler={ruler} onRuler={setRulerOn} onZoomPreset={(z) => zoomApi.to(z)}
        onInsertTag={props.onInsertTag} onInsertQuote={props.onInsertQuote} canQuote={props.canQuote} clipTarget={props.clipTarget} />
      {ruler && (
        <Ruler zoom={zoomApi.shown} viewPx={viewPx} scrollLeft={scrollLeft} indent={ui?.indent ?? 0} tabStops={ui?.tabStops ?? NO_STOPS} tabKinds={ui?.tabKinds} disabled={!editor}
          onIndent={(l) => editor?.chain().focus().setIndent(l).run()}
          onAddTab={(px, kind) => editor?.chain().focus().addTabStop(px, kind).run()}
          onKind={(px, kind) => { const sc = scopeOf(px); if (sc) editor?.chain().focus().setTabStopKindInBlocks({ stop: px, kind, a: sc.a, b: sc.b }).run(); }}
          onRemoveTab={(px) => editor?.chain().focus().removeTabStop(px).run()}
          scopeOf={scopeOf} hasSelection={!!sel && sel.to > sel.from} caretLine={range ? range[0] : null}
          canMatchAbove={!!range && range[0] > 0 && !blocks[range[0] - 1].inTable && blocks[range[0] - 1].stops.length > 0} max={TEXT_W_PX}
          onRemoveScope={(px) => { const sc = scopeOf(px); if (sc) editor?.chain().focus().removeTabStopFromBlocks({ stop: px, a: sc.a, b: sc.b }).run(); }}
          onRemoveLine={(px) => { if (range) editor?.chain().focus().removeTabStopFromBlocks({ stop: px, a: range[0], b: range[0] }).run(); }}
          onPosition={(px, to) => { const sc = scopeOf(px); if (sc) editor?.chain().focus().moveTabStopExact({ from: px, to, a: sc.a, b: sc.b, max: TEXT_W_PX }).run(); }}
          onMatchAbove={() => editor?.chain().focus().matchStopsAbove().run()}
          onPreview={setPreview} onActive={setMenuStop}
          onPull={setGhost} onPullDrop={dropStop} />
      )}
      <div className="notes-work" ref={workEl} onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        onDoubleClick={(e) => {
          const t = e.target as HTMLElement;
          if (!editor || t.closest(".x") || t.closest(".note-box")) return;
          if (placeCaretAt(editor, e.clientX, e.clientY, !!t.closest(".tab-rail"))) e.preventDefault();
        }}>
        <div className="notes-page" ref={pageEl} style={{ zoom: props.zoom }}><div className="editor-wrap"><EditorContent editor={editor} /><TabRails editor={editor} zoom={zoomApi.shown} ghost={ghost} contentPx={TEXT_W_PX} preview={preview} max={TEXT_W_PX} onActive={setPickedStop} /></div></div>
      </div>
      <div className="statusbar"><span>{`${ui?.words ?? 0} words`}</span>{activeScope && <span className="status-scope" aria-live="polite">{scopeLabel(activeScope)}</span>}<span className="status-line" role="status">{props.saveLabel}</span><span className="spacer" /><ZoomControl label="notes" value={zoomApi.shown} onStep={zoomApi.step} onFit={() => zoomApi.to(1)} /></div>
      {comments.node}
    </section>
  );
}
