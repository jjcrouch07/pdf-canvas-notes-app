import { ArrowUpRight, ChevronDown, ChevronRight, LayoutGrid, List, MoreHorizontal, Search } from "lucide-react";
import { useMemo, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { filterHighlights, groupByBook, tabCounts, type HlTab } from "../core/highlightFilter";
import { colorOf, colorVar, HL_COLORS } from "../core/highlight";
import type { Highlight, HlColor, Textbook } from "../core/types";
import { loadHlLayout, saveHlLayout, type HlLayout } from "./docks/prefs";
import { RowMenu } from "./docks/RowMenu";
import type { Rect } from "./docks/placeMenu";

export const HIGHLIGHT_DRAG_TYPE = "application/x-pdfnotes-highlight";

/** Quotes longer than this get More / Less on a card. */
const LONG_QUOTE = 150;
const TABS: [HlTab, string][] = [["all", "All"], ["page", "This page"], ["unused", "Unused"]];
const cap = (c: HlColor) => c[0].toUpperCase() + c.slice(1);
const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
const prefStore = (): Storage | null => { try { return window.localStorage; } catch { return null; } };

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
  onChangeColor: (h: Highlight) => void;
  onCopyQuote: (h: Highlight) => void;
}

/** Docked on the right, scoped to the open notebook. */
export function LibraryPane(p: Props) {
  const [tab, setTab] = useState<HlTab>("all");
  const [query, setQuery] = useState("");
  const [color, setColor] = useState<HlColor | null>(null);
  const [layout, setLayout] = useState<HlLayout>(() => { const s = prefStore(); return s ? loadHlLayout(s) : "cards"; });
  const [more, setMore] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ h: Highlight; anchor: Rect } | null>(null);

  const f = { tab, color, query, openBookId: p.openBookId, currentPage: p.currentPage, quotedIds: p.quotedIds };
  const shown = useMemo(
    () => filterHighlights(p.highlights, f),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.highlights, tab, color, query, p.openBookId, p.currentPage, p.quotedIds],
  );
  const groups = groupByBook(shown, p.books);
  const counts = tabCounts(p.highlights, f);
  const unusedLeft = p.highlights.length > 0 && p.highlights.every((h) => p.quotedIds.has(h.id));

  const toggle = (set: ReadonlySet<string>, id: string): Set<string> => { const n = new Set(set); if (!n.delete(id)) n.add(id); return n; };
  const pickLayout = (v: HlLayout) => { setLayout(v); const s = prefStore(); if (s) saveHlLayout(s, v); };

  const actions = (h: Highlight) => {
    const quoted = p.quotedIds.has(h.id);
    const label = p.labelFor(h.bookId, h.page);
    return (
      <div className="dk-facts">
        <button type="button" className="btn dk-add" onClick={() => p.onAddToNote(h)} disabled={!p.canAddToNote} title={p.canAddToNote ? undefined : "Open or create a note first"}>
          {quoted ? "Add again" : "Add to note"}
        </button>
        <button type="button" className="dk-ib dk-ib--bd" aria-label={`Go to page ${label}`} title={`Go to page ${label}`} onClick={() => p.onGoToPage(h)}><ArrowUpRight size={14} /></button>
        <button type="button" className="dk-ib dk-ib--bd" aria-label="More actions" title="Copy, recolour, delete" aria-haspopup="menu" onClick={(e) => setMenu({ h, anchor: rectOf(e.currentTarget) })}><MoreHorizontal size={14} /></button>
      </div>
    );
  };

  const dragProps = (h: Highlight) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(HIGHLIGHT_DRAG_TYPE, h.id); e.dataTransfer.effectAllowed = "copy"; },
  });
  const cls = (h: Highlight, base: string) => base + (p.flashId === h.id ? " dk-flash" : "");

  const card = (h: Highlight) => {
    const c = colorOf(h);
    const long = h.text.length > LONG_QUOTE;
    const open = more.has(h.id);
    return (
      <div key={h.id} data-hid={h.id} className={cls(h, "dk-hl dk-card")} style={{ "--dk-c": colorVar(c) } as CSSProperties} {...dragProps(h)}>
        <div className="dk-inner">
          <div className="dk-meta">
            <span className="dk-chip" role="img" aria-label={`${cap(c)} highlight`} title={`${cap(c)} highlight`} />
            <span>p.{p.labelFor(h.bookId, h.page)}</span>
            {p.quotedIds.has(h.id) && <button type="button" className="dk-intag" onClick={() => p.onJumpToNotes(h)} title="Jump to where it is in your notes">In note</button>}
          </div>
          <div className={"dk-hl-q" + (long && !open ? " dk-hl-q--clamp" : "")}>{h.text}</div>
          {long && <button type="button" className="dk-more" aria-expanded={open} onClick={() => setMore(toggle(more, h.id))}>{open ? "Less" : "More"}</button>}
          {actions(h)}
        </div>
      </div>
    );
  };

  const row = (h: Highlight) => {
    const c = colorOf(h);
    const sel = selected === h.id;
    const flip = () => setSelected(sel ? null : h.id);
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); }
    };
    return (
      <div
        key={h.id}
        data-hid={h.id}
        className={cls(h, "dk-hl dk-cmp" + (sel ? " dk-cmp--sel" : ""))}
        style={{ "--dk-c": colorVar(c) } as CSSProperties}
        role="button"
        tabIndex={0}
        aria-expanded={sel}
        aria-label={`${cap(c)} highlight, page ${p.labelFor(h.bookId, h.page)}`}
        onClick={(e) => { if (!(e.target as Element).closest(".dk-open")) flip(); }}
        onKeyDown={onKey}
        {...dragProps(h)}
      >
        <div className="dk-cmp-top">
          <span className="dk-pg">p.{p.labelFor(h.bookId, h.page)}</span>
          <div className={sel ? "dk-hl-q" : "dk-cmp-q"}>{h.text}</div>
          {p.quotedIds.has(h.id) && <span className="dk-mark" title="In a note" role="img" aria-label="In a note" />}
        </div>
        {sel && <div className="dk-open">{actions(h)}</div>}
      </div>
    );
  };

  return (
    <aside className="col lib-col dk-lib" aria-label="Highlight library">
      <div className="dk-head dk-head--hl">
        <strong className="dk-head-t">Highlights</strong>
        <span className="dk-badge">{p.highlights.length}</span>
        <div className="dk-vseg" role="group" aria-label="Layout">
          <button type="button" className="dk-ib" aria-label="Cards" title="Cards" aria-pressed={layout === "cards"} onClick={() => pickLayout("cards")}><LayoutGrid size={14} /></button>
          <button type="button" className="dk-ib" aria-label="Compact list" title="Compact list" aria-pressed={layout === "compact"} onClick={() => pickLayout("compact")}><List size={14} /></button>
        </div>
        {p.pin}
      </div>
      <div className="dk-hhead">
        <div className="dk-ctx">in {p.notebookName ?? "this notebook"}</div>
        <div className="dk-tabs" role="tablist">
          {TABS.map(([t, label]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{label}<span className="dk-n">{counts[t]}</span></button>
          ))}
        </div>
        <div className="dk-hrow">
          <div className="dk-sf">
            <Search size={14} aria-hidden="true" />
            <input
              className="field"
              placeholder="Search highlights"
              aria-label="Search highlights"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setQuery(""); } else if (e.key === "Enter") e.stopPropagation(); }}
            />
          </div>
          <div className="dk-dots" role="group" aria-label="Filter by colour">
            {HL_COLORS.map((c) => (
              <button key={c} type="button" className="dk-dotf" style={{ "--dk-c": colorVar(c) } as CSSProperties} aria-pressed={color === c} aria-label={`${cap(c)} only`} title={`${cap(c)} only`} onClick={() => setColor(color === c ? null : c)} />
            ))}
          </div>
        </div>
      </div>
      <div className="lib-scroll dk-hbody">
        {p.highlights.length === 0 && <p className="empty"><b>No highlights yet</b>Select text in a textbook and choose Highlight. It shows up here, and you can drag it into a note.</p>}
        {p.highlights.length > 0 && shown.length === 0 && (
          <p className="empty"><b>{tab === "unused" && unusedLeft ? "Everything is in a note" : "Nothing here"}</b>{tab === "unused" && unusedLeft ? `All ${p.highlights.length} highlights are used. Switch to All to see them.` : tab === "page" ? "No highlights on this page." : "No highlight matches."}</p>
        )}
        {groups.map((g) => {
          const closed = collapsed.has(g.book.id);
          return (
            <div key={g.book.id} className="dk-hgrp">
              <button type="button" className="dk-hgh" aria-expanded={!closed} onClick={() => setCollapsed(toggle(collapsed, g.book.id))}>
                {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                <span className="dk-hgh-t">{g.book.title}</span>
                <span className="dk-count">{g.items.length}</span>
              </button>
              {!closed && g.items.map((h) => (layout === "cards" ? card(h) : row(h)))}
            </div>
          );
        })}
      </div>
      <div className="lib-foot dk-lfoot">Drag a highlight into the note.</div>
      {menu && (
        <RowMenu
          anchor={menu.anchor}
          label="Highlight actions"
          onClose={() => setMenu(null)}
          items={[
            { label: "Copy quote", onSelect: () => p.onCopyQuote(menu.h) },
            { label: "Change colour", onSelect: () => p.onChangeColor(menu.h) },
            "separator",
            { label: "Delete highlight…", danger: true, onSelect: () => p.onDelete(menu.h.id) },
          ]}
        />
      )}
    </aside>
  );
}
