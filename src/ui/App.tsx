import type { JSONContent } from "@tiptap/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { copyFile, exists, mkdir, readDir, readFile } from "@tauri-apps/plugin-fs";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newId } from "../core/highlight";
import { chooseColor, chooseTool, selectionAction } from "../core/pdfTool";
import { emptyNotebook, loadNotebook, saveAnnotations, saveNotes, textbookPath, type NotebookFs } from "../core/notebook";
import {
  addManualEntry, addPage, addSection, addTextbook, applyAutoTitle, deleteHighlight, pagesInOrder, registerUnlistedTextbooks, setBookOffset, uniqueFileName, updatePageDoc,
} from "../core/notebookOps";
import { filePageOf, offsetFrom, pageLabel } from "../core/pageNumbers";
import { createQueue } from "../core/queue";
import { QUOTE_NODE, findQuotesAcross, firstSpotOnPage, nextQuoteIndex, quotesOnFilePage } from "../core/quotes";
import { loadOpenState, loadRecent, rememberOpenState, touchRecent, type RecentNotebook } from "../core/recent";
import { nextSpotIndex, spotsForChain, taggedEntryIds } from "../core/tags";
import { contentsEntries, entryChain, resolveOutline, type ContentsEntry, type OutlineSource, type TocEntry } from "../core/toc";
import type { Highlight, HlColor, NotebookData, Textbook } from "../core/types";
import { tauriFs } from "../fs/tauriFs";
import { DEFAULT_LAYOUT, clampLayout, loadLayout, saveLayout, type PaneLayout } from "../layout/layoutState";
import { LibraryPane } from "./LibraryPane";
import { Modal } from "./Modal";
import { NotebookTree } from "./NotebookTree";
import { NotesPane, type NotesHandle } from "./NotesPane";
import { PaneShell } from "./panes/PaneShell";
import { PdfColumn } from "./PdfColumn";
import type { PdfPaneHandle, PdfSelection } from "./PdfPane";

interface Session { folder: string; name: string; fs: NotebookFs }
interface BookRuntime { pdf: PDFDocumentProxy; labels: (string | null)[] | null; entries: TocEntry[]; release: () => void }
type SaveState = "idle" | "saving" | "saved" | "error";
/** The notebook was not switched because the current one could not be saved. */
class SaveBlocked extends Error {}
interface Toast { text: string; action?: { label: string; run: () => void } }

const store = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const folderName = (folder: string) => folder.replace(/\/+$/, "").split("/").pop() ?? folder;
const fileStem = (path: string) => (path.split("/").pop() ?? "textbook").replace(/\.pdf$/i, "");

