import { X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ContentsEntry } from "../core/toc";

interface Props {
  open: boolean;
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
  onClose: () => void;
  onSetOffset: (printedOfCurrent: number | null) => void;
  onAddEntry: (title: string, printedPage: number) => void;
}

/** Slides over the left of the PDF column. Clicking an entry jumps there and closes it. */
export function ContentsDrawer(p: Props) {
  const [filter, setFilter] = useState("");
  const [printed, setPrinted] = useState("");
  const [title, setTitle] = useState("");
  const [page, setPage] = useState("");

  useEffect(() => {
    if (!p.open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") p.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.open, p.onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = filter.trim().toLowerCase();
  const shown = q ? p.entries.filter((e) => e.title.toLowerCase().includes(q)) : p.entries;
  const addable = title.trim() !== "" && /^\d+$/.test(page);

  return (
    <aside className={"drawer" + (p.open ? " open" : "")} aria-label="Contents" aria-hidden={!p.open}>
      <div className="strip" style={{ paddingRight: 6 }}>
        <input className="field" style={{ flex: 1 }} placeholder="Filter contents" aria-label="Filter contents" value={filter} onChange={(e) => setFilter(e.target.value)} tabIndex={p.open ? 0 : -1} />
        <button className="btn icon ghost" onClick={p.onClose} aria-label="Close contents" tabIndex={p.open ? 0 : -1}><X size={16} strokeWidth={2} /></button>
      </div>
      {p.entries.length === 0 && (
        <p className="empty"><b>No contents in this PDF</b>Add the chapters you want to tag. Page numbers are the printed ones.</p>
      )}
      <div className="list">
        {shown.map((e) => (
          <button key={e.id} className={"entry" + (e.id === p.currentEntryId ? " on" : "") + (p.flashId === e.id ? " flash" : "")} style={{ paddingLeft: 8 + e.level * 16 }} onClick={() => p.onGoto(e)} tabIndex={p.open ? 0 : -1}>
            <span>{e.title}{p.taggedIds.has(e.id) && <span className="tagdot" aria-label="tagged in your notes" />}</span>
            <span className="pg">{p.labelOf(e.page)}</span>
          </button>
        ))}
      </div>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (addable) { p.onAddEntry(title.trim(), Number(page)); setTitle(""); setPage(""); } }}>
        <strong style={{ color: "var(--ink)" }}>Add entry</strong>
        <label>Title<input className="field" value={title} onChange={(e) => setTitle(e.target.value)} tabIndex={p.open ? 0 : -1} /></label>
        <label>Printed page<input className="field mono" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} style={{ width: 90 }} tabIndex={p.open ? 0 : -1} /></label>
        <button className="btn pri" type="submit" disabled={!addable} style={{ alignSelf: "flex-start" }} tabIndex={p.open ? 0 : -1}>Add entry</button>
      </form>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (/^\d+$/.test(printed)) { p.onSetOffset(Number(printed)); setPrinted(""); } }}>
        <strong style={{ color: "var(--ink)" }}>Page numbers</strong>
        <span className="inline">PDF page {p.currentPage} is printed page
          <input className="field mono" inputMode="numeric" aria-label="Printed page number" value={printed} onChange={(e) => setPrinted(e.target.value)} style={{ width: 56 }} tabIndex={p.open ? 0 : -1} />
        </span>
        <span className="inline">
          <button className="btn" type="submit" disabled={!/^\d+$/.test(printed)} tabIndex={p.open ? 0 : -1}>Set</button>
          <button className="btn" type="button" disabled={p.offset === null} onClick={() => p.onSetOffset(null)} tabIndex={p.open ? 0 : -1}>{p.hasLabels ? "Use PDF page labels" : "Use file pages"}</button>
        </span>
      </form>
      <div className="legend"><span className="tagdot" style={{ marginLeft: 0 }} />Tagged in your notes</div>
    </aside>
  );
}
