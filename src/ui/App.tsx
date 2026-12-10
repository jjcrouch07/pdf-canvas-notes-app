import type { JSONContent } from "@tiptap/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { copyFile, exists, mkdir, readDir, readFile } from "@tauri-apps/plugin-fs";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { focusWindow, useWindowClaims } from "./windows/useWindowClaims";
import { useStorageSync } from "./windows/useStorageSync";
import { installAppMenu } from "./windows/appMenu";
import { openNewWindow } from "./windows/newWindow";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { colorOf, newId } from "../core/highlight";
import { chooseColor, chooseTool, selectionAction, type PdfTool } from "../core/pdfTool";
import { moveBox, newTextBox, setBoxText } from "../core/textBox";
import { reportSelection } from "../core/selectionOwner";
import { emptyNotebook, loadNotebook, saveAnnotations, saveNotes, textbookPath, type NotebookFs } from "../core/notebook";
import {
  addManualEntry, addNote, setNotebookTags, removeBookmark, renameBookmark, toggleBookmark, addTextbook, applyLiveDocs, deleteHighlight, deleteNote, duplicateNote, pagesInOrder, registerUnlistedTextbooks,
  nextHlColor, removeTextbook, renameNote, renameTextbook, setBookOffset, setHighlightColor, uniqueFileName,
} from "../core/notebookOps";
import { createNoteTag, deleteNoteTag, renameNoteTag, toggleNoteTag } from "../core/noteTags";
import { filePageOf, offsetFrom, pageLabel } from "../core/pageNumbers";
import { createQueue } from "../core/queue";
import { QUOTE_NODE, findQuotesAcross, firstSpotOnPage, nextQuoteIndex, quotesOnFilePage } from "../core/quotes";
import { createSection, HIDDEN, hideNotebook, listNotebooks, loadHidden, scanNotebooks, unhideNotebook, type ScannedNotebook } from "../core/notebookFolder";
import { displayName, forgetNotebook, loadNotebooksFolder, loadOpenState, loadRecent, NB_FOLDER, RECENT, renameNotebook, rememberOpenState, saveNotebooksFolder, touchRecent, updateCounts, updateTags, type OpenState, type RecentNotebook } from "../core/recent";
import { nextSpotIndex, spotsForChain } from "../core/tags";
import { contentsEntries, entryChain, resolveOutline, type ContentsEntry, type OutlineSource, type TocEntry } from "../core/toc";
import type { Highlight, HlColor, HlRect, NotebookData, Textbook } from "../core/types";
import { tauriFs } from "../fs/tauriFs";
import { DEFAULT_LAYOUT, clampLayout, loadLayout, saveLayout, type PaneLayout } from "../layout/layoutState";
import {
  activateTab, activeTab, clipTargetOrMessage, NO_CLIP_TARGET, dropItem, dropMissing, emptyWorkspace, findBookTab, focusPane, libraryTab, noteTabFor, openItem, setPage, setRail, setSearch, setZoom, targetNote,
  type Pane, type Tab, type Workspace as Ws,
} from "../workspace/model";
import { loadWorkspace, restoreWorkspace, saveWorkspace } from "../workspace/persist";
import { leaves } from "../workspace/tree";
import { BookTabView } from "./BookTabView";
import { LibraryPane } from "./LibraryPane";
import { Modal } from "./Modal";
import { MoveNoteModal } from "./MoveNoteModal";
import { moveNote } from "../core/moveNote";
import { NotebookTree } from "./NotebookTree";
import { useWorkspaceDrag } from "./workspace/useWorkspaceDrag";
import type { ClipTarget } from "./workspace/PaneView";
import { NotesPane, type NotesHandle } from "./NotesPane";
import { PaneShell } from "./panes/PaneShell";
import type { PdfPaneHandle, PdfSelection } from "./PdfPane";
import { tabBaseTitle, tabTitle } from "./workspace/tabTitle";
import { Workspace } from "./workspace/Workspace";

interface Session { folder: string; name: string; fs: NotebookFs }
interface BookRuntime { pdf: PDFDocumentProxy; labels: (string | null)[] | null; entries: TocEntry[]; release: () => void }
type SaveState = "idle" | "saving" | "saved" | "error";
/** The notebook was not switched because the current one could not be saved. */
class SaveBlocked extends Error {}
interface Toast { text: string; action?: { label: string; run: () => void } }
/** A text selection in a PDF, with the textbook it came from and the tab (`owner`) it was made in. */
interface Clip { sel: PdfSelection; bookId: string; owner: string }

/** The Section dropdown value that means "type a new section name" (a slash can never be in a folder name). */
const NEW_SECTION = "/new";
const store = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const folderName = (folder: string) => folder.replace(/\/+$/, "").split("/").pop() ?? folder;
const fileStem = (path: string) => (path.split("/").pop() ?? "textbook").replace(/\.pdf$/i, "");
const tabCount = (w: Ws) => Object.values(w.panes).reduce((n, p) => n + p.tabs.length, 0);
const NOT_OPEN = "That textbook is not open in any pane.";

