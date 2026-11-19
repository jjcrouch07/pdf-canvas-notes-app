import { Plus } from "lucide-react";
import { useMemo, useState, type PointerEvent, type ReactNode } from "react";
import type { Item } from "../workspace/model";
import type { NotebookData } from "../core/types";
import { NotebookSwitcher } from "./NotebookSwitcher";
import type { RecentNotebook } from "../core/recent";

const SECTION_DOTS = ["var(--accent)", "#d99a00", "#6b7a90", "#b45309", "#7c5cc4"];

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
  selectedSectionId: string | null;
  busy: boolean;
  onPickNotebook: (folder: string) => void;
  onNewNotebook: () => void;
  onOpenFolder: () => void;
  onManage: () => void;
  onOpenBook: (id: string) => void;
  onOpenPage: (id: string) => void;
  onSelectSection: (id: string) => void;
  onNewNote: () => void;
  onNewSection: () => void;
  onAddTextbook: () => void;
  /** Pointer-down on a book or note row: may become a drag into a pane (a plain click still opens it). */
  onDragStart?: (e: PointerEvent<HTMLElement>, item: Item, label: string) => void;
}

export function NotebookTree(p: Props) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const books = useMemo(() => p.data.books.filter((b) => !needle || b.title.toLowerCase().includes(needle)), [p.data.books, needle]);
  const sections = useMemo(
    () => p.data.sections
      .map((s) => ({ ...s, pages: s.pageIds.map((id) => p.data.pages[id]).filter(Boolean).filter((pg) => !needle || pg.title.toLowerCase().includes(needle) || s.title.toLowerCase().includes(needle)) }))
      .filter((s) => !needle || s.pages.length > 0 || s.title.toLowerCase().includes(needle)),
    [p.data.sections, p.data.pages, needle],
  );
  const hasNotebook = p.currentFolder !== null;

  return (
    <nav className="col tree" aria-label="Notebook">
      <div className="strip">
        {p.pin}
        <NotebookSwitcher name={p.notebookName} recent={p.recent} currentFolder={p.currentFolder} disabled={p.busy} onPick={p.onPickNotebook} onNew={p.onNewNotebook} onOpenFolder={p.onOpenFolder} onManage={p.onManage} />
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
        <div className="group">
          <span>Notes</span>
          <button className="btn ghost icon" style={{ height: 22, width: 22 }} onClick={p.onNewSection} aria-label="New section" disabled={!hasNotebook || p.busy}><Plus size={14} strokeWidth={2.5} /></button>
        </div>
        {hasNotebook && sections.length === 0 && <p className="empty" style={{ padding: "4px 12px" }}>{needle ? "No match." : "No notes yet."}</p>}
        {sections.map((s, i) => (
          <div key={s.id}>
            <button className={"row" + (s.id === p.selectedSectionId ? " on" : "")} style={{ fontWeight: 700 }} onClick={() => p.onSelectSection(s.id)} aria-pressed={s.id === p.selectedSectionId}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}><span className="dotc" style={{ background: SECTION_DOTS[i % SECTION_DOTS.length] }} /><span className="t">{s.title}</span></span>
            </button>
            {s.pages.map((pg) => (
              <button key={pg.id} className={"row sub" + (p.openPageIds.has(pg.id) ? " on" : "")} onClick={() => p.onOpenPage(pg.id)} onPointerDown={(e) => p.onDragStart?.(e, { kind: "note", pageId: pg.id }, pg.title)}>
                <span className="t">{pg.title}</span>
                {p.openPageIds.has(pg.id) && <span className="badge">Note</span>}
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
