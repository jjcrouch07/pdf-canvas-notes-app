import { ChevronDown, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { displayName, type RecentNotebook } from "../core/recent";

interface Props {
  name: string | null;
  recent: RecentNotebook[];
  currentFolder: string | null;
  disabled: boolean;
  onPick: (folder: string) => void;
  onNew: () => void;
  onOpenFolder: () => void;
  onManage: () => void;
}

/** The dropdown at the top of the tree: recent notebooks with counts, a find box, New notebook. */
export function NotebookSwitcher({ name, recent, currentFolder, disabled, onPick, onNew, onOpenFolder, onManage }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const shown = useMemo(() => recent.filter((r) => displayName(r).toLowerCase().includes(q.trim().toLowerCase())), [recent, q]);

  return (
    <div ref={root} style={{ width: "100%" }}>
      <button className="switcher-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="listbox" disabled={disabled}>
        <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span className="swatch" />
          <span className="t" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name ?? "No notebook open"}</span>
        </span>
        <ChevronDown size={16} strokeWidth={2} />
      </button>
      {open && (
        <div className="menu" role="listbox" aria-label="Notebooks">
          <input className="field" placeholder="Find a notebook" aria-label="Find a notebook" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <div className="list">
            {shown.length === 0 && <p className="empty" style={{ padding: 8 }}>No notebooks yet.</p>}
            {shown.map((r) => (
              <button key={r.folder} className={"row" + (r.folder === currentFolder ? " on" : "")} role="option" aria-selected={r.folder === currentFolder} onClick={() => { setOpen(false); if (r.folder !== currentFolder) onPick(r.folder); }}>
                <span className="t">{displayName(r)}</span>
                <span className="meta">{r.books} textbook{r.books === 1 ? "" : "s"} · {r.notes} note{r.notes === 1 ? "" : "s"}</span>
              </button>
            ))}
          </div>
          <button className="btn pri" onClick={() => { setOpen(false); onNew(); }}><Plus size={14} strokeWidth={2.5} />New notebook</button>
          <button className="btn" onClick={() => { setOpen(false); onOpenFolder(); }}>Open a notebook folder</button>
          <button className="btn" onClick={() => { setOpen(false); onManage(); }}>Manage notebooks…</button>
        </div>
      )}
    </div>
  );
}
