import { useMemo, useState, type PointerEvent, type ReactNode } from "react";
import type { Item } from "../workspace/model";
import type { NotebookData } from "../core/types";
import { noteTree } from "../core/noteTree";
import { NotebookSwitcher } from "./NotebookSwitcher";
import type { RecentNotebook } from "../core/recent";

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
  onPickNotebook: (folder: string) => void;
  onNewNotebook: () => void;
  onOpenFolder: () => void;
  onRenameNotebook: (folder: string, name: string) => void;
  onRemoveNotebook: (folder: string) => void;
  onRevealNotebook: (folder: string) => void;
  onOpenBook: (id: string) => void;
  onOpenPage: (id: string) => void;
  onNewNote: () => void;
  onAddTextbook: () => void;
  /** Pointer-down on a book or note row: may become a drag into a pane (a plain click still opens it). */
  onDragStart?: (e: PointerEvent<HTMLElement>, item: Item, label: string) => void;
}

export function NotebookTree(p: Props) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const books = useMemo(() => p.data.books.filter((b) => !needle || b.title.toLowerCase().includes(needle)), [p.data.books, needle]);
  const notes = useMemo(
    () => noteTree(p.data)
      .map((n) => ({ ...n, children: n.children.filter((c) => !needle || c.title.toLowerCase().includes(needle) || n.page.title.toLowerCase().includes(needle)) }))
      .filter((n) => !needle || n.children.length > 0 || n.page.title.toLowerCase().includes(needle)),
    [p.data, needle],
  );
  const hasNotebook = p.currentFolder !== null;

  return (
    <nav className="col tree" aria-label="Notebook">
      <div className="strip">
        {p.pin}
        <NotebookSwitcher name={p.notebookName} recent={p.recent} currentFolder={p.currentFolder} disabled={p.busy} onPick={p.onPickNotebook} onNew={p.onNewNotebook} onOpenFolder={p.onOpenFolder} onRename={p.onRenameNotebook} onRemove={p.onRemoveNotebook} onReveal={p.onRevealNotebook} />
      </div>
      <div className="tree-search">
        <input className="field" style={{ width: "100%" }} placeholder="Search this notebook" aria-label="Search this notebook" value={q} onChange={(e) => setQ(e.target.value)} disabled={!hasNotebook} />
      </div>
      <div className="tree-body">
        <div className="group">Textbooks</div>
        {hasNotebook && books.length === 0 && <p className="empty" style={{ padding: "4px 12px" }}>{needle ? "No match." : "None yet."}</p>}
        {books.map((b) => (
          <button key={b.id} className={"row file" + (p.openBookIds.has(b.id) ? " on" : "")} onClick={() => p.onOpenBook(b.id)} onPointerDown={(e) => p.onDragStart?.(e, { kind: "book", bookId: b.id }, b.title)}>
            <span className="t">{b.title}</span>
            {p.openBookIds.has(b.id) && <span className="badge">PDF</span>}
          </button>
        ))}
        <div className="group">Notes</div>
        {hasNotebook && notes.length === 0 && <p className="empty" style={{ padding: "4px 12px" }}>{needle ? "No match." : "No notes yet."}</p>}
        {notes.map(({ page: pg, children }) => (
          <div key={pg.id}>
            <button className={"row" + (p.openPageIds.has(pg.id) ? " on" : "")} style={{ fontWeight: 700 }} onClick={() => p.onOpenPage(pg.id)} onPointerDown={(e) => p.onDragStart?.(e, { kind: "note", pageId: pg.id }, pg.title)}>
              <span className="t">{pg.title}</span>
              {p.openPageIds.has(pg.id) && <span className="badge">Note</span>}
            </button>
            {children.map((c) => (
              <button key={c.id} className={"row sub" + (p.openPageIds.has(c.id) ? " on" : "")} onClick={() => p.onOpenPage(c.id)} onPointerDown={(e) => p.onDragStart?.(e, { kind: "note", pageId: c.id }, c.title)}>
                <span className="t">{c.title}</span>
                {p.openPageIds.has(c.id) && <span className="badge">Note</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="tree-foot">
        <button className="btn pri" onClick={p.onNewNote} disabled={!hasNotebook || p.busy}>New note</button>
        <button className="btn" onClick={p.onAddTextbook} disabled={!hasNotebook || p.busy}>Add textbook</button>
      </div>
    </nav>
  );
}
