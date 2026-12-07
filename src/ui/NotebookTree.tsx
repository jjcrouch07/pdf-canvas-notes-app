import { BookOpen, FileText, MoreHorizontal, Pencil, Plus, Tag } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Item } from "../workspace/model";
import type { NotebookData } from "../core/types";
import { pagesInOrder } from "../core/notebookOps";
import { allTags, groupByTag } from "../core/labels";
import { Modal } from "./Modal";
import { TagEditor, withPending } from "./docks/TagEditor";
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
  onNewNote: () => void;
  onAddTextbook: () => void;
  onRenameNote: (id: string, title: string) => void;
  onRenameBook: (id: string, title: string) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onRevealBook: (id: string) => void;
  onRemoveBook: (id: string) => void;
  /** Replaces a note's tags. */
  onSetNoteTags?: (id: string, tags: string[]) => void;
  /** Starts moving a note to another notebook. */
  onMoveNote?: (id: string) => void;
  /** True for a notebook open in another window. */
  openElsewhere?: (folder: string) => boolean;
  /** Replaces the open notebook's tags. */
  onSetNotebookTags?: (folder: string, tags: string[]) => void;
  /** Pointer-down on a book or note row: may become a drag into a pane (a plain click still opens it). */
  onDragStart?: (e: PointerEvent<HTMLElement>, item: Item, label: string) => void;
}

const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };

type Kind = "note" | "book";
type Menu = { id: string; kind: Kind; title: string; anchor: Rect };

