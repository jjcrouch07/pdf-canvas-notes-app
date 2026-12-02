import { useState } from "react";
import { Modal } from "./Modal";

interface Props {
  title: string;
  /** Every notebook the note can go to (not the one it is in). */
  notebooks: { folder: string; label: string }[];
  busy: boolean;
  onConfirm: (folder: string) => void;
  onCancel: () => void;
}

/** Picks the notebook a note moves to. Shows the working state while the move runs. */
export function MoveNoteModal({ title, notebooks, busy, onConfirm, onCancel }: Props) {
  const [folder, setFolder] = useState(notebooks[0]?.folder ?? "");
  return (
    <Modal
      title={`Move “${title}”`}
      confirmLabel="Move"
      busy={busy}
      blocked={notebooks.length === 0}
      body={notebooks.length === 0
        ? "There is no other notebook to move it to."
        : "The note leaves this notebook. Chapter tags and quotes in it point at this notebook's textbooks, so they become plain text."}
      extra={notebooks.length > 0 ? (
        <label>
          <span className="sr" style={{ position: "absolute", left: -9999 }}>Move to notebook</span>
          <select className="field" aria-label="Move to notebook" value={folder} disabled={busy} onChange={(e) => setFolder(e.target.value)}>
            {notebooks.map((n) => <option key={n.folder} value={n.folder}>{n.label}</option>)}
          </select>
        </label>
      ) : undefined}
      onConfirm={() => onConfirm(folder)}
      onCancel={onCancel}
    />
  );
}
