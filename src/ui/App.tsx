import type { JSONContent } from "@tiptap/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { copyFile, exists, mkdir, readFile } from "@tauri-apps/plugin-fs";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newId } from "../core/highlight";
import { emptyNotebook, loadNotebook, saveAnnotations, saveNotes, type NotebookFs } from "../core/notebook";
import { pageLabel } from "../core/pageNumbers";
import { findQuotes, nextQuoteIndex, QUOTE_NODE, quotesOnPage, unlinkHighlight } from "../core/quotes";
import { buildChapters, chapterForPage, defaultChapterLevel, resolveOutline, tocLevels, type OutlineSource, type TocEntry } from "../core/toc";
import type { Highlight, NotebookData } from "../core/types";
import { tauriFs } from "../fs/tauriFs";
import { LibraryPane } from "./LibraryPane";
import { Modal } from "./Modal";
import { NotesPane, type NotesHandle } from "./NotesPane";
import { PdfPane, type PdfPaneHandle, type PdfSelection } from "./PdfPane";
import { TocPanel } from "./TocPanel";

interface Session {
  folder: string;
  fs: NotebookFs;
  pdf: PDFDocumentProxy;
  labels: (string | null)[] | null;
  entries: TocEntry[];
}

type SaveState = "idle" | "saving" | "saved" | "error";

