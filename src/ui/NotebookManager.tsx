import { useEffect, useRef, useState } from "react";
import { displayName, type RecentNotebook } from "../core/recent";

interface Props {
  recent: RecentNotebook[];
  currentFolder: string | null;
  busy: boolean;
  onOpen: (folder: string) => void;
  onRename: (folder: string, name: string) => void;
  onRemove: (folder: string) => void;
  onNew: () => void;
  onOpenFolder: () => void;
  onClose: () => void;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Every remembered notebook: open it, rename how it is shown here, or forget it. Files on disk are never touched. */
export function NotebookManager({ recent, currentFolder, busy, onOpen, onRename, onRemove, onNew, onOpenFolder, onClose }: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<Element | null>(typeof document === "undefined" ? null : document.activeElement);

  useEffect(() => { closeBtn.current?.focus(); const o = opener.current; return () => { if (o instanceof HTMLElement) o.focus(); }; }, []);
  useEffect(() => { if (renaming) field.current?.select(); }, [renaming]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape peels back one layer: rename field, then remove confirm, then the dialog.
      if (renaming) setRenaming(null); else if (confirming) setConfirming(null); else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [renaming, confirming, onClose]);

  const commit = (folder: string) => { onRename(folder, draft); setRenaming(null); };

  return (
    <div className="backdrop" role="presentation">
      <div className="modal nbm" role="dialog" aria-modal="true" aria-label="Manage notebooks">
        <h3>Manage notebooks</h3>
        <ul className="nbm-list">
          {recent.length === 0 && <li className="empty">No notebooks yet.</li>}
          {recent.map((r) => {
            const name = displayName(r);
            const current = r.folder === currentFolder;
            return (
              <li key={r.folder} className="nbm-row">
                <div className="nbm-info">
                  {renaming === r.folder ? (
                    <div className="nbm-edit">
                      <input
                        ref={field}
                        className="field"
                        aria-label="Notebook name"
                        value={draft}
                        autoFocus
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(r.folder); } else if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }}
                      />
                      <button type="button" className="btn pri" onClick={() => commit(r.folder)}>Save</button>
                      <button type="button" className="btn" onClick={() => setRenaming(null)}>Cancel</button>
                    </div>
                  ) : (
                    <div className="t">{name}{current && <span className="nbm-tag">Open now</span>}</div>
                  )}
                  <div className="meta nbm-folder" title={r.folder}>{r.folder}</div>
                  <div className="meta">{plural(r.books, "textbook")} · {plural(r.notes, "note")} · Last opened {new Date(r.openedAt).toLocaleDateString()}</div>
                </div>
                <div className="nbm-acts">
                  {confirming === r.folder ? (
                    <>
                      <button type="button" className="btn danger" aria-label={`Confirm remove ${name}`} onClick={() => { setConfirming(null); onRemove(r.folder); }}>Remove from list</button>
                      <button type="button" className="btn" onClick={() => setConfirming(null)}>Keep</button>
                    </>
                  ) : (
                    <>
                      {!current && <button type="button" className="btn" aria-label={`Open ${name}`} disabled={busy} onClick={() => onOpen(r.folder)}>Open</button>}
                      <button type="button" className="btn" aria-label={`Rename ${name}`} onClick={() => { setConfirming(null); setDraft(name); setRenaming(r.folder); }}>Rename</button>
                      {!current && <button type="button" className="btn" aria-label={`Remove ${name}`} onClick={() => { setRenaming(null); setConfirming(r.folder); }}>Remove</button>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="meta nbm-note">Remove only forgets it here; the folder and its files stay.</p>
        <div className="acts">
          <button type="button" className="btn" disabled={busy} onClick={onOpenFolder}>Open a notebook folder</button>
          <button type="button" className="btn pri" disabled={busy} onClick={onNew}>New notebook</button>
          <button type="button" className="btn" ref={closeBtn} onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