function collectIds(doc: JSONContent | undefined, out: Set<string>) {
  if (!doc) return;
  if (doc.type === QUOTE_NODE && typeof doc.attrs?.highlightId === "string") out.add(doc.attrs.highlightId);
  doc.content?.forEach((c) => collectIds(c, out));
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<NotebookData>(emptyNotebook());
  const [runtimes, setRuntimes] = useState<Map<string, BookRuntime>>(new Map());
  /** Textbooks whose PDF could not be opened in this notebook (their tabs say so instead of retrying). */
  const [failedBooks, setFailedBooks] = useState<ReadonlySet<string>>(new Set());
  const [ws, setWs] = useState<Ws>(emptyWorkspace);
  const [selection, setSelection] = useState<Clip | null>(null);
  const [flashHighlightId, setFlashHighlightId] = useState<string | null>(null);
  const [entryFlash, setEntryFlash] = useState<{ tabId: string; entryId: string; nonce: number } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [banner, setBanner] = useState<string[]>([]);
  const claims = useWindowClaims();
  const [busy, setBusy] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [resetNonce, setResetNonce] = useState(0);
  const [notebooksFolder, setNotebooksFolder] = useState<string | null>(() => { const s = store(); return s ? loadNotebooksFolder(s) : null; });
  const [scanned, setScanned] = useState<ScannedNotebook[]>([]);
  const [hidden, setHidden] = useState<string[]>(() => { const s = store(); return s ? loadHidden(s) : []; });
  const [recent, setRecent] = useState<RecentNotebook[]>(() => { const s = store(); return s ? loadRecent(s) : []; });
  // Another window changed the remembered notebooks, the hidden list or the notebooks folder: read them again.
  useStorageSync([RECENT, HIDDEN, NB_FOLDER], () => {
    const s = store();
    if (!s) return;
    setRecent(loadRecent(s));
    setHidden(loadHidden(s));
    setNotebooksFolder(loadNotebooksFolder(s));
  });
  // Saved widths are range-checked but not fitted to this window: the CSS shrinks the panes when the window is narrow, so the saved preference survives a small window.
  const [layout, setLayout] = useState<PaneLayout>(() => { const s = store(); return clampLayout(s ? loadLayout(s) : DEFAULT_LAYOUT, Number.POSITIVE_INFINITY); });
  const changeLayout = useCallback((l: PaneLayout) => { setLayout(l); const s = store(); if (s) saveLayout(s, l); }, []);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  /** The last zoom used seeds new tabs. */
  const commitZoom = useCallback((patch: Partial<Pick<PaneLayout, "zoomPdf" | "zoomNotes">>) => changeLayout({ ...layoutRef.current, ...patch }), [changeLayout]);
  const [renameRequest, setRenameRequest] = useState<{ id: string; nonce: number } | null>(null);
  const notebooks = useMemo(() => listNotebooks(recent, scanned, notebooksFolder, hidden), [recent, scanned, notebooksFolder, hidden]);
  const [moving, setMoving] = useState<{ id: string; title: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ kind: "highlight" | "note" | "book" | "notebook"; id: string } | null>(null);
  /** `section` is "" for none, a section's name, or NEW_SECTION to type a new one in `newSection`. */
  const [nameDialog, setNameDialog] = useState<null | { kind: "notebook"; parent: string; section: string; newSection: string }>(null);
  const sectionNames = useMemo(() => [...new Set(scanned.flatMap((n) => (n.section ? [n.section] : [])))].sort((a, b) => a.localeCompare(b)), [scanned]);

  /** Live PDF viewers by tab id, and live note editors by pane id. */
  const pdfRefs = useRef(new Map<string, PdfPaneHandle>()).current;
  const notesRefs = useRef(new Map<string, NotesHandle>()).current;
  /** Only written by mutateWs / patchWs (and openFolder), so it is never behind a pending change. */
  const wsRef = useRef(ws);
  const dataRef = useRef(data);
  dataRef.current = data;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const runtimesRef = useRef(runtimes);
  runtimesRef.current = runtimes;
  /** Edits not yet folded into `data`, by note page. */
  const liveDocs = useRef(new Map<string, JSONContent>()).current;
  /** Textbook PDFs being opened, so two callers share one load. */
  const loading = useRef(new Map<string, Promise<BookRuntime>>()).current;
  const dirty = useRef({ notes: false, ann: false });
  const locked = useRef({ notes: false, ann: false });
  const timer = useRef<number | undefined>(undefined);
  const cycle = useRef(new Map<string, number>());
  const queue = useRef(createQueue()).current;
  const busyRef = useRef(false);
  const [pdfTool, setPdfTool] = useState<PdfTool>("select");
  const [hlColor, setHlColor] = useState<HlColor>("yellow");
  const pdfToolRef = useRef(pdfTool);
  pdfToolRef.current = pdfTool;
  const hlColorRef = useRef(hlColor);
  hlColorRef.current = hlColor;
  const toastTimer = useRef<number | undefined>(undefined);

  /* ------------------------------------------------------------ small helpers */

  const say = useCallback((text: string, action?: Toast["action"]) => {
    setToast({ text, action });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), action ? 6000 : 2800);
  }, []);
  const copyQuote = useCallback(async (h: Highlight) => {
    try { await navigator.clipboard.writeText(h.text); say("Quote copied"); } catch { say("Could not copy the quote."); }
  }, [say]);
  const warn = useCallback((msg: string) => setBanner((b) => (b.includes(msg) ? b : [...b, msg])), []);

  /** Printed page label for a page of a textbook (the book's offset wins, then PDF page labels, then the file page). */
  const labelFor = useCallback((bookId: string | null, page: number): string => {
    const d = dataRef.current;
    const b = d.books.find((x) => x.id === bookId) ?? (d.books.length === 1 ? d.books[0] : null);
    return pageLabel(page, { labels: (b && runtimesRef.current.get(b.id)?.labels) || null, offset: b?.pageOffset ?? null });
  }, []);

  const entriesFor = useCallback((b: Textbook | null): ContentsEntry[] => {
    if (!b) return [];
    const rt = runtimesRef.current.get(b.id);
    return contentsEntries(rt?.entries ?? [], b.manualEntries);
  }, []);
  const bookById = (id: string | undefined) => (id ? dataRef.current.books.find((x) => x.id === id) ?? null : null);

  const pageList = useMemo(() => pagesInOrder(data).map((p) => ({ id: p.id, doc: p.doc })), [data]);
  const quotedIds = useMemo(() => { const ids = new Set<string>(); pageList.forEach((p) => collectIds(p.doc, ids)); return ids; }, [pageList]);
  const highlightsByBook = useMemo(() => {
    const m = new Map<string, Highlight[]>();
    for (const h of data.highlights) m.set(h.bookId, [...(m.get(h.bookId) ?? []), h]);
    return m;
  }, [data.highlights]);

  const lib = libraryTab(ws);
  const target = targetNote(ws);
  const openBookIds = useMemo(() => new Set(Object.values(ws.panes).flatMap((p) => p.tabs.flatMap((t) => (t.kind === "book" ? [t.bookId] : [])))), [ws.panes]);
  const openPageIds = useMemo(() => new Set(Object.values(ws.panes).flatMap((p) => p.tabs.flatMap((t) => (t.kind === "note" ? [t.pageId] : [])))), [ws.panes]);

  /* ------------------------------------------------------------------ saving */

  /** Folds every pending note edit into `data` (synchronously, not waiting for the disk). True when there was one. */
  const commitLive = useCallback((): boolean => {
    if (liveDocs.size === 0) return false;
    const next = applyLiveDocs(dataRef.current, liveDocs);
    liveDocs.clear();
    dataRef.current = next;
    setData(next);
    dirty.current.notes = true;
    return true;
  }, [liveDocs]);

  /** One save at a time. Resolves false when something could not be saved (the window then stays open). */
  const flush = useCallback(
    (): Promise<boolean> =>
      queue(async () => {
        window.clearTimeout(timer.current);
        const s = sessionRef.current;
        if (!s) return true;
        commitLive();
        const snapshot = dataRef.current;
        let ok = true;
        const attempt = async (what: "notes" | "ann", name: string, save: () => Promise<void>) => {
          if (!dirty.current[what] || locked.current[what]) return;
          dirty.current[what] = false;
          setSaveState("saving");
          try {
            await save();
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (/newer version/.test(msg)) {
              locked.current[what] = true;
              warn(`${name} is from a newer version of this app, so changes to it are not saved.`);
            } else {
              dirty.current[what] = true;
              warn(`Could not save ${name}: ${msg}`);
              ok = false;
            }
          }
        };
        await attempt("notes", "notes.json", () => saveNotes(s.fs, snapshot));
        await attempt("ann", "annotations.json", () => saveAnnotations(s.fs, snapshot));
        setSaveState(ok ? "saved" : "error");
        return ok;
      }),
    [queue, warn, commitLive],
  );
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const scheduleSave = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 600);
  }, []);

  /** Keeps the switcher's "textbooks · notes" counts for the open notebook in step with its data, as it changes. */
  const syncCounts = useCallback((d: NotebookData) => {
    const folder = sessionRef.current?.folder;
    const s = store();
    if (!folder || !s) return;
    updateCounts(s, folder, { books: d.books.length, notes: Object.keys(d.pages).length });
    setRecent(loadRecent(s));
  }, []);

  const update = useCallback((fn: (d: NotebookData) => NotebookData, what: { notes?: boolean; ann?: boolean }) => {
    const before = dataRef.current;
    dataRef.current = fn(dataRef.current);
    setData(dataRef.current);
    if (before.books.length !== dataRef.current.books.length || Object.keys(before.pages).length !== Object.keys(dataRef.current.pages).length) syncCounts(dataRef.current);
    if (what.notes) dirty.current.notes = true;
    if (what.ann) dirty.current.ann = true;
    scheduleSave();
  }, [scheduleSave, syncCounts]);

  /**
   * Every workspace change that can unmount a note editor goes through here: pending edits are folded into `data`
   * first, so closing, moving or replacing a note's tab never loses them.
   */
  const mutateWs = useCallback((fn: (w: Ws) => Ws) => {
    if (commitLive()) scheduleSave();
    const next = fn(wsRef.current);
    if (next === wsRef.current) return;
    wsRef.current = next;
    setWs(next);
  }, [commitLive, scheduleSave]);
  /** For tab state that never unmounts an editor (page, zoom, search). */
  const patchWs = useCallback((fn: (w: Ws) => Ws) => {
    const next = fn(wsRef.current);
    if (next === wsRef.current) return;
    wsRef.current = next;
    setWs(next);
  }, []);

  // The app menu (File > New Window, Cmd+N) is app-wide but its action runs in the window that set it, so every window
  // sets it when it opens and when it gets focus: the menu always belongs to a window that exists. A failure only costs the menu.
  useEffect(() => {
    const install = () => void installAppMenu(() => void openNewWindow().catch((err) => warn(err instanceof Error ? err.message : String(err)))).catch(() => {});
    install();
    window.addEventListener("focus", install);
    return () => window.removeEventListener("focus", install);
  }, [warn]);

  // Flush when the window closes (it stays open if notes could not be saved).
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    getCurrentWindow()
      .onCloseRequested(async (event) => {
        if (!(await flushRef.current())) { event.preventDefault(); return; }
        const s = store();
        const folder = sessionRef.current?.folder;
        if (s && folder) saveWorkspace(s, folder, wsRef.current);
        claims.releaseFolder();
      })
      .then((f) => { if (cancelled) f(); else off = f; })
      .catch(() => {});
    return () => { cancelled = true; off?.(); };
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest?.(".popover, .toolbar, .tb2, .ribbon, .rtabs")) setSelection(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSelection(null); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, []);

  // Remember what is open in this notebook (read when the notebook is opened again; Task 10 replaces this with the saved workspace).
  const openStateKey = JSON.stringify({
    bookId: lib?.bookId ?? null,
    pageIds: leaves(ws.root).flatMap((id) => ws.panes[id]?.tabs.flatMap((t) => (t.kind === "note" ? [t.pageId] : [])) ?? []),
    activePageId: target?.tab.pageId ?? null,
  } satisfies OpenState);
  useEffect(() => {
    const s = store();
    if (s && session) rememberOpenState(s, session.folder, JSON.parse(openStateKey) as OpenState);
  }, [session, openStateKey]);

  // Remember this notebook's panes (debounced; also written when the window closes).
  useEffect(() => {
    const s = store();
    const folder = session?.folder;
    if (!s || !folder) return;
    const t = window.setTimeout(() => saveWorkspace(s, folder, wsRef.current), 300);
    return () => window.clearTimeout(t);
  }, [session, ws]);

  // A deleted note or textbook closes every tab showing it (and a pane left empty).
  useEffect(() => {
    const known = { bookIds: new Set(data.books.map((b) => b.id)), pageIds: new Set(Object.keys(data.pages)) };
    const stale = Object.values(wsRef.current.panes).some((p) => p.tabs.some((t) => (t.kind === "book" ? !known.bookIds.has(t.bookId) : !known.pageIds.has(t.pageId))));
    if (stale) mutateWs((w) => dropMissing(w, known));
  }, [data.books, data.pages, mutateWs]);

  /* ----------------------------------------------------------- busy guard */

  const guard = async (label: string, fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    try { await fn(); }
    catch (err) { warn(err instanceof Error ? err.message : String(err)); }
    finally { busyRef.current = false; setBusy(null); }
  };

  /* ------------------------------------------------------- books and notebooks */

  const loadBook = (folder: string, b: Textbook): Promise<BookRuntime> => {
    const cached = runtimesRef.current.get(b.id);
    if (cached) return Promise.resolve(cached);
    const pending = loading.get(b.id);
    if (pending) return pending;
    const run = (async () => {
      const path = `${folder}/${textbookPath(b)}`;
      if (!(await exists(path))) throw new Error(`${b.title} could not be found at ${textbookPath(b)}. Add it again with Add textbook.`);
      const bytes = await readFile(path);
      const task = pdfjs.getDocument({
        data: bytes,
        wasmUrl: "/pdfjs/wasm/",
        cMapUrl: "/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        iccUrl: "/pdfjs/iccs/",
      });
      const pdf = await task.promise;
      const labels = await pdf.getPageLabels().catch(() => null);
      let outline: TocEntry[] = [];
      try { outline = await resolveOutline(pdf as unknown as OutlineSource); } catch { /* a broken outline just means no contents */ }
      if (sessionRef.current?.folder !== folder) { void task.destroy(); throw new Error(`${b.title} was opened after its notebook closed.`); }
      const rt: BookRuntime = { pdf, labels, entries: outline, release: () => void task.destroy() };
      const next = new Map(runtimesRef.current).set(b.id, rt);
      runtimesRef.current = next;
      setRuntimes(next);
      return rt;
    })().finally(() => loading.delete(b.id));
    loading.set(b.id, run);
    return run;
  };

  /** Loads a textbook for its tabs; a failure is shown on the tab and in the banner (once). */
  const ensureBook = async (folder: string, b: Textbook): Promise<boolean> => {
    try {
      await loadBook(folder, b);
      return true;
    } catch (err) {
      if (sessionRef.current?.folder === folder) {
        setFailedBooks((f) => (f.has(b.id) ? f : new Set(f).add(b.id)));
        warn(err instanceof Error ? err.message : String(err));
      }
      return false;
    }
  };

  // A textbook tab renders once its PDF is loaded: load it for every pane showing a textbook.
  useEffect(() => {
    const s = session;
    if (!s) return;
    for (const pane of Object.values(ws.panes)) {
      const t = activeTab(pane);
      if (t.kind !== "book" || runtimes.has(t.bookId) || failedBooks.has(t.bookId)) continue;
      const b = data.books.find((x) => x.id === t.bookId);
      if (b) void ensureBook(s.folder, b);
    }
  }, [session, ws.panes, runtimes, failedBooks, data.books]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveOrStop = async () => {
    if (!(await flushRef.current())) throw new SaveBlocked("Your latest changes could not be saved, so the notebook was not switched. Fix the problem shown above, then try again.");
  };

  /** One notebook per window: a notebook open in another window is brought to the front instead of opened a second time. */
  const openFolder = async (folder: string) => {
    await claims.refresh();
    const holder = claims.ownerElsewhere(folder);
    if (holder) { await focusWindow(holder); return; }
    // Save the notebook we are leaving first: claiming the new one gives it up, and another window could open it mid-save.
    await saveOrStop();
    if (!(await claims.claimFolder(folder))) {
      const winner = claims.ownerElsewhere(folder);
      if (winner) await focusWindow(winner);
      else warn("That notebook is being opened in another window. Try again in a moment.");
      return;
    }
    try { await openFolderHere(folder); }
    catch (err) {
      // Still on the old notebook (or none): hold what this window shows, and nothing else.
      const shown = sessionRef.current?.folder ?? null;
      if (!shown || !(await claims.claimFolder(shown))) claims.releaseFolder();
      throw err;
    }
  };

  const openFolderHere = async (folder: string) => {
    await saveOrStop();
    const fs = tauriFs(folder);
    const loaded = await loadNotebook(fs);
    // PDFs put in textbooks/ with Finder are on disk but not in notes.json: list them.
    let notebook = loaded.data;
    let found: Textbook[] = [];
    try {
      const names = (await readDir(`${folder}/textbooks`)).filter((e) => e.isFile).map((e) => e.name);
      ({ data: notebook, added: found } = registerUnlistedTextbooks(loaded.data, names));
    } catch { /* no textbooks folder yet: nothing to pick up */ }
    await saveOrStop();
    runtimesRef.current.forEach((r) => window.setTimeout(r.release, 1000));
    runtimesRef.current = new Map();
    setRuntimes(new Map());
    setFailedBooks(new Set());
    liveDocs.clear();
    dirty.current = { notes: false, ann: false };
    locked.current = { notes: false, ann: false };
    cycle.current.clear();
    dataRef.current = notebook;
    setData(notebook);
    if (found.length || loaded.migrated) { dirty.current.notes = true; scheduleSave(); }
    setBanner(found.length ? [...loaded.warnings, `${found.length === 1 ? `${found[0].title} was` : `${found.length} textbooks were`} found in the textbooks folder and added.`] : loaded.warnings);
    setSelection(null);
    const name = folderName(folder);
    sessionRef.current = { folder, name, fs };
    setSession({ folder, name, fs });
    setSaveState("idle");
    const s = store();
    const savedWs = s ? loadWorkspace(s, folder) : null;
    const remembered = s && !savedWs ? loadOpenState(s, folder) : null;
    const openState: OpenState | null = remembered && {
      bookId: notebook.books.some((b) => b.id === remembered.bookId) ? remembered.bookId : null,
      pageIds: remembered.pageIds.filter((id) => id in notebook.pages),
      activePageId: remembered.activePageId,
    };
    const next = restoreWorkspace({ saved: savedWs, open: openState, data: notebook, zoomPdf: layoutRef.current.zoomPdf, zoomNotes: layoutRef.current.zoomNotes });
    wsRef.current = next;
    setWs(next);
    setResetNonce((n) => n + 1);
    // Open the textbooks on show while "Opening notebook…" is still up, as before.
    for (const t of Object.values(next.panes).map(activeTab)) {
      const b = t.kind === "book" ? notebook.books.find((x) => x.id === t.bookId) : undefined;
      if (b) await ensureBook(folder, b);
    }
    if (s) {
      touchRecent(s, { folder, name, books: notebook.books.length, notes: Object.keys(notebook.pages).length, tags: notebook.tags ?? [] });
      unhideNotebook(s, folder);
      setHidden(loadHidden(s));
      setRecent(loadRecent(s));
    }
  };

  // Look for notebooks in the saved folder at start, when it changes, and whenever the window comes back to the front
  // (so a notebook added in Finder shows up without restarting).
  useEffect(() => {
    if (!notebooksFolder) { setScanned([]); return; }
    let live = true;
    const scan = () => void scanNotebooks({ readDir: async (p) => (await readDir(p)).map((e) => ({ name: e.name, isDirectory: e.isDirectory })), exists }, notebooksFolder)
      .then((found) => { if (live) setScanned(found); });
    scan();
    window.addEventListener("focus", scan);
    return () => { live = false; window.removeEventListener("focus", scan); };
  }, [notebooksFolder]);

  const pickFolder = (title: string, defaultPath?: string) => open({ directory: true, recursive: true, title, ...(defaultPath ? { defaultPath } : {}) });

  const rememberNotebooksFolder = (folder: string) => {
    const s = store();
    if (s) saveNotebooksFolder(s, folder);
    setNotebooksFolder(folder);
  };

  const openNotebookFolder = () => guard("Opening notebook…", async () => {
    const folder = await pickFolder("Open a notebook folder", notebooksFolder ?? undefined);
    if (typeof folder === "string") await openFolder(folder);
  });

  const chooseNotebooksFolder = () => guard("Setting notebooks folder…", async () => {
    const folder = await pickFolder("Choose the folder your notebooks live in", notebooksFolder ?? undefined);
    if (typeof folder === "string") rememberNotebooksFolder(folder);
  });

  const switchNotebook = (folder: string) => guard("Opening notebook…", async () => {
    try { await openFolder(folder); }
    catch (err) {
      if (err instanceof SaveBlocked) throw err;
      // The app remembers folders it was given access to, so this only happens for a notebook it has
      // never picked on this Mac (or one that moved): ask for the folder again.
      // The notebook stays in the recent list either way.
      const again = await open({ directory: true, recursive: true, defaultPath: folder, title: `Pick ${folderName(folder)} again to open it` });
      if (typeof again !== "string") throw err;
      await openFolder(again);
    }
  });

  const startNewNotebook = async () => {
    if (busyRef.current) return;
    // Use the saved notebooks folder when it is still there; otherwise ask once and remember the answer.
    let parent: string | null = null;
    if (notebooksFolder) {
      try { if (await exists(notebooksFolder)) parent = notebooksFolder; } catch { /* no access any more: ask again */ }
    }
    if (!parent) {
      const picked = await pickFolder("Choose the folder your notebooks live in", notebooksFolder ?? undefined);
      if (typeof picked !== "string") return;
      rememberNotebooksFolder(picked);
      parent = picked;
    }
    setNameDialog({ kind: "notebook", parent, section: "", newSection: "" });
  };

  const createNotebook = (parent: string, name: string, section: string, newSection: string) => guard("Creating notebook…", async () => {
    let where = parent.replace(/\/+$/, "");
    if (section === NEW_SECTION) where = await createSection({ exists, mkdir: (path) => mkdir(path, { recursive: true }) }, parent, newSection);
    else if (section) where = `${where}/${section}`;
    const folder = `${where}/${name}`;
    if (await exists(folder)) throw new Error(`A folder called ${name} already exists there. Pick another name, or use Open a notebook folder.`);
    await mkdir(`${folder}/textbooks`, { recursive: true });
    setNameDialog(null);
    await openFolder(folder);
  });

  const openBookTab = (bookId: string) => {
    setFailedBooks((f) => { if (!f.has(bookId)) return f; const n = new Set(f); n.delete(bookId); return n; });
    mutateWs((w) => openItem(w, { kind: "book", bookId, zoom: layoutRef.current.zoomPdf }));
    setSelection(null);
  };

  const addTextbookFlow = () => guard("Adding textbook…", async () => {
    const s = sessionRef.current;
    if (!s) return;
    const pdfPath = await open({ multiple: false, directory: false, filters: [{ name: "PDF", extensions: ["pdf"] }], title: "Choose a textbook PDF" });
    if (typeof pdfPath !== "string") return;
    // A removed book's PDF is still in textbooks/, so its name counts as taken: a different PDF with that name must not
    // overwrite it. Trade-off: re-adding the very same file after removal also lands as "name-2.pdf" (we do not compare
    // contents), and the old name stays in removedFiles so Finder pickup does not resurrect the old copy.
    const wanted = uniqueFileName([...dataRef.current.books.map((b) => b.file), ...dataRef.current.removedFiles], `${fileStem(pdfPath)}.pdf`);
    await mkdir(`${s.folder}/textbooks`, { recursive: true });
    await copyFile(pdfPath, `${s.folder}/textbooks/${wanted}`);
    const { data: next, book: added } = addTextbook(dataRef.current, { file: wanted, title: fileStem(pdfPath) });
    try {
      await loadBook(s.folder, added); // fails for a damaged or password-protected PDF, before the book is recorded
    } catch {
      throw new Error(`${added.title} could not be opened (it may be damaged or password-protected), so it was not added.`);
    }
    update(() => next, { notes: true });
    openBookTab(added.id);
    await flushRef.current();
  });

  /** Tree click: the textbook opens as a tab in the focused pane (or its tab there is focused). */
  const openBook = (id: string) => {
    const b = bookById(id);
    const s = sessionRef.current;
    if (!b || !s) return;
    if (runtimesRef.current.has(id)) return openBookTab(id);
    void guard("Opening textbook…", async () => {
      await loadBook(s.folder, b);
      openBookTab(id);
    });
  };

  /* -------------------------------------------------------------- note pages */

  /**
   * Opens a note as a tab (or focuses the tab it already has). With no `paneId` it goes to the focused pane (a tree
   * click); jumps pass the clip-target pane and keep focus where it was. Resolves to the pane now showing it.
   */
  const openPage = async (id: string, opts: { paneId?: string; keepFocus?: boolean } = {}): Promise<string | null> => {
    mutateWs((w) => {
      const was = w.focus;
      const next = openItem(w, { kind: "note", pageId: id, zoom: layoutRef.current.zoomNotes }, { paneId: opts.paneId });
      return opts.keepFocus && was && next.panes[was] && next.focus !== was ? focusPane(next, was) : next;
    });
    await flushRef.current();
    await new Promise((r) => window.setTimeout(r, 80)); // let the editor mount
    return noteTabFor(wsRef.current, id)?.pane.id ?? null;
  };
  /** Where jumps open a note: the clip-target pane, without moving focus. */
  const jumpOpen = (id: string) => openPage(id, { paneId: wsRef.current.target ?? undefined, keepFocus: true });

  const newNote = (paneId?: string) => {
    if (!sessionRef.current || busyRef.current) return;
    const { data: next, page } = addNote(dataRef.current);
    update(() => next, { notes: true });
    setRenameRequest({ id: page.id, nonce: Date.now() });
    void openPage(page.id, { paneId: paneId ?? wsRef.current.target ?? undefined });
  };

  /** Strip and focus changes arrive as updaters, applied to the latest workspace so they never undo a change made earlier in the same click. */
  const onWorkspaceChange = (fn: (w: Ws) => Ws) => {
    let closing = false;
    mutateWs((w) => {
      const next = fn(w);
      closing = tabCount(next) < tabCount(w);
      return next;
    });
    if (closing) void flushRef.current();
  };

  const onNoteChange = useCallback((pageId: string, doc: JSONContent) => {
    liveDocs.set(pageId, doc);
    scheduleSave();
  }, [liveDocs, scheduleSave]);

  /* -------------------------------------------------------------- highlights */

  const flashHighlight = (id: string) => {
    setFlashHighlightId(id);
    window.setTimeout(() => setFlashHighlightId((f) => (f === id ? null : f)), 1300);
  };

  const addHighlight = (clip: Clip, color: HlColor = hlColorRef.current): Highlight | null => {
    const { sel, bookId } = clip;
    const h: Highlight = { id: newId(), bookId, page: sel.page, text: sel.text, rects: sel.rects, created: Date.now(), color };
    update((d) => ({ ...d, highlights: [...d.highlights, h] }), { ann: true });
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    return h;
  };

  /**
   * The editor of the clip-target pane's note. With no target note (or its editor not mounted) it says so and returns
   * null, so every clip action can stop before it changes any data.
   */
  const targetEditor = (): NotesHandle | null => {
    const r = clipTargetOrMessage(wsRef.current);
    if (!r.ok) { say(r.message); return null; }
    const editor = notesRefs.get(r.paneId);
    if (!editor) say(NO_CLIP_TARGET);
    return editor ?? null;
  };

  const clipToNote = (clip: Clip | null) => {
    if (!clip) return;
    const editor = targetEditor();
    if (!editor) return; // no target: no highlight is made either
    const h = addHighlight(clip);
    if (h) editor.insertQuote(h);
  };

  /** Ribbon: tag the note with the chapter the library's textbook is on (the same chapter the "Tag here" toast uses). */
  const insertChapterTag = () => {
    const t = libraryTab(wsRef.current);
    const b = bookById(t?.bookId);
    if (!t || !b) return say("Open a textbook first.");
    const editor = targetEditor();
    if (!editor) return;
    const chain = entryChain(entriesFor(b), t.page);
    const top = chain[chain.length - 1];
    if (!top) return say("No contents entry covers this page, so there is nothing to tag.");
    editor.insertTag({ bookId: b.id, entryId: top.id, title: top.title, page: top.page });
  };

  const addToNote = (h: Highlight) => {
    const editor = targetEditor();
    if (!editor) return;
    editor.insertQuote(h);
  };

  /** Runs `fn` on a tab's PDF viewer once it is mounted (a background tab is rebuilt when activated). */
  const withPdf = (tabId: string, fn: (h: PdfPaneHandle) => void, tries = 25) => {
    const h = pdfRefs.get(tabId);
    if (h) fn(h);
    else if (tries > 0) window.setTimeout(() => withPdf(tabId, fn, tries - 1), 100);
  };

  /**
   * Jumps the first pane holding a textbook to a page: sets the tab's page, activates it, focuses its pane, then
   * runs `then` on its viewer. If no pane has the book open (not even as a background tab) it says so and changes
   * nothing. Resolves to the tab id, or null.
   */
  const showInBookTab = (bookId: string, page: number, then: (h: PdfPaneHandle) => void): string | null => {
    const found = findBookTab(wsRef.current, bookId);
    if (!found) { say(NOT_OPEN); return null; }
    const { pane, tab } = found;
    const shown = activeTab(pane).id === tab.id && pdfRefs.has(tab.id);
    mutateWs((w) => activateTab(setPage(w, tab.id, page), pane.id, tab.id));
    if (shown) withPdf(tab.id, then);
    else window.setTimeout(() => withPdf(tab.id, then), 200);
    return tab.id;
  };

  const goToHighlightPage = (h: Highlight) => {
    if (!bookById(h.bookId)) return;
    showInBookTab(h.bookId, h.page, (v) => v.toHighlight(h.id));
  };

  /** Highlight to notes: the first note page that quotes it (the target note first), then cycle on repeat. */
  const jumpToNotes = async (id: string) => {
    const pagesNow = pagesInOrder(dataRef.current).map((p) => ({ id: p.id, doc: liveDocs.get(p.id) ?? p.doc }));
    const spots = findQuotesAcross(pagesNow, id, null); // one fixed order, so repeated clicks cycle without repeating or skipping
    if (spots.length === 0) {
      flashHighlight(id);
      say("That highlight isn't quoted in your notes yet.");
      return;
    }
    const last = cycle.current.get(id);
    const pos = last === undefined ? firstSpotOnPage(spots, targetNote(wsRef.current)?.tab.pageId ?? null) : nextQuoteIndex(spots.length, last);
    cycle.current.set(id, pos);
    const paneId = await jumpOpen(spots[pos].pageId);
    if (paneId) notesRefs.get(paneId)?.scrollToQuote(spots[pos].index);
  };

  const confirmDeleteHighlight = () => guard("Deleting…", async () => {
    const id = pendingDelete?.kind === "highlight" ? pendingDelete.id : null;
    if (!id) return;
    await flushRef.current();
    update((d) => deleteHighlight(d, id), { notes: true, ann: true });
    await flushRef.current();
    setResetNonce((n) => n + 1);
    setPendingDelete(null);
  });

  const confirmDeleteNote = () => guard("Deleting…", async () => {
    const id = pendingDelete?.kind === "note" ? pendingDelete.id : null;
    if (!id) return;
    await flushRef.current();
    const { removed } = deleteNote(dataRef.current, id);
    removed.forEach((r) => liveDocs.delete(r));
    update((d) => deleteNote(d, id).data, { notes: true });
    await flushRef.current();
    setPendingDelete(null);
  });

  /** Writes the note into the other notebook first, then removes it here, so a failed write never loses it. */
  const confirmMoveNote = (folder: string) => guard("Moving…", async () => {
    // The other window holds that notebook in memory and would save over the moved note.
    await claims.refresh();
    if (claims.ownerElsewhere(folder) !== null) throw new Error("That notebook is open in another window. Close it there first, then move the note.");
    const id = moving?.id;
    if (!id || folder === session?.folder) return;
    commitLive();
    await flushRef.current();
    const fs = tauriFs(folder);
    const loaded = await loadNotebook(fs);
    if (loaded.warnings.length > 0) throw new Error("That notebook has a problem opening its notes, so nothing was moved. Open it once to see what it says.");
    const r = moveNote(dataRef.current, loaded.data, id);
    if (!r) return;
    await saveNotes(fs, r.target);
    liveDocs.delete(id);
    update((d) => deleteNote(d, id).data, { notes: true });
    if (!(await flushRef.current())) throw new Error(`The note was copied to the other notebook, but this notebook could not save its removal, so it now exists in both. Delete the extra copy here once saving works again.`);
    const s = store();
    if (s) { updateCounts(s, folder, { books: r.target.books.length, notes: Object.keys(r.target.pages).length }); setRecent(loadRecent(s)); }
    setMoving(null);
    say(`Moved “${r.page.title}” to ${(() => { const n = notebooks.find((x) => x.folder === folder); return n ? displayName(n) : folderName(folder); })()}.`);
  });

  const confirmRemoveBook = () => guard("Removing…", async () => {
    const id = pendingDelete?.kind === "book" ? pendingDelete.id : null;
    if (!id) return;
    await flushRef.current();
    const rt = runtimesRef.current.get(id);
    if (rt) {
      window.setTimeout(rt.release, 1000);
      const next = new Map(runtimesRef.current);
      next.delete(id);
      runtimesRef.current = next;
      setRuntimes(next);
    }
    update((d) => removeTextbook(d, id), { notes: true, ann: true });
    await flushRef.current();
    setResetNonce((n) => n + 1);
    setPendingDelete(null);
  });

  const revealBook = (id: string) => {
    const b = bookById(id);
    if (!b || !session) return;
    void revealItemInDir(`${session.folder}/textbooks/${b.file}`).catch(() => say("Could not show that file in Finder."));
  };

  const confirmForgetNotebook = () => {
    const folder = pendingDelete?.kind === "notebook" ? pendingDelete.id : null;
    setPendingDelete(null);
    const s = store();
    if (!folder || !s) return;
    forgetNotebook(s, folder);
    hideNotebook(s, folder); // otherwise the folder scan would bring it straight back
    setHidden(loadHidden(s));
    setRecent(loadRecent(s));
  };

  /* -------------------------------------------------- tags, jumps and travel */

  /** A tag chip jumps its textbook's pane to the chapter. */
  const jumpToTag = (t: { bookId: string; page: number; entryId: string }) => {
    if (!bookById(t.bookId)) return say("That textbook is no longer in this notebook.");
    const tabId = showInBookTab(t.bookId, t.page, (v) => v.toPage(t.page));
    if (tabId) setEntryFlash({ tabId, entryId: t.entryId, nonce: Date.now() });
  };

  const onPageClick = async (bookId: string, page: number, travel: boolean) => {
    if (!travel) return;
    const b = bookById(bookId);
    if (!b) return;
    const pagesNow = pagesInOrder(dataRef.current).map((p) => ({ id: p.id, doc: liveDocs.get(p.id) ?? p.doc }));
    const quotes = quotesOnFilePage(pagesNow, b.id, page, dataRef.current.books.length === 1);
    if (quotes.length > 0) {
      const key = `travel-q:${b.id}:${page}`;
      const pos = nextSpotIndex(quotes.length, cycle.current.get(key) ?? null);
      cycle.current.set(key, pos);
      const paneId = await jumpOpen(quotes[pos].pageId);
      if (paneId) notesRefs.get(paneId)?.scrollToQuote(quotes[pos].index);
      return;
    }
    const chain = entryChain(entriesFor(b), page);
    const spots = spotsForChain(pagesNow, b.id, chain);
    if (spots.length === 0) {
      const top = chain[chain.length - 1];
      if (!chain[0]) return say("No contents entry covers this page, so there is nothing to travel to.");
      say(`No notes tagged for ${chain[0].title}`, {
        label: "Tag here",
        run: () => {
          const editor = targetEditor();
          if (!editor) return;
          editor.insertTag({ bookId: b.id, entryId: top.id, title: top.title, page: top.page });
        },
      });
      return;
    }
    const key = `travel-t:${b.id}:${chain[0].id}`;
    const pos = nextSpotIndex(spots.length, cycle.current.get(key) ?? null);
    cycle.current.set(key, pos);
    const paneId = await jumpOpen(spots[pos].pageId);
    if (paneId) notesRefs.get(paneId)?.scrollToBlock(spots[pos].block);
  };

  /* ---------------------------------------------------------------- contents */

  const toFilePage = (bookId: string, printed: number): number => {
    const b = bookById(bookId);
    if (!b) return printed;
    if (b.pageOffset !== null) return filePageOf(printed, b.pageOffset);
    const labels = runtimesRef.current.get(b.id)?.labels;
    const at = labels ? labels.findIndex((l) => l === String(printed)) : -1;
    return at >= 0 ? at + 1 : printed;
  };

  /** Text boxes on the PDF are highlights with `box`; BookTabView passes these on to the pages. */
  const boxActions = useMemo(() => ({
    create: (bookId: string, page: number, rect: HlRect): string => {
      const b = newTextBox({ bookId, page, rect, color: hlColorRef.current });
      update((d) => ({ ...d, highlights: [...d.highlights, b] }), { ann: true });
      return b.id;
    },
    text: (id: string, text: string) => update((d) => setBoxText(d, id, text), { ann: true }),
    rect: (id: string, rect: HlRect) => update((d) => moveBox(d, id, rect), { ann: true }),
    discard: (id: string) => update((d) => deleteHighlight(d, id), { ann: true }), // never typed into, so nothing can quote it
    remove: (id: string) => setPendingDelete({ kind: "highlight", id }),
  }), [update]);

  const applyToolChange = (r: { state: { tool: PdfTool; color: HlColor }; dropSelection: boolean }) => {
    setPdfTool(r.state.tool);
    setHlColor(r.state.color);
    if (r.dropSelection) { setSelection(null); window.getSelection()?.removeAllRanges(); }
  };
  const addHighlightRef = useRef(addHighlight);
  addHighlightRef.current = addHighlight;
  // With the Highlight tool, a selection is highlighted at once (in the chosen color); with Select it shows the pop-up.
  // Every textbook pane reports on each mouseup; a pane's null only clears a selection that pane made.
  const stableSelect = useCallback((s: PdfSelection | null, bookId: string, tabId: string) => {
    const action = selectionAction(pdfToolRef.current);
    if (s && action === "none") return;
    if (s && action === "highlight") addHighlightRef.current({ sel: s, bookId, owner: tabId });
    else setSelection((cur) => reportSelection(cur, tabId, s ? { sel: s, bookId, owner: tabId } : null));
  }, []);
  const stableHighlightClick = useCallback((id: string) => { void jumpToNotes(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const getBook = useCallback(() => {
    const b = bookById(libraryTab(wsRef.current)?.bookId);
    return b ? { bookId: b.id, entries: entriesFor(b) } : null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const saveLabel = saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Not saved" : "";

  const shownName = session ? (recent.find((r) => r.folder === session.folder) ? displayName(recent.find((r) => r.folder === session.folder)!) : session.name) : null;
  const bannerEl = banner.length > 0 && (
    <div className="banner" role="alert">
      <div style={{ flex: 1 }}>{banner.map((b, i) => <p key={i}>{b}</p>)}</div>
      <button className="btn" onClick={() => setBanner([])}>Dismiss</button>
    </div>
  );

  /* -------------------------------------------------------------- tab bodies */

  const renderTab = (pane: Pane, tab: Tab, _focused: boolean, clipTarget: ClipTarget | null) => {
    if (!session) return null;
    if (tab.kind === "note") {
      const page = data.pages[tab.pageId];
      if (!page) return null;
      return (
        <NotesPane
          key={tab.id}
          ref={(h: NotesHandle | null) => { if (h) notesRefs.set(pane.id, h); else notesRefs.delete(pane.id); }}
          pageId={tab.pageId}
          paneId={pane.id}
          resetKey={`${session.folder}:${tab.pageId}:${resetNonce}`}
          doc={page.doc}
          highlights={data.highlights}
          labelFor={labelFor}
          getBook={getBook}
          saveLabel={saveLabel}
          zoom={tab.zoom}
          onZoomCommit={(z) => { patchWs((w) => setZoom(w, tab.id, z)); commitZoom({ zoomNotes: z }); }}
          onJump={(id) => { const h = dataRef.current.highlights.find((x) => x.id === id); if (h) goToHighlightPage(h); }}
          onTagJump={jumpToTag}
          onInsertTag={insertChapterTag}
          onInsertQuote={() => clipToNote(selection)}
          canQuote={!!selection}
          clipTarget={clipTarget}
          onChange={onNoteChange}
        />
      );
    }
    const book = data.books.find((b) => b.id === tab.bookId);
    const rt = book ? runtimes.get(book.id) : undefined;
    if (!book || !rt) {
      return (
        <section className="col pdf-col welcome" aria-label="Textbook">
          {book && failedBooks.has(book.id) ? (
            <><h2>This textbook could not be opened.</h2><p>{book.file}</p></>
          ) : (
            <p className="status-line" role="status"><span className="spinner" aria-hidden />Opening textbook…</p>
          )}
        </section>
      );
    }
    return (
      <BookTabView
        key={tab.id}
        tab={tab}
        book={book}
        runtime={rt}
        highlights={highlightsByBook.get(book.id) ?? []}
        pages={pageList}
        pdfRefs={pdfRefs}
        canClip={!!selection}
        tool={pdfTool}
        color={hlColor}
        onTool={(t) => applyToolChange(chooseTool({ tool: pdfTool, color: hlColor }, t))}
        onColor={(c) => applyToolChange(chooseColor({ tool: pdfTool, color: hlColor }, c))}
        flash={entryFlash?.tabId === tab.id ? { entryId: entryFlash.entryId, nonce: entryFlash.nonce } : null}
        onSelect={stableSelect}
        onHighlightClick={stableHighlightClick}
        boxActions={boxActions}
        onPageClick={(bookId, page, travel) => void onPageClick(bookId, page, travel)}
        onPageChange={(tabId, page) => patchWs((w) => setPage(w, tabId, page))}
        onZoomCommit={(tabId, z) => { patchWs((w) => setZoom(w, tabId, z)); commitZoom({ zoomPdf: z }); }}
        onClip={() => clipToNote(selection)}
        onSetOffset={(bookId, current, printed) => update((d) => setBookOffset(d, bookId, printed === null ? null : offsetFrom(current, printed)), { notes: true })}
        onAddEntry={(bookId, title, printed) => update((d) => addManualEntry(d, bookId, { title, page: toFilePage(bookId, printed) }), { notes: true })}
        onSearchChange={(tabId, q) => patchWs((w) => setSearch(w, tabId, q))}
        onRail={(tabId, r) => patchWs((w) => setRail(w, tabId, r))}
        onToggleBookmark={(bookId, page, title) => update((d) => toggleBookmark(d, bookId, page, title), { notes: true })}
        onRemoveBookmark={(bookId, id) => update((d) => removeBookmark(d, bookId, id), { notes: true })}
        onRenameBookmark={(bookId, id, title) => update((d) => renameBookmark(d, bookId, id, title), { notes: true })}
      />
    );
  };

  /** Pointer drags from the tree and between tabs; a dropped book duplicates, an open note just takes focus. */
  const drag = useWorkspaceDrag({
    ws,
    onDrop: (what, dest) => {
      const item = "tabId" in what ? what
        : what.kind === "book" ? { ...what, zoom: layoutRef.current.zoomPdf }
        : { ...what, zoom: layoutRef.current.zoomNotes };
      mutateWs((w) => dropItem(w, item, dest));
      setSelection(null);
    },
  });

  const emptyEl = (
    <div className="welcome">
      <h2>Nothing open</h2>
      <p>{data.books.length || Object.keys(data.pages).length ? "Pick a note or textbook in the tree." : "Add a textbook, or start a note."}</p>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 8 }}>
        <button className="btn pri" onClick={() => newNote()} disabled={!!busy}>New note</button>
        <button className="btn" onClick={() => void addTextbookFlow()} disabled={!!busy}>Add textbook</button>
      </div>
    </div>
  );

  return (
    <div className="app" aria-busy={!!busy}>
      <PaneShell
        layout={layout}
        onLayoutChange={changeLayout}
        treeLabel={shownName ?? "Notebook"}
        hlCount={data.highlights.length}
        tree={({ pin }) => (
      <NotebookTree
        pin={pin}
        data={data}
        notebookName={shownName}
        recent={notebooks}
        currentFolder={session?.folder ?? null}
        openBookIds={openBookIds}
        openPageIds={openPageIds}
        busy={!!busy}
        onPickNotebook={(f) => void switchNotebook(f)}
        openElsewhere={(f) => claims.ownerElsewhere(f) !== null}
        onNewNotebook={() => void startNewNotebook()}
        onOpenFolder={() => void openNotebookFolder()}
        notebooksFolder={notebooksFolder}
        onSetNotebooksFolder={() => void chooseNotebooksFolder()}
        onRenameNotebook={(f, n) => { const s = store(); if (s) { renameNotebook(s, f, n); setRecent(loadRecent(s)); } }}
        onRemoveNotebook={(f) => setPendingDelete({ kind: "notebook", id: f })}
        onRevealNotebook={(f) => void revealItemInDir(f).catch(() => say("Could not show that folder in Finder."))}
        onOpenBook={openBook}
        onOpenPage={(id) => void openPage(id)}
        renameRequest={renameRequest}
        onNewNote={() => newNote()}
        onAddTextbook={() => void addTextbookFlow()}
        onRenameNote={(id, title) => update((d) => renameNote(d, id, title), { notes: true })}
        onRenameBook={(id, title) => update((d) => renameTextbook(d, id, title), { notes: true })}
        onDuplicateNote={(id) => { commitLive(); update((d) => duplicateNote(d, id).data, { notes: true }); }}
        onDeleteNote={(id) => setPendingDelete({ kind: "note", id })}
        onRevealBook={revealBook}
        onRemoveBook={(id) => setPendingDelete({ kind: "book", id })}
        onMoveNote={(id) => setMoving({ id, title: dataRef.current.pages[id]?.title.trim() || "Untitled" })}
        onCreateNoteTag={(name) => update((d) => createNoteTag(d, name), { notes: true })}
        onRenameNoteTag={(from, to) => update((d) => renameNoteTag(d, from, to), { notes: true })}
        onDeleteNoteTag={(name) => update((d) => deleteNoteTag(d, name), { notes: true })}
        onToggleNoteTag={(id, tag) => update((d) => toggleNoteTag(d, id, tag), { notes: true })}
        onSetNotebookTags={(folder, tags) => {
          update((d) => setNotebookTags(d, tags), { notes: true });
          const s = store();
          if (s) { updateTags(s, folder, tags); setRecent(loadRecent(s)); }
        }}
        onDragStart={drag.beginTreeDrag}
      />
        )}
        welcome={!session ? (
        <main className="col welcome">
          {bannerEl}
          <h2>PDF notes</h2>
          <p>Start a notebook for a course, or open one you made earlier.</p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 8 }}>
            <button className="btn pri" onClick={() => void startNewNotebook()} disabled={!!busy}>New notebook</button>
            <button className="btn" onClick={() => void openNotebookFolder()} disabled={!!busy}>Open a notebook folder</button>
          </div>
        </main>
        ) : undefined}
        workspace={session ? (
          <>
            {bannerEl}
            <Workspace
              ws={ws}
              onChange={onWorkspaceChange}
              renderTab={renderTab}
              tabTitle={(t) => tabTitle(t, data)}
              tabEditTitle={(t) => tabBaseTitle(t, data)}
              onRenameTab={(t, title) => update((d) => (t.kind === "note" ? renameNote(d, t.pageId, title) : renameTextbook(d, t.bookId, title)), { notes: true })}
              onNewNote={(paneId) => newNote(paneId)}
              empty={emptyEl}
              onTabPointerDown={drag.beginTabDrag}
            />
          </>
        ) : undefined}
        hl={session ? ({ pin }) => (
          <LibraryPane
            pin={pin}
            notebookName={shownName ?? session.name}
            books={data.books}
            highlights={data.highlights}
            labelFor={labelFor}
            quotedIds={quotedIds}
            flashId={flashHighlightId}
            openBookId={lib?.bookId ?? null}
            currentPage={lib?.page ?? 1}
            canAddToNote={target !== null}
            onGoToPage={goToHighlightPage}
            onAddToNote={addToNote}
            onJumpToNotes={(h) => void jumpToNotes(h.id)}
            onDelete={(id) => setPendingDelete({ kind: "highlight", id })}
            onChangeColor={(h) => update((d) => setHighlightColor(d, h.id, nextHlColor(colorOf(h))), { ann: true })}
            onCopyQuote={(h) => void copyQuote(h)}
          />
        ) : undefined}
      />

      {selection && (
        <div className="popover" style={{ left: selection.sel.anchor.x, top: selection.sel.anchor.y + 6 }} onMouseDown={(e) => e.preventDefault()}>
          <button className="btn" onClick={() => addHighlight(selection)}>Highlight</button>
          <button className="btn pri" onClick={() => clipToNote(selection)}>Clip to note</button>
        </div>
      )}
      {busy && (
        <div className="backdrop" role="status" aria-live="polite">
          <div className="modal busy"><span className="spinner" aria-hidden />{busy}</div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.action && <button onClick={() => { toast.action?.run(); setToast(null); }}>{toast.action.label}</button>}
        </div>
      )}
      {pendingDelete?.kind === "notebook" && (
        <Modal
          title="Remove this notebook from the list?"
          body={`"${(() => { const r = notebooks.find((x) => x.folder === pendingDelete.id); return r ? displayName(r) : folderName(pendingDelete.id); })()}" stays on your disk. Only the shortcut here is removed.`}
          confirmLabel="Remove from list"
          danger
          busy={!!busy}
          onConfirm={confirmForgetNotebook}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {moving && (
        <MoveNoteModal
          title={moving.title}
          notebooks={notebooks.filter((n) => n.folder !== session?.folder).map((n) => ({ folder: n.folder, label: displayName(n) }))}
          busy={!!busy}
          onConfirm={confirmMoveNote}
          onCancel={() => setMoving(null)}
        />
      )}
      {pendingDelete?.kind === "note" && (
        <Modal
          title="Delete this note?"
          body="This can't be undone."
          confirmLabel="Delete note"
          danger
          busy={!!busy}
          onConfirm={() => void confirmDeleteNote()}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {pendingDelete?.kind === "book" && (
        <Modal
          title="Remove this textbook?"
          body="Its highlights go with it. The PDF file on your disk is not touched."
          confirmLabel="Remove textbook"
          danger
          busy={!!busy}
          onConfirm={() => void confirmRemoveBook()}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {pendingDelete?.kind === "highlight" && (
        <Modal
          title="Delete this highlight?"
          body="Quotes of it in your notes stay as plain text, without the page link."
          confirmLabel="Delete highlight"
          danger
          busy={!!busy}
          onConfirm={() => void confirmDeleteHighlight()}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {nameDialog?.kind === "notebook" && (
        <Modal
          title="Name the notebook"
          body={`It will be a folder inside ${folderName(nameDialog.section && nameDialog.section !== NEW_SECTION ? `${nameDialog.parent}/${nameDialog.section}` : nameDialog.parent)}.`}
          confirmLabel="Create notebook"
          busy={!!busy}
          input={{ label: "Notebook name", placeholder: "Biology 101" }}
          blocked={nameDialog.section === NEW_SECTION && nameDialog.newSection.trim() === ""}
          extra={(
            <>
              <label className="dk-secpick">
                <span>Section (for example a semester)</span>
                <select className="field" aria-label="Section" value={nameDialog.section} disabled={!!busy} onChange={(e) => setNameDialog({ ...nameDialog, section: e.target.value })}>
                  <option value="">No section</option>
                  {sectionNames.map((n) => <option key={n} value={n}>{n}</option>)}
                  <option value={NEW_SECTION}>New section…</option>
                </select>
              </label>
              {nameDialog.section === NEW_SECTION && (
                <input className="field" aria-label="New section name" placeholder="Fall 2026" value={nameDialog.newSection} disabled={!!busy} onChange={(e) => setNameDialog({ ...nameDialog, newSection: e.target.value })} />
              )}
            </>
          )}
          onConfirm={(name) => void createNotebook(nameDialog.parent, name, nameDialog.section, nameDialog.newSection)}
          onCancel={() => setNameDialog(null)}
        />
      )}
    </div>
  );
}
