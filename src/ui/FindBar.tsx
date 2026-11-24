import type { PDFDocumentProxy } from "pdfjs-dist";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { pickStart, searchPdf, type SearchHit } from "../core/pdfSearch";

interface Props {
  pdf: PDFDocumentProxy;
  /** The page the reader is on; a new search starts from the first match at or after it. */
  page: number;
  onClose: () => void;
  onGoto: (page: number) => void;
  /** The query and current hit, whenever either changes. */
  onChange: (s: { query: string; active: SearchHit | null }) => void;
  /** Text to start with (a rebuilt tab restores its search); the field is not focused when given. */
  initialSearch?: string;
  /** The typed text, whenever it changes. */
  onSearchChange?: (query: string) => void;
}

const FLUSH_MS = 100;

/** Find in the textbook: type, see "n of m", step with Enter / Shift+Enter or the arrows, Esc closes. */
export function FindBar({ pdf, page, onClose, onGoto, onChange, initialSearch, onSearchChange }: Props) {
  const [query, setQuery] = useState(initialSearch ?? "");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [pos, setPos] = useState(-1);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cb = useRef({ onGoto, onChange, onSearchChange });
  cb.current = { onGoto, onChange, onSearchChange };
  const seeded = useRef(!!initialSearch);
  const fromPage = useRef(page);
  fromPage.current = page;

  useEffect(() => { if (!seeded.current) input.current?.focus(); }, []);

  // Each new query aborts the previous run, so hits from an old query never show.
  useEffect(() => {
    setHits([]); setPos(-1); setDone(false);
    if (!query.trim()) { setRunning(false); return; }
    const ac = new AbortController();
    const found: SearchHit[] = [];
    const from = fromPage.current;
    let chosen = false;
    const choose = (finished: boolean) => {
      if (chosen || ac.signal.aborted) return;
      const at = pickStart(found, from, finished);
      if (at === -1) return;
      chosen = true; setPos(at); cb.current.onGoto(found[at].page);
    };
    let flushTimer: number | undefined;
    const flush = () => { flushTimer = undefined; if (!ac.signal.aborted) setHits(found.slice()); };
    const start = window.setTimeout(() => {
      setRunning(true);
      void searchPdf(pdf, query, {
        signal: ac.signal,
        onHit: (h) => {
          found.push(h);
          choose(false);
          if (flushTimer === undefined) flushTimer = window.setTimeout(flush, FLUSH_MS);
        },
      }).catch(() => {}).finally(() => { if (ac.signal.aborted) return; choose(true); flush(); setRunning(false); setDone(true); });
    }, 250);
    return () => { window.clearTimeout(start); window.clearTimeout(flushTimer); ac.abort(); };
  }, [query, pdf]);

  const active = pos >= 0 ? hits[pos] ?? null : null;
  useEffect(() => { cb.current.onChange({ query: query.trim(), active }); }, [query, active]);

  const step = useCallback((d: 1 | -1) => {
    if (hits.length === 0) return;
    const next = (pos + d + hits.length) % hits.length;
    setPos(next);
    cb.current.onGoto(hits[next].page);
  }, [hits, pos]);

  const status = hits.length > 0 ? `${pos + 1} of ${hits.length}${running ? "+" : ""}` : running ? "" : done ? "No matches" : "";

  return (
    <div className="findbar" role="search">
      <input ref={input} className="field" aria-label="Find in textbook" placeholder="Find in textbook" value={query} onChange={(e) => { setQuery(e.target.value); cb.current.onSearchChange?.(e.target.value); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === "Escape") { e.preventDefault(); onClose(); } }} />
      {running && <span className="spinner" aria-label="Searching" />}
      <span className="find-count mono" role="status">{status}</span>
      <button className="btn ghost icon" aria-label="Previous match" onClick={() => step(-1)} disabled={hits.length === 0}><ChevronUp size={16} strokeWidth={2.2} /></button>
      <button className="btn ghost icon" aria-label="Next match" onClick={() => step(1)} disabled={hits.length === 0}><ChevronDown size={16} strokeWidth={2.2} /></button>
      <button className="btn ghost icon" aria-label="Close find" onClick={onClose}><X size={16} strokeWidth={2.2} /></button>
    </div>
  );
}
