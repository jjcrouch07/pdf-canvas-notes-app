import { useState } from "react";
import { offsetFrom } from "../core/pageNumbers";
import type { TocEntry } from "../core/toc";
import type { Chapter } from "../core/types";

interface Props {
  entries: TocEntry[];
  chapters: Chapter[];
  activeKey: number;
  labelOf: (page: number) => string;
  levels: number[];
  level: number;
  currentPage: number;
  offset: number | null;
  onLevel: (level: number) => void;
  onGoto: (page: number) => void;
  onSetOffset: (offset: number | null) => void;
  onAddChapter: (title: string, page: number) => void;
}

export function TocPanel(p: Props) {
  const [printed, setPrinted] = useState("");
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const placed = p.entries.filter((e) => e.page !== null);
  const printedNum = Number(printed);

  return (
    <div className="toc">
      <section>
        <h4>Page numbers</h4>
        <p className="hint">Now on PDF page {p.currentPage} (shown as p.{p.labelOf(p.currentPage)}).</p>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number.isFinite(printedNum) && printed !== "") p.onSetOffset(offsetFrom(p.currentPage, printedNum));
          }}
        >
          <label>This page is printed page <input value={printed} onChange={(e) => setPrinted(e.target.value)} inputMode="numeric" size={4} /></label>
          <button type="submit" disabled={printed === "" || !Number.isFinite(printedNum)}>Set</button>
        </form>
        {p.offset !== null && <button onClick={() => p.onSetOffset(null)}>Use the PDF's own page labels</button>}
      </section>

      <section>
        <h4>Chapters</h4>
        {p.levels.length > 1 && (
          <label className="row">Chapter level
            <select value={p.level} onChange={(e) => p.onLevel(Number(e.target.value))}>
              {p.levels.map((l) => <option key={l} value={l}>{l === 0 ? "Top level" : `Level ${l + 1}`}</option>)}
            </select>
          </label>
        )}
        {placed.length === 0 && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const page = Number(start);
              if (title.trim() && Number.isFinite(page) && page >= 1) { p.onAddChapter(title.trim(), page); setTitle(""); setStart(""); }
            }}
          >
            <p className="hint">This PDF has no table of contents. Add chapters yourself.</p>
            <input placeholder="Chapter title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input placeholder="Starts on PDF page" value={start} onChange={(e) => setStart(e.target.value)} inputMode="numeric" />
            <button type="submit" disabled={!title.trim() || !start}>Add chapter</button>
          </form>
        )}
        <ul className="chapters">
          {p.chapters.map((c) => (
            <li key={c.key}>
              <button className={c.key === p.activeKey ? "on" : ""} onClick={() => p.onGoto(c.startPage)}>
                {c.title}<span className="pg">p.{p.labelOf(c.startPage)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {placed.length > 0 && (
        <section>
          <h4>Contents</h4>
          <ul className="outline">
            {placed.map((e, i) => (
              <li key={i} style={{ paddingLeft: e.level * 14 }}>
                <button onClick={() => p.onGoto(e.page!)}>{e.title}<span className="pg">p.{p.labelOf(e.page!)}</span></button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
