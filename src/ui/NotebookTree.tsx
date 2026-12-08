import { BookOpen, FileText, MoreHorizontal, Pencil, Plus, Tag } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Item } from "../workspace/model";
import type { NotebookData } from "../core/types";
import { pagesInOrder } from "../core/notebookOps";
import { groupByTag } from "../core/labels";
import { noteTagCount, noteTagList } from "../core/noteTags";
import { NoteTagsSection } from "./docks/NoteTagsSection";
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
  /** Adds a tag to the notebook's tag list. */
  onCreateNoteTag: (name: string) => void;
  /** Renames a tag in the list and on every note. */
  onRenameNoteTag: (from: string, to: string) => void;
  /** Deletes a tag from the list and every note. */
  onDeleteNoteTag: (name: string) => void;
  /** Adds the tag to the note, or removes it when the note has it. */
  onToggleNoteTag: (id: string, tag: string) => void;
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
  const [tagPanel, setTagPanel] = useState<string | null>(null);
  const [grouped, setGrouped] = useState<boolean>(() => { try { return window.localStorage.getItem("pdfnotes.groupByTag") === "1"; } catch { return false; } });
  const toggleGrouped = () => setGrouped((g) => { const n = !g; try { window.localStorage.setItem("pdfnotes.groupByTag", n ? "1" : "0"); } catch { /* a convenience only */ } return n; });
  const needle = q.trim().toLowerCase();

  const books = useMemo(() => p.data.books.filter((b) => !needle || b.title.toLowerCase().includes(needle)), [p.data.books, needle]);
  const notes = useMemo(() => pagesInOrder(p.data).filter((n) => !needle || n.title.toLowerCase().includes(needle)), [p.data, needle]);
  const hasNotebook = p.currentFolder !== null;
  const off = p.busy;

  const tagList = useMemo(() => noteTagList(p.data), [p.data]);
  const tagCounts = useMemo(() => tagList.map((name) => ({ name, count: noteTagCount(p.data, name) })), [p.data, tagList]);

  // An open tag panel closes on Escape or a press anywhere outside it and its "+ tag" button.
  useEffect(() => {
    if (tagPanel === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setTagPanel(null); };
    const onDown = (e: Event) => { if (!(e.target as Element).closest?.(".dk-tagpanel, .dk-addtag")) setTagPanel(null); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [tagPanel]);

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
          "separator",
          { label: "Delete note…", danger: true, onSelect: () => p.onDeleteNote(m.id) },
        ];

  // In group-by-tag mode a note can appear under several tags; only its first row gets the open panel.
  let panelShown = false;
  const row = (kind: Kind, id: string, rawTitle: string, keySuffix = "") => {
    const title = rawTitle.trim() || "Untitled";
    const on = (kind === "book" ? p.openBookIds : p.openPageIds).has(id);
    const item: Item = kind === "book" ? { kind: "book", bookId: id } : { kind: "note", pageId: id };
    const Icon = kind === "book" ? BookOpen : FileText;
    const noteTags = kind === "note" ? p.data.pages[id]?.tags ?? [] : [];
    const showPanel = kind === "note" && tagPanel === id && !panelShown;
    if (showPanel) panelShown = true;
    return (
      <Fragment key={id + keySuffix}>
      <div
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
            <div className="dk-row-main">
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
              {noteTags.length > 0 && <div className="dk-chips dk-rowtags">{noteTags.map((t) => <span key={t} className="dk-tagchip">{t}</span>)}</div>}
            </div>
            <span className="dk-row-acts">
              {kind === "note" && (
                <button type="button" className="dk-addtag" disabled={off} aria-label={"Tag " + title} aria-expanded={tagPanel === id} onClick={() => setTagPanel((cur) => (cur === id ? null : id))}>+ tag</button>
              )}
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
      {showPanel && (
        <div className="dk-tagpanel" role="group" aria-label={"Tags for " + title}>
          {tagList.length === 0 ? (
            <p className="dk-empty">Add tags in the Tags section first.</p>
          ) : (
            <div className="dk-chips">
              {tagList.map((t) => {
                const has = noteTags.some((x) => x.toLowerCase() === t.toLowerCase());
                return <button key={t} type="button" className={"dk-tagchip dk-tagchip--btn" + (has ? " on" : "")} aria-pressed={has} disabled={off} onClick={() => p.onToggleNoteTag(id, t)}>{t}</button>;
              })}
            </div>
          )}
        </div>
      )}
      </Fragment>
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
        <NoteTagsSection tags={tagCounts} disabled={!hasNotebook || off} onCreate={p.onCreateNoteTag} onRename={p.onRenameNoteTag} onDelete={p.onDeleteNoteTag} />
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
      {menu && <RowMenu anchor={menu.anchor} items={menuItems(menu)} label={"Actions for " + menu.title} onClose={() => setMenu(null)} />}
    </nav>
  );
}