function collectIds(doc: JSONContent | undefined, out: Set<string>) {
  if (!doc) return;
  if (doc.type === QUOTE_NODE && typeof doc.attrs?.highlightId === "string") out.add(doc.attrs.highlightId);
  doc.content?.forEach((c) => collectIds(c, out));
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<NotebookData>(emptyNotebook());
  const [runtimes, setRuntimes] = useState<Map<string, BookRuntime>>(new Map());
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [openPageIds, setOpenPageIds] = useState<string[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [startPage, setStartPage] = useState<{ bookId: string; page: number } | null>(null);
  const [travel, setTravel] = useState(false);
  const [selection, setSelection] = useState<PdfSelection | null>(null);
  const [flashHighlightId, setFlashHighlightId] = useState<string | null>(null);
  const [flashEntryId, setFlashEntryId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [banner, setBanner] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [resetNonce, setResetNonce] = useState(0);
  const [recent, setRecent] = useState<RecentNotebook[]>(() => { const s = store(); return s ? loadRecent(s) : []; });
  // Saved widths are range-checked but not fitted to this window: the CSS shrinks the PDF card when the window is narrow, so the saved preference survives a small window.
  const [layout, setLayout] = useState<PaneLayout>(() => { const s = store(); return clampLayout(s ? loadLayout(s) : DEFAULT_LAYOUT, Number.POSITIVE_INFINITY); });
  const changeLayout = useCallback((l: PaneLayout) => { setLayout(l); const s = store(); if (s) saveLayout(s, l); }, []);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const commitZoom = useCallback((patch: Partial<Pick<PaneLayout, "zoomPdf" | "zoomNotes">>) => changeLayout({ ...layoutRef.current, ...patch }), [changeLayout]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [nameDialog, setNameDialog] = useState<null | { kind: "notebook"; parent: string } | { kind: "section" }>(null);

  const pdfRef = useRef<PdfPaneHandle>(null);
  const notesRef = useRef<NotesHandle>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const runtimesRef = useRef(runtimes);
  runtimesRef.current = runtimes;
  const live = useRef<{ pageId: string; doc: JSONContent } | null>(null);
  const dirty = useRef({ notes: false, ann: false });
  const locked = useRef({ notes: false, ann: false });
  const timer = useRef<number | undefined>(undefined);
  const cycle = useRef(new Map<string, number>());
  const queue = useRef(createQueue()).current;
  const busyRef = useRef(false);
  const activeBookRef = useRef(activeBookId);
  activeBookRef.current = activeBookId;
  const activePageRef = useRef(activePageId);
  activePageRef.current = activePageId;
  const [pdfTool, setPdfTool] = useState<"select" | "highlight">("select");
  const [hlColor, setHlColor] = useState<HlColor>("yellow");
  const pdfToolRef = useRef(pdfTool);
  pdfToolRef.current = pdfTool;
  const hlColorRef = useRef(hlColor);
  hlColorRef.current = hlColor;
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const toastTimer = useRef<number | undefined>(undefined);

  const book = data.books.find((b) => b.id === activeBookId) ?? null;
  const runtime = book ? runtimes.get(book.id) ?? null : null;

  /* ------------------------------------------------------------ small helpers */

  const say = useCallback((text: string, action?: Toast["action"]) => {
    setToast({ text, action });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), action ? 6000 : 2800);
  }, []);
  const warn = useCallback((msg: string) => setBanner((b) => (b.includes(msg) ? b : [...b, msg])), []);

  /** Printed page label for a page of a textbook (the book's offset wins, then PDF page labels, then the file page). */
  const labelFor = useCallback((bookId: string | null, page: number): string => {
    const d = dataRef.current;
    const b = d.books.find((x) => x.id === bookId) ?? (d.books.length === 1 ? d.books[0] : null);
    return pageLabel(page, { labels: (b && runtimesRef.current.get(b.id)?.labels) || null, offset: b?.pageOffset ?? null });
  }, []);
  const labelOfActive = useCallback((page: number) => labelFor(activeBookRef.current, page), [labelFor]);

  const entriesFor = useCallback((b: Textbook | null): ContentsEntry[] => {
    if (!b) return [];
    const rt = runtimesRef.current.get(b.id);
    return contentsEntries(rt?.entries ?? [], b.manualEntries);
  }, []);
  const entries = useMemo(() => entriesFor(book), [entriesFor, book, runtimes]); // eslint-disable-line react-hooks/exhaustive-deps
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const pageList = useMemo(() => pagesInOrder(data).map((p) => ({ id: p.id, doc: p.doc })), [data]);
  const quotedIds = useMemo(() => { const ids = new Set<string>(); pageList.forEach((p) => collectIds(p.doc, ids)); return ids; }, [pageList]);
  const taggedIds = useMemo(() => (book ? taggedEntryIds(pageList, book.id) : new Set<string>()), [pageList, book]);
  const currentEntryId = entryChain(entries, currentPage)[0]?.id ?? null;

  const tabs = useMemo(() => openPageIds.map((id) => data.pages[id]).filter(Boolean).map((p) => ({ id: p.id, title: p.title })), [openPageIds, data.pages]);

  /* ------------------------------------------------------------------ saving */

  /** One save at a time. Resolves false when something could not be saved (the window then stays open). */
  const flush = useCallback(
    (): Promise<boolean> =>
      queue(async () => {
        window.clearTimeout(timer.current);
        const s = sessionRef.current;
        if (!s) return true;
        if (live.current) {
          const { pageId, doc } = live.current;
          live.current = null;
          let next = updatePageDoc(dataRef.current, pageId, doc);
          const page = next.pages[pageId];
          if (page) next = { ...next, pages: { ...next.pages, [pageId]: applyAutoTitle(page, doc) } };
          dataRef.current = next;
          setData(next);
          dirty.current.notes = true;
        }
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
    [queue, warn],
  );
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const scheduleSave = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 600);
  }, []);

  const update = useCallback((fn: (d: NotebookData) => NotebookData, what: { notes?: boolean; ann?: boolean }) => {
    dataRef.current = fn(dataRef.current);
    setData(dataRef.current);
    if (what.notes) dirty.current.notes = true;
    if (what.ann) dirty.current.ann = true;
    scheduleSave();
  }, [scheduleSave]);

  // Flush when the window closes (it stays open if notes could not be saved).
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    getCurrentWindow()
      .onCloseRequested(async (event) => { if (!(await flushRef.current())) event.preventDefault(); })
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

  // Remember what is open in this notebook.
  useEffect(() => {
    const s = store();
    if (s && session) rememberOpenState(s, session.folder, { bookId: activeBookId, pageIds: openPageIds, activePageId });
  }, [session, activeBookId, openPageIds, activePageId]);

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

  const loadBook = async (folder: string, b: Textbook): Promise<BookRuntime> => {
    const cached = runtimesRef.current.get(b.id);
    if (cached) return cached;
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
    const rt: BookRuntime = { pdf, labels, entries: outline, release: () => void task.destroy() };
    const next = new Map(runtimesRef.current).set(b.id, rt);
    runtimesRef.current = next;
    setRuntimes(next);
    return rt;
  };

  const showBook = async (b: Textbook, at?: number) => {
    const s = sessionRef.current;
    if (!s) return;
    await loadBook(s.folder, b);
    setStartPage(at ? { bookId: b.id, page: at } : null);
    setActiveBookId(b.id);
    setCurrentPage(at ?? 1);
    setSelection(null);
  };

  const saveOrStop = async () => {
    if (!(await flushRef.current())) throw new SaveBlocked("Your latest changes could not be saved, so the notebook was not switched. Fix the problem shown above, then try again.");
  };

  const openFolder = async (folder: string) => {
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
    live.current = null;
    dirty.current = { notes: false, ann: false };
    locked.current = { notes: false, ann: false };
    cycle.current.clear();
    dataRef.current = notebook;
    setData(notebook);
    if (found.length) { dirty.current.notes = true; scheduleSave(); }
    setBanner(found.length ? [...loaded.warnings, `${found.length === 1 ? `${found[0].title} was` : `${found.length} textbooks were`} found in the textbooks folder and added.`] : loaded.warnings);
    setSelection(null);
    const name = folderName(folder);
    sessionRef.current = { folder, name, fs };
    setSession({ folder, name, fs });
    setSaveState("idle");
    const s = store();
    const remembered = s ? loadOpenState(s, folder) : null;
    const pageIds = (remembered?.pageIds ?? []).filter((id) => id in notebook.pages);
    setOpenPageIds(pageIds);
    const activeP = remembered?.activePageId && pageIds.includes(remembered.activePageId) ? remembered.activePageId : (pageIds[0] ?? null);
    setActivePageId(activeP);
    setSelectedSectionId(notebook.sections.find((sec) => activeP && sec.pageIds.includes(activeP))?.id ?? notebook.sections[0]?.id ?? null);
    setResetNonce((n) => n + 1);
    const wanted = notebook.books.find((b) => b.id === remembered?.bookId) ?? notebook.books[0] ?? null;
    setActiveBookId(null);
    setCurrentPage(1);
    if (wanted) {
      try { await showBook(wanted); } catch (err) { warn(err instanceof Error ? err.message : String(err)); }
    }
    if (s) {
      touchRecent(s, { folder, name, books: notebook.books.length, notes: Object.keys(notebook.pages).length });
      setRecent(loadRecent(s));
    }
  };

  const pickFolder = (title: string) => open({ directory: true, recursive: true, title });

  const openNotebookFolder = () => guard("Opening notebook…", async () => {
    const folder = await pickFolder("Open a notebook folder");
    if (typeof folder === "string") await openFolder(folder);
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
    const parent = await pickFolder("Choose where the notebook folder goes");
    if (typeof parent === "string") setNameDialog({ kind: "notebook", parent });
  };

  const createNotebook = (parent: string, name: string) => guard("Creating notebook…", async () => {
    const folder = `${parent.replace(/\/+$/, "")}/${name}`;
    if (await exists(folder)) throw new Error(`A folder called ${name} already exists there. Pick another name, or use Open a notebook folder.`);
    await mkdir(`${folder}/textbooks`, { recursive: true });
    setNameDialog(null);
    await openFolder(folder);
  });

  const addTextbookFlow = () => guard("Adding textbook…", async () => {
    const s = sessionRef.current;
    if (!s) return;
    const pdfPath = await open({ multiple: false, directory: false, filters: [{ name: "PDF", extensions: ["pdf"] }], title: "Choose a textbook PDF" });
    if (typeof pdfPath !== "string") return;
    const wanted = uniqueFileName(dataRef.current.books.map((b) => b.file), `${fileStem(pdfPath)}.pdf`);
    await mkdir(`${s.folder}/textbooks`, { recursive: true });
    await copyFile(pdfPath, `${s.folder}/textbooks/${wanted}`);
    const { data: next, book: added } = addTextbook(dataRef.current, { file: wanted, title: fileStem(pdfPath) });
    try {
      await loadBook(s.folder, added); // fails for a damaged or password-protected PDF, before the book is recorded
    } catch {
      throw new Error(`${added.title} could not be opened (it may be damaged or password-protected), so it was not added.`);
    }
    update(() => next, { notes: true });
    await showBook(added);
    await flushRef.current();
  });

  const openBook = (id: string) => {
    const b = dataRef.current.books.find((x) => x.id === id);
    if (!b || id === activeBookRef.current) return;
    void guard("Opening textbook…", () => showBook(b));
  };

  /* -------------------------------------------------------------- note pages */

  const openPage = async (id: string) => {
    await flushRef.current();
    setOpenPageIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    setActivePageId(id);
    const sec = dataRef.current.sections.find((s) => s.pageIds.includes(id));
    if (sec) setSelectedSectionId(sec.id);
    await new Promise((r) => window.setTimeout(r, 80)); // let the editor swap its document
  };

  const newNote = () => {
    if (!sessionRef.current || busyRef.current) return;
    const { data: next, page } = addPage(dataRef.current, selectedSectionId);
    update(() => next, { notes: true });
    setSelectedSectionId(next.sections.find((s) => s.pageIds.includes(page.id))?.id ?? null);
    void openPage(page.id);
  };

  const closePage = async (id: string) => {
    await flushRef.current();
    setOpenPageIds((ids) => {
      const next = ids.filter((x) => x !== id);
      if (activePageRef.current === id) setActivePageId(next[Math.max(0, ids.indexOf(id) - 1)] ?? null);
      return next;
    });
  };

  const createSection = (title: string) => {
    const { data: next, section } = addSection(dataRef.current, title);
    update(() => next, { notes: true });
    setSelectedSectionId(section.id);
    setNameDialog(null);
  };

  /* -------------------------------------------------------------- highlights */

  const flashHighlight = (id: string) => {
    setFlashHighlightId(id);
    window.setTimeout(() => setFlashHighlightId((f) => (f === id ? null : f)), 1300);
  };

  const addHighlight = (sel: PdfSelection, color: HlColor = hlColorRef.current): Highlight | null => {
    const bookId = activeBookRef.current;
    if (!bookId) return null;
    const h: Highlight = { id: newId(), bookId, page: sel.page, text: sel.text, rects: sel.rects, created: Date.now(), color };
    update((d) => ({ ...d, highlights: [...d.highlights, h] }), { ann: true });
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    return h;
  };

  const needNote = () => say("Open or create a note first.");

  const clipToNote = (sel: PdfSelection | null) => {
    if (!sel) return;
    if (activePageRef.current === null) return needNote();
    const h = addHighlight(sel);
    if (h) notesRef.current?.insertQuote(h);
  };

  /** Ribbon: tag the note with the chapter the PDF is on (the same chapter the "Tag here" toast uses). */
  const insertChapterTag = () => {
    const b = dataRef.current.books.find((x) => x.id === activeBookRef.current);
    if (!b) return say("Open a textbook first.");
    if (activePageRef.current === null) return needNote();
    const chain = entryChain(entriesRef.current, currentPageRef.current);
    const top = chain[chain.length - 1];
    if (!top) return say("No contents entry covers this page, so there is nothing to tag.");
    notesRef.current?.insertTag({ bookId: b.id, entryId: top.id, title: top.title, page: top.page });
  };

  const addToNote = (h: Highlight) => {
    if (activePageRef.current === null) return needNote();
    notesRef.current?.insertQuote(h);
  };

  const goToHighlightPage = async (h: Highlight) => {
    const b = dataRef.current.books.find((x) => x.id === h.bookId);
    if (!b) return;
    if (b.id !== activeBookRef.current) await guard("Opening textbook…", () => showBook(b));
    window.setTimeout(() => pdfRef.current?.toHighlight(h.id), 200);
  };

  /** Highlight to notes: the first note page that quotes it (this page first), then cycle on repeat. */
  const jumpToNotes = async (id: string) => {
    const pagesNow = pagesInOrder(dataRef.current).map((p) => ({ id: p.id, doc: live.current?.pageId === p.id ? live.current.doc : p.doc }));
    const spots = findQuotesAcross(pagesNow, id, null); // one fixed order, so repeated clicks cycle without repeating or skipping
    if (spots.length === 0) {
      flashHighlight(id);
      say("That highlight isn't quoted in your notes yet.");
      return;
    }
    const last = cycle.current.get(id);
    const pos = last === undefined ? firstSpotOnPage(spots, activePageRef.current) : nextQuoteIndex(spots.length, last);
    cycle.current.set(id, pos);
    await openPage(spots[pos].pageId);
    notesRef.current?.scrollToQuote(spots[pos].index);
  };

  const confirmDeleteHighlight = () => guard("Deleting…", async () => {
    const id = confirmDelete;
    if (!id) return;
    await flushRef.current();
    update((d) => deleteHighlight(d, id), { notes: true, ann: true });
    await flushRef.current();
    setResetNonce((n) => n + 1);
    setConfirmDelete(null);
  });

  /* -------------------------------------------------- tags, jumps and travel */

  const flashEntry = (id: string) => {
    setFlashEntryId(id);
    window.setTimeout(() => setFlashEntryId((f) => (f === id ? null : f)), 1300);
  };

  /** A tag chip jumps to its chapter in the PDF, opening the textbook if it is not open. */
  const jumpToTag = async (t: { bookId: string; page: number; entryId: string }) => {
    const b = dataRef.current.books.find((x) => x.id === t.bookId);
    if (!b) return say("That textbook is no longer in this notebook.");
    if (b.id !== activeBookRef.current) await guard("Opening textbook…", () => showBook(b, t.page));
    else pdfRef.current?.toPage(t.page);
    flashEntry(t.entryId);
  };

  const onPageClick = async (page: number) => {
    if (!travelRef.current) return;
    const b = dataRef.current.books.find((x) => x.id === activeBookRef.current);
    if (!b) return;
    const pagesNow = pagesInOrder(dataRef.current).map((p) => ({ id: p.id, doc: live.current?.pageId === p.id ? live.current.doc : p.doc }));
    const quotes = quotesOnFilePage(pagesNow, b.id, page, dataRef.current.books.length === 1);
    if (quotes.length > 0) {
      const key = `travel-q:${b.id}:${page}`;
      const pos = nextSpotIndex(quotes.length, cycle.current.get(key) ?? null);
      cycle.current.set(key, pos);
      await openPage(quotes[pos].pageId);
      notesRef.current?.scrollToQuote(quotes[pos].index);
      return;
    }
    const chain = entryChain(entriesRef.current, page);
    const spots = spotsForChain(pagesNow, b.id, chain);
    if (spots.length === 0) {
      const top = chain[chain.length - 1];
      if (!chain[0]) return say("No contents entry covers this page, so there is nothing to travel to.");
      say(`No notes tagged for ${chain[0].title}`, {
        label: "Tag here",
        run: () => {
          if (activePageRef.current === null) return needNote();
          notesRef.current?.insertTag({ bookId: b.id, entryId: top.id, title: top.title, page: top.page });
        },
      });
      return;
    }
    const key = `travel-t:${b.id}:${chain[0].id}`;
    const pos = nextSpotIndex(spots.length, cycle.current.get(key) ?? null);
    cycle.current.set(key, pos);
    await openPage(spots[pos].pageId);
    notesRef.current?.scrollToBlock(spots[pos].block);
  };

  /* ---------------------------------------------------------------- contents */

  const toFilePage = (printed: number): number => {
    const b = dataRef.current.books.find((x) => x.id === activeBookRef.current);
    if (!b) return printed;
    if (b.pageOffset !== null) return filePageOf(printed, b.pageOffset);
    const labels = runtimesRef.current.get(b.id)?.labels;
    const at = labels ? labels.findIndex((l) => l === String(printed)) : -1;
    return at >= 0 ? at + 1 : printed;
  };

  const applyToolChange = (r: { state: { tool: "select" | "highlight"; color: HlColor }; dropSelection: boolean }) => {
    setPdfTool(r.state.tool);
    setHlColor(r.state.color);
    if (r.dropSelection) { setSelection(null); window.getSelection()?.removeAllRanges(); }
  };
  const addHighlightRef = useRef(addHighlight);
  addHighlightRef.current = addHighlight;
  // With the Highlight tool, a selection is highlighted at once (in the chosen colour); with Select it shows the pop-up.
  const stableSelect = useCallback((s: PdfSelection | null) => {
    if (s && selectionAction(pdfToolRef.current) === "highlight") addHighlightRef.current(s);
    else setSelection(s);
  }, []);
  const stableHighlightClick = useCallback((id: string) => { void jumpToNotes(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stablePageClick = useCallback((page: number) => { void onPageClick(page); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const getBook = useCallback(() => {
    const b = dataRef.current.books.find((x) => x.id === activeBookRef.current);
    return b ? { bookId: b.id, entries: entriesRef.current } : null;
  }, []);

  const saveLabel = saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Not saved" : "";

  const bannerEl = banner.length > 0 && (
    <div className="banner" role="alert">
      <div style={{ flex: 1 }}>{banner.map((b, i) => <p key={i}>{b}</p>)}</div>
      <button className="btn" onClick={() => setBanner([])}>Dismiss</button>
    </div>
  );

  return (
    <div className="app" aria-busy={!!busy}>
      <PaneShell
        layout={layout}
        onLayoutChange={changeLayout}
        treeLabel={session?.name ?? "Notebook"}
        hlCount={data.highlights.length}
        tree={({ pin }) => (
      <NotebookTree
        pin={pin}
        data={data}
        notebookName={session?.name ?? null}
        recent={recent}
        currentFolder={session?.folder ?? null}
        openBookId={activeBookId}
        openPageIds={openPageIds}
        activePageId={activePageId}
        selectedSectionId={selectedSectionId}
        busy={!!busy}
        onPickNotebook={(f) => void switchNotebook(f)}
        onNewNotebook={() => void startNewNotebook()}
        onOpenFolder={() => void openNotebookFolder()}
        onOpenBook={openBook}
        onOpenPage={(id) => void openPage(id)}
        onSelectSection={setSelectedSectionId}
        onNewNote={newNote}
        onNewSection={() => setNameDialog({ kind: "section" })}
        onAddTextbook={() => void addTextbookFlow()}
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
        workspace={session ? (<div className="legacy-split">
          {book && runtime ? (
            <PdfColumn
              key={book.id}
              fileName={book.file}
              pdf={runtime.pdf}
              highlights={data.highlights.filter((h) => h.bookId === book.id)}
              entries={entries}
              currentEntryId={currentEntryId}
              taggedIds={taggedIds}
              flashEntryId={flashEntryId}
              currentPage={currentPage}
              labelOf={labelOfActive}
              offset={book.pageOffset}
              hasLabels={!!runtime.labels}
              travel={travel}
              canClip={!!selection}
              initialPage={startPage?.bookId === book.id ? startPage.page : undefined}
              paneRef={pdfRef}
              zoom={layout.zoomPdf}
              onZoomCommit={(z) => commitZoom({ zoomPdf: z })}
              tool={pdfTool}
              color={hlColor}
              onTool={(t) => applyToolChange(chooseTool({ tool: pdfTool, color: hlColor }, t))}
              onColor={(c) => applyToolChange(chooseColor({ tool: pdfTool, color: hlColor }, c))}
              onGoto={(pg) => pdfRef.current?.toPage(pg)}
              onSelect={stableSelect}
              onPageClick={stablePageClick}
              onHighlightClick={stableHighlightClick}
              onPageChange={setCurrentPage}
              onStep={(d) => pdfRef.current?.toPage(Math.min(runtime.pdf.numPages, Math.max(1, currentPageRef.current + d)))}
              onTravel={setTravel}
              onClip={() => clipToNote(selection)}
              onGotoEntry={(e) => pdfRef.current?.toPage(e.page)}
              onSetOffset={(printed) => update((d) => setBookOffset(d, book.id, printed === null ? null : offsetFrom(currentPageRef.current, printed)), { notes: true })}
              onAddEntry={(title, printed) => update((d) => addManualEntry(d, book.id, { title, page: toFilePage(printed) }), { notes: true })}
            />
          ) : (
            <section className="col pdf-col welcome" aria-label="Textbook">
              <h2>{data.books.length ? "Open a textbook" : "Add a textbook"}</h2>
              <p>{data.books.length ? "Pick one from the tree." : "Choose the PDF you will take notes on."}</p>
              {data.books.length === 0 && <button className="btn pri" style={{ justifySelf: "center" }} onClick={() => void addTextbookFlow()} disabled={!!busy}>Add textbook</button>}
            </section>
          )}
          <div className="notes-cell">
            {bannerEl}
              <NotesPane
                ref={notesRef}
                tabs={tabs}
                activeId={activePageId}
                resetKey={`${session.folder}:${activePageId}:${resetNonce}`}
                doc={activePageId ? data.pages[activePageId]?.doc : undefined}
                highlights={data.highlights}
                labelFor={labelFor}
                getBook={getBook}
                saveLabel={saveLabel}
                zoom={layout.zoomNotes}
                onZoomCommit={(z) => commitZoom({ zoomNotes: z })}
                busy={!!busy}
                onSelect={(id) => void openPage(id)}
                onClose={(id) => void closePage(id)}
                onNew={newNote}
                onJump={(id) => { const h = dataRef.current.highlights.find((x) => x.id === id); if (h) void goToHighlightPage(h); }}
                onTagJump={(t) => void jumpToTag(t)}
                onInsertTag={insertChapterTag}
                onInsertQuote={() => clipToNote(selection)}
                canQuote={!!selection}
                onChange={(doc) => { if (activePageRef.current) { live.current = { pageId: activePageRef.current, doc }; scheduleSave(); } }}
              />
          </div>
          </div>
        ) : undefined}
        hl={session ? ({ pin }) => (
          <LibraryPane
            pin={pin}
            notebookName={session.name}
            books={data.books}
            highlights={data.highlights}
            labelFor={labelFor}
            quotedIds={quotedIds}
            flashId={flashHighlightId}
            openBookId={activeBookId}
            currentPage={currentPage}
            canAddToNote={activePageId !== null}
            onGoToPage={(h) => void goToHighlightPage(h)}
            onAddToNote={addToNote}
            onJumpToNotes={(h) => void jumpToNotes(h.id)}
            onDelete={setConfirmDelete}
          />
        ) : undefined}
      />

      {selection && (
        <div className="popover" style={{ left: selection.anchor.x, top: selection.anchor.y + 6 }} onMouseDown={(e) => e.preventDefault()}>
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
      {confirmDelete && (
        <Modal
          title="Delete this highlight?"
          body="Quotes of it in your notes stay as plain text, without the page link."
          confirmLabel="Delete highlight"
          danger
          busy={!!busy}
          onConfirm={() => void confirmDeleteHighlight()}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
      {nameDialog?.kind === "notebook" && (
        <Modal
          title="Name the notebook"
          body={`It will be a folder inside ${folderName(nameDialog.parent)}.`}
          confirmLabel="Create notebook"
          busy={!!busy}
          input={{ label: "Notebook name", placeholder: "Biology 101" }}
          onConfirm={(name) => void createNotebook(nameDialog.parent, name)}
          onCancel={() => setNameDialog(null)}
        />
      )}
      {nameDialog?.kind === "section" && (
        <Modal
          title="New section"
          confirmLabel="Add section"
          input={{ label: "Section name", placeholder: "Lectures" }}
          onConfirm={createSection}
          onCancel={() => setNameDialog(null)}
        />
      )}
    </div>
  );
}
