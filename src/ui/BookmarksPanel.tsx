import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Bookmark } from "../core/types";
import { InlineRename } from "./docks/InlineRename";

export interface BookmarksPanelProps {
  /** In page order. */
  marks: Bookmark[];
  currentPage: number;
  labelOf: (page: number) => string;
  /** The chapter a page sits under, for the second line of a row. */
  chapterOf: (page: number) => string;
  onGoto: (page: number) => void;
  onRemove: (id: string) => void;
  onRename: (id: string, title: string) => void;
  /** A bookmark just added: open its row in rename mode, then call `onEditStarted` so it is only asked once. */
  startEditing?: string | null;
  onEditStarted?: () => void;
}

/** The Marks view of the rail: the pages you return to. Click jumps, double-click or F2 renames, × removes. */
export function BookmarksPanel(p: BookmarksPanelProps) {
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const { startEditing, onEditStarted, marks } = p;
  useEffect(() => {
    if (startEditing && marks.some((m) => m.id === startEditing)) { setFilter(""); setEditing(startEditing); onEditStarted?.(); }
  }, [startEditing, marks, onEditStarted]);
  const q = filter.trim().toLowerCase();
  const shown = q ? p.marks.filter((m) => m.title.toLowerCase().includes(q) || p.chapterOf(m.page).toLowerCase().includes(q)) : p.marks;

  return (
    <div className="marks-panel" aria-label="Bookmarks">
      {p.marks.length > 0 && (
        <div className="cp-tools">
          <input className="field" placeholder="Filter bookmarks" aria-label="Filter bookmarks" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
      )}
      {p.marks.length === 0 && (
        <p className="empty"><b>No bookmarks yet</b>Press the bookmark button in the PDF header, or ⌘D, on a page you come back to.</p>
      )}
      {p.marks.length > 0 && shown.length === 0 && <p className="empty">No bookmark matches “{filter.trim()}”.</p>}
      <div className="list">
        {shown.map((m) => {
          const chapter = p.chapterOf(m.page);
          return (
            <div key={m.id} className={"bm-row" + (m.page === p.currentPage ? " here" : "")}>
              {editing === m.id ? (
                <InlineRename value={m.title} label="Bookmark name" onCommit={(t) => { p.onRename(m.id, t); setEditing(null); }} onCancel={() => setEditing(null)} />
              ) : (
                <button
                  type="button" className="bm-go" aria-current={m.page === p.currentPage ? "true" : undefined}
                  onClick={() => p.onGoto(m.page)} onDoubleClick={() => setEditing(m.id)}
                  onKeyDown={(e) => { if (e.key === "F2") { e.preventDefault(); setEditing(m.id); } }}
                >
                  <span className="flag" aria-hidden />
                  <span className="bm-t">{m.title}{chapter && <span className="bm-s">{chapter}</span>}</span>
                  <span className="pg">p. {p.labelOf(m.page)}</span>
                </button>
              )}
              {editing !== m.id && <button type="button" className="bm-x" aria-label={`Remove bookmark ${m.title}`} title="Remove bookmark" onClick={() => p.onRemove(m.id)}><X size={13} strokeWidth={2.4} /></button>}
            </div>
          );
        })}
      </div>
      <div className="legend">Bookmark the page you are on: star in the header or ⌘D</div>
    </div>
  );
}
