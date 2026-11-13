import { useMemo, useState, type ReactNode } from "react";
import { colorOf, colorVar } from "../core/highlight";
import type { Highlight, Textbook } from "../core/types";

export const HIGHLIGHT_DRAG_TYPE = "application/x-pdfnotes-highlight";

type Tab = "all" | "page" | "unused";

interface Props {
  /** The shell's pin button, shown last in the header. */
  pin: ReactNode;
  notebookName: string | null;
  books: Textbook[];
  highlights: Highlight[];
  labelFor: (bookId: string, page: number) => string;
  quotedIds: Set<string>;
  flashId: string | null;
  /** Open textbook and its current file page, for the "This page" tab. */
  openBookId: string | null;
  currentPage: number;
  canAddToNote: boolean;
  onGoToPage: (h: Highlight) => void;
  onAddToNote: (h: Highlight) => void;
  onJumpToNotes: (h: Highlight) => void;
  onDelete: (id: string) => void;
}

/** Docked on the right, scoped to the open notebook. */
export function LibraryPane(p: Props) {
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();

  const shown = useMemo(
    () => p.highlights
      .filter((h) => (tab === "page" ? h.bookId === p.openBookId && h.page === p.currentPage : tab === "unused" ? !p.quotedIds.has(h.id) : true))
      .filter((h) => !needle || h.text.toLowerCase().includes(needle))
      .sort((a, b) => a.page - b.page || a.created - b.created),
    [p.highlights, tab, needle, p.openBookId, p.currentPage, p.quotedIds],
  );
  const groups = p.books
    .map((b) => ({ book: b, items: shown.filter((h) => h.bookId === b.id) }))
    .filter((g) => g.items.length > 0);
  const unusedLeft = p.highlights.length > 0 && p.highlights.every((h) => p.quotedIds.has(h.id));

  return (
    <aside className="col lib-col" aria-label="Highlight library">
      <div className="strip">
        <strong>Highlights</strong>
        <span className="spacer" />
        <span className="mono" style={{ fontSize: 11, color: "var(--ink-2)" }}>{p.highlights.length} in {p.notebookName ?? "this notebook"}</span>
        {p.pin}
      </div>
      <div className="lib-tabs" role="tablist">
        {(["all", "page", "unused"] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === "all" ? "All" : t === "page" ? "This page" : "Unused"}</button>
        ))}
      </div>
      <div style={{ padding: "8px 10px 0" }}>
        <input className="field" style={{ width: "100%" }} placeholder="Search highlights" aria-label="Search highlights" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="lib-scroll">
        {p.highlights.length === 0 && <p className="empty"><b>No highlights yet</b>Select text in a textbook and choose Highlight. It shows up here, and you can drag it into a note.</p>}
        {p.highlights.length > 0 && shown.length === 0 && (
          <p className="empty"><b>{tab === "unused" && unusedLeft ? "Everything is in a note" : "Nothing here"}</b>{tab === "unused" && unusedLeft ? `All ${p.highlights.length} highlights are used. Switch to All to see them.` : tab === "page" ? "No highlights on this page." : "No highlight matches."}</p>
        )}
        {groups.map((g) => (
          <div key={g.book.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="lib-group">{g.book.title}</div>
            {g.items.map((h) => (
              <div
                key={h.id}
                className={"card" + (p.flashId === h.id ? " flash" : "")}
                style={{ "--card-hl": colorVar(colorOf(h)) } as React.CSSProperties}
                draggable
                onDragStart={(e) => { e.dataTransfer.setData(HIGHLIGHT_DRAG_TYPE, h.id); e.dataTransfer.effectAllowed = "copy"; }}
              >
                <div className="meta">
                  <span className="chip" role="img" aria-label={`${colorOf(h)[0].toUpperCase()}${colorOf(h).slice(1)} highlight`} title={`${colorOf(h)[0].toUpperCase()}${colorOf(h).slice(1)} highlight`} />
                  <span>p.{p.labelFor(h.bookId, h.page)}</span>
                  {p.quotedIds.has(h.id) && <button className="intag btn ghost" style={{ height: 22, padding: "0 6px" }} onClick={() => p.onJumpToNotes(h)} title="Jump to where it is in your notes">In note</button>}
                </div>
                <div className="q">{h.text}</div>
                <div className="acts">
                  <button className="btn" onClick={() => p.onGoToPage(h)}>Go to page</button>
                  <button className="btn pri" onClick={() => p.onAddToNote(h)} disabled={!p.canAddToNote} title={p.canAddToNote ? undefined : "Open or create a note first"}>Add to note</button>
                  <button className="btn ghost" onClick={() => p.onDelete(h.id)} aria-label="Delete highlight" style={{ marginLeft: "auto" }}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="lib-foot">Drag a highlight into the note.</div>
    </aside>
  );
}
