import { useState } from "react";
import type { ContentsEntry } from "../core/toc";

export interface ContentsPanelProps {
  entries: ContentsEntry[];
  currentEntryId: string | null;
  taggedIds: Set<string>;
  flashId: string | null;
  labelOf: (page: number) => string;
  currentPage: number;
  /** Current manual offset, or null when PDF page labels (or file pages) are used. */
  offset: number | null;
  hasLabels: boolean;
  onGoto: (entry: ContentsEntry) => void;
  onSetOffset: (printedOfCurrent: number | null) => void;
  onAddEntry: (title: string, printedPage: number) => void;
}

/** The chapter list inside the pages rail. Clicking an entry jumps there; the rail stays open. */
export function ContentsPanel(p: ContentsPanelProps) {
  const [filter, setFilter] = useState("");
  const [printed, setPrinted] = useState("");
  const [title, setTitle] = useState("");
  const [page, setPage] = useState("");

  const q = filter.trim().toLowerCase();
  const shown = q ? p.entries.filter((e) => e.title.toLowerCase().includes(q)) : p.entries;
  const addable = title.trim() !== "" && /^\d+$/.test(page);

  return (
    <div className="contents-panel" aria-label="Contents">
      <div className="cp-filter">
        <input className="field" placeholder="Filter contents" aria-label="Filter contents" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {p.entries.length === 0 && (
        <p className="empty"><b>No contents in this PDF</b>Add the chapters you want to tag. Page numbers are the printed ones.</p>
      )}
      <div className="list">
        {shown.map((e) => (
          <button key={e.id} className={"entry" + (e.id === p.currentEntryId ? " on" : "") + (p.flashId === e.id ? " flash" : "")} style={{ paddingLeft: 8 + e.level * 16 }} onClick={() => p.onGoto(e)}>
            <span>{e.title}{p.taggedIds.has(e.id) && <span className="tagdot" aria-label="tagged in your notes" />}</span>
            <span className="pg">{p.labelOf(e.page)}</span>
          </button>
        ))}
      </div>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (addable) { p.onAddEntry(title.trim(), Number(page)); setTitle(""); setPage(""); } }}>
        <strong style={{ color: "var(--ink)" }}>Add entry</strong>
        <label>Title<input className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Printed page<input className="field mono" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} style={{ width: 90 }} /></label>
        <button className="btn pri" type="submit" disabled={!addable} style={{ alignSelf: "flex-start" }}>Add entry</button>
      </form>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (/^\d+$/.test(printed)) { p.onSetOffset(Number(printed)); setPrinted(""); } }}>
        <strong style={{ color: "var(--ink)" }}>Page numbers</strong>
        <span className="inline">PDF page {p.currentPage} is printed page
          <input className="field mono" inputMode="numeric" aria-label="Printed page number" value={printed} onChange={(e) => setPrinted(e.target.value)} style={{ width: 56 }} />
        </span>
        <span className="inline">
          <button className="btn" type="submit" disabled={!/^\d+$/.test(printed)}>Set</button>
          <button className="btn" type="button" disabled={p.offset === null} onClick={() => p.onSetOffset(null)}>{p.hasLabels ? "Use PDF page labels" : "Use file pages"}</button>
        </span>
      </form>
      <div className="legend"><span className="tagdot" style={{ marginLeft: 0 }} />Tagged in your notes</div>
    </div>
  );
}
