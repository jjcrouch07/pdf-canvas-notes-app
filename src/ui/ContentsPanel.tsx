import { ChevronDown, ChevronsUpDown, Ellipsis } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ancestorIds, parentIds, visibleEntries, type ContentsEntry } from "../core/toc";

export interface ContentsPanelProps {
  entries: ContentsEntry[];
  currentEntryId: string | null;
  taggedIds: Set<string>;
  flashId: string | null;
  /** File pages that carry a bookmark, shown as a ribbon beside the entry that starts there. */
  bookmarkedPages: Set<number>;
  labelOf: (page: number) => string;
  currentPage: number;
  /** Current manual offset, or null when PDF page labels (or file pages) are used. */
  offset: number | null;
  hasLabels: boolean;
  onGoto: (entry: ContentsEntry) => void;
  onSetOffset: (printedOfCurrent: number | null) => void;
  onAddEntry: (title: string, printedPage: number) => void;
}

/** The chapter list inside the pages rail. Chapters fold; clicking an entry jumps there and the rail stays open. */
export function ContentsPanel(p: ContentsPanelProps) {
  const [filter, setFilter] = useState("");
  const [printed, setPrinted] = useState("");
  const [title, setTitle] = useState("");
  const [page, setPage] = useState("");
  const [more, setMore] = useState(false);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);

  const parents = useMemo(() => new Set(parentIds(p.entries)), [p.entries]);

  // The chapter being read stays visible: unfold what hides it and bring it into view.
  useEffect(() => {
    const id = p.currentEntryId;
    if (!id) return;
    const hiding = ancestorIds(p.entries, id).filter((a) => folded.has(a));
    if (hiding.length) setFolded((f) => new Set([...f].filter((x) => !hiding.includes(x))));
    list.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [p.currentEntryId]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = filter.trim().toLowerCase();
  const shown = q ? p.entries.filter((e) => e.title.toLowerCase().includes(q)) : visibleEntries(p.entries, folded);
  const addable = title.trim() !== "" && /^\d+$/.test(page);
  const allFolded = parents.size > 0 && [...parents].every((id) => folded.has(id));
  const toggle = (id: string) => setFolded((f) => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="contents-panel" aria-label="Contents">
      <div className="cp-tools">
        <input className="field" placeholder="Filter contents" aria-label="Filter contents" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button type="button" className="btn icon" title={allFolded ? "Expand all" : "Collapse all"} aria-label={allFolded ? "Expand all chapters" : "Collapse all chapters"} disabled={parents.size === 0} onClick={() => setFolded(allFolded ? new Set() : new Set(parents))}><ChevronsUpDown size={14} strokeWidth={2.2} /></button>
        <button type="button" className="btn icon" title="Add entry, page numbers" aria-label="Add entry and page numbers" aria-expanded={more} aria-pressed={more} onClick={() => setMore((m) => !m)}><Ellipsis size={14} strokeWidth={2.2} /></button>
      </div>
      {more && (
        <div className="cp-pop">
          <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (addable) { p.onAddEntry(title.trim(), Number(page)); setTitle(""); setPage(""); } }}>
            <strong>Add entry</strong>
            <label>Title<input className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label>Printed page<input className="field mono" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} style={{ width: 90 }} /></label>
            <button className="btn pri" type="submit" disabled={!addable} style={{ alignSelf: "flex-start" }}>Add entry</button>
          </form>
          <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (/^\d+$/.test(printed)) { p.onSetOffset(Number(printed)); setPrinted(""); } }}>
            <strong>Page numbers</strong>
            <span className="inline">PDF page {p.currentPage} is printed page
              <input className="field mono" inputMode="numeric" aria-label="Printed page number" value={printed} onChange={(e) => setPrinted(e.target.value)} style={{ width: 56 }} />
            </span>
            <span className="inline">
              <button className="btn" type="submit" disabled={!/^\d+$/.test(printed)}>Set</button>
              <button className="btn" type="button" disabled={p.offset === null} onClick={() => p.onSetOffset(null)}>{p.hasLabels ? "Use PDF page labels" : "Use file pages"}</button>
            </span>
          </form>
        </div>
      )}
      {p.entries.length === 0 && (
        <p className="empty"><b>No contents in this PDF</b>Add the chapters you want to tag with the ⋯ button. Page numbers are the printed ones.</p>
      )}
      {q && shown.length === 0 && p.entries.length > 0 && <p className="empty">No chapter matches “{filter.trim()}”.</p>}
      <div className="list" ref={list}>
        {shown.map((e) => {
          const has = parents.has(e.id);
          const open = !folded.has(e.id);
          const cur = e.id === p.currentEntryId;
          return (
            <div key={e.id} className={"entry-row lv" + Math.min(e.level, 3)} style={{ paddingLeft: q ? 0 : e.level * 14 }}>
              {!q && (has
                ? <button type="button" className="fold" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${e.title}`} onClick={() => toggle(e.id)}><ChevronDown size={12} strokeWidth={2.4} className="chev" /></button>
                : <span className="fold none" aria-hidden />)}
              <button type="button" className={"entry" + (cur ? " on" : "") + (p.flashId === e.id ? " flash" : "")} aria-current={cur ? "true" : undefined} onClick={() => p.onGoto(e)}>
                <span className="tt">{e.title}{p.bookmarkedPages.has(e.page) && <span className="markpip" aria-label="bookmarked" />}{p.taggedIds.has(e.id) && <span className="tagdot" aria-label="tagged in your notes" />}</span>
                <span className="pg">{p.labelOf(e.page)}</span>
              </button>
            </div>
          );
        })}
      </div>
      <div className="legend"><span className="tagdot" style={{ marginLeft: 0 }} />Tagged in your notes<span className="spacer" /><span className="markpip" style={{ marginLeft: 0 }} />Bookmarked</div>
    </div>
  );
}
