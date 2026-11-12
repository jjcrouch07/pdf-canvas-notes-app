import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { Bold, Italic, List, ListOrdered, Plus, Underline, X } from "lucide-react";
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import { NOTES_ZOOM_MAX, NOTES_ZOOM_MIN } from "../layout/constants";
import { useZoom } from "./panes/useZoom";
import { ZoomControl } from "./panes/ZoomControl";
import type { ContentsEntry } from "../core/toc";
import type { Highlight } from "../core/types";
import { noteExtensions } from "../editor/extensions";
import { replaceDocument } from "../editor/replaceDocument";
import { toolbarState } from "../editor/toolbarState";
import { HIGHLIGHT_DRAG_TYPE } from "./LibraryPane";

export interface NotesHandle {
  insertQuote(h: Highlight): boolean;
  insertTag(attrs: { bookId: string; entryId: string; title: string; page: number }): boolean;
  scrollToQuote(index: number): void;
  scrollToBlock(index: number): void;
}

interface Props {
  tabs: { id: string; title: string }[];
  activeId: string | null;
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
  busy: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  onJump: (highlightId: string) => void;
  onTagJump: (target: { bookId: string; page: number; entryId: string }) => void;
  onChange: (doc: JSONContent) => void;
  ref?: Ref<NotesHandle>;
}

const EMPTY: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export function NotesPane(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const focused = useRef(false);

  const extensions = useMemo(
    () =>
      noteExtensions(
        { onJump: (id) => latest.current.onJump(id), labelOf: (page, bookId) => latest.current.labelFor(bookId, page) },
        { onJump: (t) => latest.current.onTagJump(t), labelOf: (page, bookId) => latest.current.labelFor(bookId, page) },
        { getBook: () => latest.current.getBook(), labelOf: (page) => latest.current.labelFor(latest.current.getBook()?.bookId ?? null, page) },
      ),
    [],
  );

  const editor = useEditor({
    extensions,
    content: props.doc ?? EMPTY,
    onUpdate: ({ editor: e }) => latest.current.onChange(e.getJSON()),
    onFocus: () => { focused.current = true; },
    editorProps: {
      attributes: { class: "notes-editor", "aria-label": "Note" },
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
    replaceDocument(editor, latest.current.doc ?? EMPTY);
    focused.current = false;
  }, [editor, props.resetKey]);

  useEffect(() => { editor?.setEditable(props.activeId !== null); }, [editor, props.activeId]);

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
      if (!e || latest.current.activeId === null) return false;
      const chain = focused.current ? e.chain().focus() : e.chain().focus("end");
      return chain.insertHighlightQuote({ highlightId: h.id, text: h.text, page: h.page, bookId: h.bookId }).run();
    },
    insertTag(attrs) {
      const e = editorRef.current;
      if (!e || latest.current.activeId === null) return false;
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
  }, [zoomApi.wheel, zoomApi.gesture, props.activeId]);

  const run = (fn: (c: ReturnType<NonNullable<typeof editor>["chain"]>) => void) => () => { if (editor) fn(editor.chain().focus()); };
  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the editor's selection when a toolbar button is pressed

  return (
    <section className="col notes-col" aria-label="Notes">
      <div className="tabs" role="tablist">
        {props.tabs.map((t) => (
          <div key={t.id} className={"tab" + (t.id === props.activeId ? " on" : "")} role="tab" aria-selected={t.id === props.activeId}>
            <button className="t" style={{ background: "none", border: "none", padding: 0, fontWeight: "inherit", color: "inherit" }} onClick={() => props.onSelect(t.id)}>{t.title}</button>
            <button className="x" onClick={() => props.onClose(t.id)} aria-label={`Close ${t.title}`}><X size={12} strokeWidth={2.5} /></button>
          </div>
        ))}
        <button className="btn ghost icon" style={{ alignSelf: "center" }} onClick={props.onNew} aria-label="New note" disabled={props.busy}><Plus size={16} strokeWidth={2.5} /></button>
      </div>
      <div className="toolbar" role="toolbar" aria-label="Text formatting">
        <select className="field" aria-label="Paragraph style" style={{ width: 120 }} value={ui?.style ?? "p"} disabled={props.activeId === null}
          onChange={(e) => { const v = e.target.value; const c = editor?.chain().focus(); if (!c) return; (v === "p" ? c.setParagraph() : c.setHeading({ level: Number(v[1]) as 1 | 2 | 3 })).run(); }}>
          <option value="p">Paragraph</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option>
        </select>
        <span className="sep" />
        <button className="btn icon" aria-label="Bold" aria-pressed={ui?.bold} onMouseDown={keep} onClick={run((c) => c.toggleBold().run())} disabled={props.activeId === null}><Bold size={15} strokeWidth={2.5} /></button>
        <button className="btn icon" aria-label="Italic" aria-pressed={ui?.italic} onMouseDown={keep} onClick={run((c) => c.toggleItalic().run())} disabled={props.activeId === null}><Italic size={15} strokeWidth={2.5} /></button>
        <button className="btn icon" aria-label="Underline" aria-pressed={ui?.underline} onMouseDown={keep} onClick={run((c) => c.toggleUnderline().run())} disabled={props.activeId === null}><Underline size={15} strokeWidth={2.5} /></button>
        <span className="sep" />
        <button className="btn icon" aria-label="Bullets" aria-pressed={ui?.bullets} onMouseDown={keep} onClick={run((c) => c.toggleBulletList().run())} disabled={props.activeId === null}><List size={15} strokeWidth={2.5} /></button>
        <button className="btn icon" aria-label="Numbering" aria-pressed={ui?.numbers} onMouseDown={keep} onClick={run((c) => c.toggleOrderedList().run())} disabled={props.activeId === null}><ListOrdered size={15} strokeWidth={2.5} /></button>
      </div>
      <div className="notes-work" ref={workEl}>
        {props.activeId === null ? (
          <div className="welcome"><h2>No note open</h2><p>Pick a note in the tree, or start a new one.</p><button className="btn pri" style={{ justifySelf: "center" }} onClick={props.onNew} disabled={props.busy}>New note</button></div>
        ) : (
          <div className="notes-page" ref={pageEl} style={{ zoom: props.zoom }}><EditorContent editor={editor} /></div>
        )}
      </div>
      <div className="statusbar"><span>{props.activeId === null ? "" : `${ui?.words ?? 0} words`}</span><span className="status-line" role="status">{props.saveLabel}</span><span className="spacer" /><ZoomControl label="notes" value={zoomApi.shown} onStep={zoomApi.step} onFit={() => zoomApi.to(1)} /></div>
    </section>
  );
}
