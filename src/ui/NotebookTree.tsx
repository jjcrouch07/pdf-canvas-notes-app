import { BookOpen, ChevronDown, ChevronRight, FileText, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Item } from "../workspace/model";
import type { NotebookData } from "../core/types";
import { noteTree } from "../core/noteTree";
import { NotebookSwitcher } from "./NotebookSwitcher";
import type { RecentNotebook } from "../core/recent";
import { InlineRename } from "./docks/InlineRename";
import { RowMenu, type MenuEntry } from "./docks/RowMenu";
import type { Rect } from "./docks/placeMenu";

interface Props {
  /** The shell's pin button, shown first in the header. */
  pin: ReactNode;
  data: NotebookData;
  notebookName: string | null;
  recent: RecentNotebook[];
  currentFolder: string | null;
  /** Textbooks open in any tab. */
  openBookIds: ReadonlySet<string>;
  /** Notes open in any tab. */
  openPageIds: ReadonlySet<string>;
  busy: boolean;
  /** Puts the named row into rename; a new `nonce` asks again for the same id. */
  renameRequest: { id: string; nonce: number } | null;
  onPickNotebook: (folder: string) => void;
  onNewNotebook: () => void;
  onOpenFolder: () => void;
  notebooksFolder: string | null;
  onSetNotebooksFolder: () => void;
  onRenameNotebook: (folder: string, name: string) => void;
  onRemoveNotebook: (folder: string) => void;
  onRevealNotebook: (folder: string) => void;
  onOpenBook: (id: string) => void;
  onOpenPage: (id: string) => void;
  /** `null` adds a top-level note, an id adds a sub-note under that note. */
  onNewNote: (parentId: string | null) => void;
  onAddTextbook: () => void;
  onRenameNote: (id: string, title: string) => void;
  onRenameBook: (id: string, title: string) => void;
  onDuplicateNote: (id: string) => void;
  onMoveNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onRevealBook: (id: string) => void;
  onRemoveBook: (id: string) => void;
  /** Pointer-down on a book or note row: may become a drag into a pane (a plain click still opens it). */
  onDragStart?: (e: PointerEvent<HTMLElement>, item: Item, label: string) => void;
}

const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };

type Kind = "note" | "book";
type Menu = { id: string; kind: Kind; sub: boolean; title: string; anchor: Rect };