/** The notebook dock: notebook switcher, search, textbooks and notes with always-reachable edit points. */
export function NotebookTree(p: Props) {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [tagging, setTagging] = useState<{ id: string; title: string; draft: string[] } | null>(null);
  const pendingTag = useRef("");
  const [grouped, setGrouped] = useState<boolean>(() => { try { return window.localStorage.getItem("pdfnotes.groupByTag") === "1"; } catch { return false; } });
  const toggleGrouped = () => setGrouped((g) => { const n = !g; try { window.localStorage.setItem("pdfnotes.groupByTag", n ? "1" : "0"); } catch { /* a convenience only */ } return n; });
  const needle = q.trim().toLowerCase();

  const books = useMemo(() => p.data.books.filter((b) => !needle || b.title.toLowerCase().includes(needle)), [p.data.books, needle]);
  const notes = useMemo(() => pagesInOrder(p.data).filter((n) => !needle || n.title.toLowerCase().includes(needle)), [p.data, needle]);
  const hasNotebook = p.currentFolder !== null;
  const off = p.busy;

  const lastNonce = useRef<number | null>(p.renameRequest?.nonce ?? null);
  useEffect(() => {
    const r = p.renameRequest;
    if (!r || r.nonce === lastNonce.current) return;
    lastNonce.current = r.nonce;
    setRenaming(r.id);
  }, [p.renameRequest]);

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
          { label: "Duplicate", onSelect: () => p.onDuplicateNote(m.id) },
          ...(p.onMoveNote ? [{ label: "Move to notebook…", onSelect: () => p.onMoveNote?.(m.id) }] : []),
          ...(p.onSetNoteTags ? [{ label: "Tags…", onSelect: () => setTagging({ id: m.id, title: m.title, draft: p.data.pages[m.id]?.tags ?? [] }) }] : []),
          "separator",
          { label: "Delete note…", danger: true, onSelect: () => p.onDeleteNote(m.id) },
        ];

  const row = (kind: Kind, id: string, rawTitle: string, keySuffix = "") => {
    const title = rawTitle.trim() || "Untitled";
    const on = (kind === "book" ? p.openBookIds : p.openPageIds).has(id);
    const item: Item = kind === "book" ? { kind: "book", bookId: id } : { kind: "note", pageId: id };
    const Icon = kind === "book" ? BookOpen : FileText;
    return (
      <div
        key={id + keySuffix}
        className={"dk-row" + (on ? " dk-row--on" : "")}
        onPointerDown={(e) => {
          const t = e.target as Element;
          if (t.closest("button:not(.dk-row-t), input")) return;
          p.onDragStart?.(e, item, title);
        }}
      >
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
              <button
                type="button"
                className="dk-ib"
                disabled={off}
                aria-label={"Actions for " + title}
                aria-haspopup="menu"
                title="Rename, duplicate, delete"
                onClick={(e) => setMenu({ id, kind, title, anchor: rectOf(e.currentTarget) })}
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
        <NotebookSwitcher name={p.notebookName} recent={p.recent} currentFolder={p.currentFolder} disabled={off} onPick={p.onPickNotebook} openElsewhere={p.openElsewhere} onNew={p.onNewNotebook} onOpenFolder={p.onOpenFolder} notebooksFolder={p.notebooksFolder} onSetNotebooksFolder={p.onSetNotebooksFolder} onRename={p.onRenameNotebook} onRemove={p.onRemoveNotebook} onReveal={p.onRevealNotebook} onSetTags={p.onSetNotebookTags} />
        <input className="field dk-search" placeholder="Search this notebook" aria-label="Search this notebook" value={q} onChange={(e) => setQ(e.target.value)} disabled={!hasNotebook} />
      </div>
      <div className="dk-body">
        <div className="dk-gh">
          <span>Textbooks</span>
          <button type="button" className="dk-ib" disabled={!hasNotebook || off} aria-label="Add a textbook" title="Add a textbook" onClick={p.onAddTextbook}><Plus size={14} /></button>
        </div>
        {hasNotebook && books.length === 0 && <p className="dk-empty">{needle ? "No match." : "None yet."}</p>}
        {books.map((b) => row("book", b.id, b.title))}
        <div className="dk-gh">
          <span>Notes</span>
          <span className="dk-gh-acts">
            <button type="button" className={"dk-ib" + (grouped ? " dk-ib--on" : "")} aria-pressed={grouped} disabled={!hasNotebook || off} aria-label="Group notes by tag" title="Group notes by tag" onClick={toggleGrouped}><Tag size={13} /></button>
            <button type="button" className="dk-ib" disabled={!hasNotebook || off} aria-label="New note" title="New note" onClick={p.onNewNote}><Plus size={14} /></button>
          </span>
        </div>
        {hasNotebook && notes.length === 0 && <p className="dk-empty">{needle ? "No match." : "No notes yet."}</p>}
        {grouped
          ? groupByTag(notes, (n) => n.tags).map((g) => (
              <div key={g.tag ?? "none"}>
                <div className="dk-tag-h">{g.tag ?? "No tag"}</div>
                {g.items.map((pg) => row("note", pg.id, pg.title, g.tag ?? "none"))}
              </div>
            ))
          : notes.map((pg) => row("note", pg.id, pg.title))}
      </div>
      <div className="dk-foot">
        <button type="button" className="btn pri" onClick={p.onNewNote} disabled={!hasNotebook || off}>New note</button>
        <button type="button" className="btn" onClick={p.onAddTextbook} disabled={!hasNotebook || off}>Add textbook</button>
      </div>
      {tagging && p.onSetNoteTags && (
        <Modal
          title={`Tags for ${tagging.title}`} confirmLabel="Save"
          body="Mark what this note covers, for example Test 1."
          extra={<TagEditor tags={tagging.draft} suggestions={allTags(Object.values(p.data.pages).map((n) => n.tags))} label="Tags" pendingRef={pendingTag} onChange={(draft) => setTagging({ ...tagging, draft })} />}
          onConfirm={() => { p.onSetNoteTags?.(tagging.id, withPending(tagging.draft, pendingTag.current, allTags(Object.values(p.data.pages).map((n) => n.tags)))); pendingTag.current = ""; setTagging(null); }}
          onCancel={() => { pendingTag.current = ""; setTagging(null); }}
        />
      )}
      {menu && <RowMenu anchor={menu.anchor} items={menuItems(menu)} label={"Actions for " + menu.title} onClose={() => setMenu(null)} />}
    </nav>
  );
}