function collectIds(doc: JSONContent | undefined, out: Set<string>) {
  if (!doc) return;
  if (doc.type === QUOTE_NODE && typeof doc.attrs?.highlightId === "string") out.add(doc.attrs.highlightId);
  doc.content?.forEach((c) => collectIds(c, out));
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<NotebookData>(emptyNotebook());
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [currentPage, setCurrentPage] = useState(1);
  const [pinnedKey, setPinnedKey] = useState<number | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [leftTab, setLeftTab] = useState<"highlights" | "contents">("highlights");
  const [travel, setTravel] = useState(false);
  const [selection, setSelection] = useState<PdfSelection | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const pdfRef = useRef<PdfPaneHandle>(null);
  const notesRef = useRef<NotesHandle>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const live = useRef<{ key: number; doc: JSONContent } | null>(null);
  const dirty = useRef({ notes: false, ann: false });
  const timer = useRef<number | undefined>(undefined);
  const cycle = useRef(new Map<string, number>());

  const pageCount = session?.pdf.numPages ?? 1;
  const offset = data.settings.pageOffset;
  const labelOf = useCallback(
    (page: number) => pageLabel(page, { labels: session?.labels ?? null, offset }),
    [session, offset],
  );
  const chapters = useMemo(
    () => buildChapters({ entries: session?.entries ?? [], level: data.settings.tocLevel, manual: data.settings.manualChapters, pageCount }),
    [session, data.settings.tocLevel, data.settings.manualChapters, pageCount],
  );
  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;
  const followKey = chapterForPage(chapters, currentPage).key;
  const activeKey = pinnedKey ?? followKey;
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => { setPinnedKey(null); }, [followKey]);
  useEffect(() => { void flushRef.current(); }, [activeKey]);

  const say = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 2600);
  }, []);

  /* ---------------------------------------------------------------- saving */

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const s = sessionRef.current;
    if (!s) return;
    if (live.current) {
      const { key, doc } = live.current;
      live.current = null;
      dataRef.current = { ...dataRef.current, notes: { ...dataRef.current.notes, [String(key)]: doc } };
      setData(dataRef.current);
      dirty.current.notes = true;
    }
    if (!dirty.current.notes && !dirty.current.ann) return;
    setSaveState("saving");
    try {
      if (dirty.current.notes) { dirty.current.notes = false; await saveNotes(s.fs, dataRef.current); }
      if (dirty.current.ann) { dirty.current.ann = false; await saveAnnotations(s.fs, dataRef.current); }
      setSaveState("saved");
    } catch (err) {
      dirty.current = { notes: true, ann: true };
      setSaveState("error");
      setBanner((b) => [...b, `Could not save: ${err instanceof Error ? err.message : String(err)}`]);
    }
  }, []);
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const scheduleSave = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 600);
  }, []);

  useEffect(() => {
    let off: (() => void) | undefined;
    getCurrentWindow().onCloseRequested(async () => { await flushRef.current(); }).then((f) => { off = f; }).catch(() => {});
    return () => off?.();
  }, []);

  const update = (fn: (d: NotebookData) => NotebookData, what: { notes?: boolean; ann?: boolean }) => {
    dataRef.current = fn(dataRef.current);
    setData(dataRef.current);
    if (what.notes) dirty.current.notes = true;
    if (what.ann) dirty.current.ann = true;
    scheduleSave();
  };

  /* --------------------------------------------------------- open / create */

  const guard = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try { await fn(); }
    catch (err) { setBanner((b) => [...b, err instanceof Error ? err.message : String(err)]); }
    finally { setBusy(null); }
  };

  const openFolder = async (folder: string) => {
    await flush();
    const path = `${folder}/book.pdf`;
    if (!(await exists(path))) throw new Error("That folder has no book.pdf. Choose a notebook folder, or use New notebook.");
    const bytes = await readFile(path);
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const labels = await pdf.getPageLabels();
    const entries = await resolveOutline(pdf as unknown as OutlineSource);
    const fs = tauriFs(folder);
    const loaded = await loadNotebook(fs);
    live.current = null;
    dirty.current = { notes: false, ann: false };
    dataRef.current = loaded.data;
    setData(loaded.data);
    setBanner(loaded.warnings);
    setCurrentPage(1);
    setPinnedKey(null);
    setSession({ folder, fs, pdf, labels, entries });
    setSaveState("idle");
  };

  const openNotebook = () => guard("Opening notebook…", async () => {
    const folder = await open({ directory: true, recursive: true, title: "Open a notebook folder" });
    if (typeof folder === "string") await openFolder(folder);
  });

  const newNotebook = () => guard("Creating notebook…", async () => {
    const pdfPath = await open({ multiple: false, directory: false, filters: [{ name: "PDF", extensions: ["pdf"] }], title: "Choose the PDF" });
    if (typeof pdfPath !== "string") return;
    const parent = await open({ directory: true, recursive: true, title: "Choose where the notebook folder goes" });
    if (typeof parent !== "string") return;
    const folder = `${parent}/${(pdfPath.split("/").pop() ?? "notebook").replace(/\.pdf$/i, "")}`;
    if (await exists(`${folder}/book.pdf`)) throw new Error("A notebook with that name already exists there. Use Open notebook instead.");
    await mkdir(folder, { recursive: true });
    await copyFile(pdfPath, `${folder}/book.pdf`);
    await openFolder(folder);
  });

  /* ------------------------------------------------------------- highlights */

  const makeHighlight = (sel: PdfSelection): Highlight => ({ id: newId(), page: sel.page, text: sel.text, rects: sel.rects, created: Date.now() });

  const addHighlight = (sel: PdfSelection): Highlight => {
    const h = makeHighlight(sel);
    update((d) => ({ ...d, highlights: [...d.highlights, h] }), { ann: true });
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    return h;
  };

  const insertAtCursor = (sel: PdfSelection) => {
    const h = addHighlight(sel);
    notesRef.current?.insertQuote(h);
  };

  const docFor = (key: number): JSONContent | undefined =>
    live.current?.key === key ? live.current.doc : dataRef.current.notes[String(key)];

  const openChapter = async (key: number) => {
    if (key === activeKeyRef.current) return;
    await flushRef.current();
    setPinnedKey(key);
    await new Promise((r) => window.setTimeout(r, 80));
  };

  const flash = (id: string) => {
    setFlashId(id);
    window.setTimeout(() => setFlashId((f) => (f === id ? null : f)), 1300);
  };

  const jumpToNotes = async (id: string) => {
    const h = dataRef.current.highlights.find((x) => x.id === id);
    if (!h) return;
    const ch = chapterForPage(chaptersRef.current, h.page);
    const idxs = findQuotes(docFor(ch.key) ?? { type: "doc" }, id);
    if (idxs.length === 0) {
      setLeftTab("highlights");
      flash(id);
      say("That highlight isn't quoted in your notes yet.");
      return;
    }
    const pos = nextQuoteIndex(idxs.length, cycle.current.get(id) ?? null);
    cycle.current.set(id, pos);
    await openChapter(ch.key);
    notesRef.current?.scrollToQuote(idxs[pos]);
  };

  const onPageClick = async (page: number) => {
    if (!travelRef.current) return;
    const ch = chapterForPage(chaptersRef.current, page);
    const first = quotesOnPage(docFor(ch.key) ?? { type: "doc" }, page)[0];
    await openChapter(ch.key);
    if (first) notesRef.current?.scrollToQuote(first.index);
    else notesRef.current?.scrollToTop();
  };

  const confirmDeleteHighlight = () => guard("Deleting…", async () => {
    const id = confirmDelete;
    if (!id) return;
    await flush();
    update((d) => ({
      ...d,
      highlights: d.highlights.filter((h) => h.id !== id),
      notes: Object.fromEntries(Object.entries(d.notes).map(([k, doc]) => [k, unlinkHighlight(doc, id)])),
    }), { notes: true, ann: true });
    await flush();
    setResetNonce((n) => n + 1);
    setConfirmDelete(null);
  });

  const quotedIds = useMemo(() => {
    const ids = new Set<string>();
    Object.values(data.notes).forEach((d) => collectIds(d, ids));
    return ids;
  }, [data.notes]);

  const stableSelect = useCallback((s: PdfSelection | null) => setSelection(s), []);
  const stableHighlightClick = useCallback((id: string) => { void jumpToNotes(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stablePageClick = useCallback((page: number) => { void onPageClick(page); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const level = data.settings.tocLevel ?? defaultChapterLevel(session?.entries ?? []);

  return (
    <div className="app">
      <header className="toolbar">
        <button onClick={newNotebook} disabled={!!busy}>New notebook</button>
        <button onClick={openNotebook} disabled={!!busy}>Open notebook</button>
        <span className="spacer" />
        {busy && <span className="status"><span className="spinner" aria-hidden />{busy}</span>}
        {session && (
          <>
            <label className="travel" title="With Travel on, clicking a PDF page opens that chapter's notes">
              <input type="checkbox" checked={travel} onChange={(e) => setTravel(e.target.checked)} /> Travel
            </label>
            <span className="status">{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Not saved" : ""}</span>
          </>
        )}
      </header>

      {banner.length > 0 && (
        <div className="banner" role="alert">
          {banner.map((b, i) => <p key={i}>{b}</p>)}
          <button onClick={() => setBanner([])}>Dismiss</button>
        </div>
      )}

      {!session ? (
        <main className="welcome">
          <h1>PDF notes</h1>
          <p>Start a notebook from a PDF, or open one you made earlier.</p>
        </main>
      ) : (
        <main className="panes">
          <aside className="left">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={leftTab === "highlights"} onClick={() => setLeftTab("highlights")}>Highlights</button>
              <button role="tab" aria-selected={leftTab === "contents"} onClick={() => setLeftTab("contents")}>Contents</button>
            </div>
            {leftTab === "highlights" ? (
              <LibraryPane
                highlights={data.highlights}
                labelOf={labelOf}
                quotedIds={quotedIds}
                flashId={flashId}
                onJump={(id) => pdfRef.current?.toHighlight(id)}
                onDelete={setConfirmDelete}
              />
            ) : (
              <TocPanel
                entries={session.entries}
                chapters={chapters}
                activeKey={activeKey}
                labelOf={labelOf}
                levels={tocLevels(session.entries)}
                level={level}
                currentPage={currentPage}
                offset={offset}
                onLevel={(l) => update((d) => ({ ...d, settings: { ...d.settings, tocLevel: l } }), { notes: true })}
                onGoto={(p) => pdfRef.current?.toPage(p)}
                onSetOffset={(o) => update((d) => ({ ...d, settings: { ...d.settings, pageOffset: o } }), { notes: true })}
                onAddChapter={(title, page) => update((d) => ({ ...d, settings: { ...d.settings, manualChapters: [...d.settings.manualChapters, { title, page }] } }), { notes: true })}
              />
            )}
          </aside>

          <section className="pdf" aria-label="PDF">
            <PdfPane
              ref={pdfRef}
              pdf={session.pdf}
              highlights={data.highlights}
              onSelect={stableSelect}
              onPageClick={stablePageClick}
              onHighlightClick={stableHighlightClick}
              onPageChange={setCurrentPage}
            />
          </section>

          <section className="notes" aria-label="Chapter notes">
            <div className="notes-head">
              <select value={activeKey} onChange={(e) => void openChapter(Number(e.target.value))} aria-label="Chapter">
                {chapters.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
              </select>
              {pinnedKey !== null && <button onClick={() => setPinnedKey(null)}>Follow PDF</button>}
            </div>
            <NotesPane
              ref={notesRef}
              resetKey={`${activeKey}:${resetNonce}:${session.folder}`}
              doc={data.notes[String(activeKey)]}
              highlights={data.highlights}
              labelOf={labelOf}
              onJump={(id) => pdfRef.current?.toHighlight(id)}
              onChange={(doc) => { live.current = { key: activeKeyRef.current, doc }; scheduleSave(); }}
            />
          </section>
        </main>
      )}

      {selection && (
        <div className="popover" style={{ left: selection.anchor.x, top: selection.anchor.y + 6 }} onMouseDown={(e) => e.preventDefault()}>
          <button onClick={() => addHighlight(selection)}>Highlight</button>
          <button className="primary" onClick={() => insertAtCursor(selection)}>Insert at cursor</button>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      {confirmDelete && (
        <Modal
          title="Delete this highlight?"
          body="Quotes of it in your notes stay as plain text, without the page link."
          confirmLabel="Delete"
          busy={!!busy}
          onConfirm={confirmDeleteHighlight}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