/** The notebook dock: notebook switcher, search, textbooks and notes with always-reachable edit points. */
export function NotebookTree(p: Props) {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const needle = q.trim().toLowerCase();

  const books = useMemo(() => p.data.books.filter((b) => !needle || b.title.toLowerCase().includes(needle)), [p.data.books, needle]);
  const notes = useMemo(
    () => noteTree(p.data)
      .map((n) => ({ ...n, children: n.children.filter((c) => !needle || c.title.toLowerCase().includes(needle) || n.page.title.toLowerCase().includes(needle)) }))
      .filter((n) => !needle || n.children.length > 0 || n.page.title.toLowerCase().includes(needle)),
    [p.data, needle],
  );
  const hasNotebook = p.currentFolder !== null;
  const off = p.busy;

  const lastNonce = useRef<number | null>(p.renameRequest?.nonce ?? null);
  useEffect(() => {
    const r = p.renameRequest;
    if (!r || r.nonce === lastNonce.current) return;
    lastNonce.current = r.nonce;
    const parent = p.data.pages[r.id]?.parentId;
    if (parent) setCollapsed((c) => { if (!c.has(parent)) return c; const n = new Set(c); n.delete(parent); return n; });
    setRenaming(r.id);
  }, [p.renameRequest, p.data.pages]);

  const toggle = (id: string) => setCollapsed((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const menuItems = (m: Menu): MenuEntry[] =>
    m.kind === "book"
      ? [
          { label: "Rename", onSelect: () => setRenaming(m.id) },
          { label: "Show in Finder", onSelect: () => p.onRevealBook(m.id) },
          "separator",
          { label: "Remove from notebook…", danger: true, onSelect: () => p.onRemoveBook(m.id) },
        ]
      : [
          { label: "Rename", onSelect: () => setRenaming(m.id) },
          ...(m.sub ? [] : [{ label: "Add a sub-note", onSelect: () => p.onNewNote(m.id) }]),
          { label: "Duplicate", onSelect: () => p.onDuplicateNote(m.id) },
          { label: "Move to…", onSelect: () => p.onMoveNote(m.id) },
          "separator",
          { label: "Delete note…", danger: true, onSelect: () => p.onDeleteNote(m.id) },
        ];

  const row = (kind: Kind, id: string, rawTitle: string, opts: { sub?: boolean; chevron?: "open" | "closed" | "none"; add?: boolean }) => {
    const title = rawTitle.trim() || "Untitled";
    const on = (kind === "book" ? p.openBookIds : p.openPageIds).has(id);
    const item: Item = kind === "book" ? { kind: "book", bookId: id } : { kind: "note", pageId: id };
    const Icon = kind === "book" ? BookOpen : FileText;
    return (
      <div
        key={id}
        className={"dk-row" + (opts.sub ? " dk-row--sub" : "") + (on ? " dk-row--on" : "")}
        onPointerDown={(e) => {
          const t = e.target as Element;
          if (t.closest("button:not(.dk-row-t), input")) return;
          p.onDragStart?.(e, item, title);
        }}
      >
        {opts.chevron === "none" && <span className="dk-chev dk-chev--ph" />}
        {opts.chevron && opts.chevron !== "none" && (
          <button type="button" className="dk-ib dk-chev" disabled={off} aria-expanded={opts.chevron === "open"} aria-label={(opts.chevron === "open" ? "Collapse " : "Expand ") + title} onClick={() => toggle(id)}>
            {opts.chevron === "open" ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
        <Icon size={14} className="dk-row-ic" aria-hidden="true" />
        {renaming === id ? (
          <InlineRename
            value={rawTitle}
            label={"Rename " + title}
            onCancel={() => setRenaming(null)}
            onCommit={(next) => { setRenaming(null); if (kind === "book") p.onRenameBook(id, next); else p.onRenameNote(id, next); }}
          />
        ) : (
          <>
            <button
              type="button"
              className="dk-row-t"
              disabled={off}
              onClick={() => (kind === "book" ? p.onOpenBook(id) : p.onOpenPage(id))}
              onDoubleClick={() => setRenaming(id)}
              onKeyDown={(e) => { if (e.key === "F2") { e.preventDefault(); setRenaming(id); } }}
            >
              {title}
            </button>
            <span className="dk-row-acts">
              {opts.add && (
                <button type="button" className="dk-ib" disabled={off} aria-label={"Add a sub-note to " + title} title="Add a sub-note" onClick={() => p.onNewNote(id)}>
                  <Plus size={14} />
                </button>
              )}
              <button
                type="button"
                className="dk-ib"
                disabled={off}
                aria-label={"Actions for " + title}
                aria-haspopup="menu"
                title="Rename, move, delete"
                onClick={(e) => setMenu({ id, kind, sub: !!opts.sub, title, anchor: rectOf(e.currentTarget) })}
              >
                <MoreHorizontal size={14} />
              </button>
            </span>
          </>
        )}
      </div>
    );
  };

  return (
    <nav className={"col tree dk-tree" + (edit ? " dk-edit" : "")} aria-label="Notebook">
      <div className="dk-head">
        {p.pin}
        <span className="dk-head-t">Notebook</span>
        <button type="button" className="dk-edtog" aria-pressed={edit} disabled={off} title="Show edit buttons on every row" onClick={() => setEdit((v) => !v)}>
          <Pencil size={13} aria-hidden="true" />
          Edit
        </button>
      </div>
      <div className="dk-nbblock">
        <NotebookSwitcher name={p.notebookName} recent={p.recent} currentFolder={p.currentFolder} disabled={off} onPick={p.onPickNotebook} onNew={p.onNewNotebook} onOpenFolder={p.onOpenFolder} notebooksFolder={p.notebooksFolder} onSetNotebooksFolder={p.onSetNotebooksFolder} onRename={p.onRenameNotebook} onRemove={p.onRemoveNotebook} onReveal={p.onRevealNotebook} />
        <input className="field dk-search" placeholder="Search this notebook" aria-label="Search this notebook" value={q} onChange={(e) => setQ(e.target.value)} disabled={!hasNotebook} />
      </div>
      <div className="dk-body">
        <div className="dk-gh">
          <span>Textbooks</span>
          <button type="button" className="dk-ib" disabled={!hasNotebook || off} aria-label="Add a textbook" title="Add a textbook" onClick={p.onAddTextbook}><Plus size={14} /></button>
        </div>
        {hasNotebook && books.length === 0 && <p className="dk-empty">{needle ? "No match." : "None yet."}</p>}
        {books.map((b) => row("book", b.id, b.title, {}))}
        <div className="dk-gh">
          <span>Notes</span>
          <button type="button" className="dk-ib" disabled={!hasNotebook || off} aria-label="New note" title="New note" onClick={() => p.onNewNote(null)}><Plus size={14} /></button>
        </div>
        {hasNotebook && notes.length === 0 && <p className="dk-empty">{needle ? "No match." : "No notes yet."}</p>}
        {notes.map(({ page: pg, children }) => {
          const open = !!needle || !collapsed.has(pg.id);
          return (
            <div key={pg.id} className="dk-grp">
              {row("note", pg.id, pg.title, { chevron: children.length === 0 ? "none" : open ? "open" : "closed", add: true })}
              {open && children.length > 0 && <div className="dk-kids">{children.map((c) => row("note", c.id, c.title, { sub: true }))}</div>}
            </div>
          );
        })}
      </div>
      <div className="dk-foot">
        <button type="button" className="btn pri" onClick={() => p.onNewNote(null)} disabled={!hasNotebook || off}>New note</button>
        <button type="button" className="btn" onClick={p.onAddTextbook} disabled={!hasNotebook || off}>Add textbook</button>
      </div>
      {menu && <RowMenu anchor={menu.anchor} items={menuItems(menu)} label={"Actions for " + menu.title} onClose={() => setMenu(null)} />}
    </nav>
  );
}
