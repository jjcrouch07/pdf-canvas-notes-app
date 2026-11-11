import type { Highlight } from "../core/types";
import { HIGHLIGHT_DRAG_TYPE } from "./NotesPane";

interface Props {
  highlights: Highlight[];
  labelOf: (page: number) => string;
  quotedIds: Set<string>;
  flashId: string | null;
  onJump: (id: string) => void;
  onDelete: (id: string) => void;
}

export function LibraryPane({ highlights, labelOf, quotedIds, flashId, onJump, onDelete }: Props) {
  if (highlights.length === 0) {
    return <p className="empty">No highlights yet. Select text in the PDF and choose Highlight.</p>;
  }
  const sorted = [...highlights].sort((a, b) => a.page - b.page || a.created - b.created);
  return (
    <ul className="library">
      {sorted.map((h) => (
        <li
          key={h.id}
          className={"lib-row" + (flashId === h.id ? " flash" : "")}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(HIGHLIGHT_DRAG_TYPE, h.id);
            e.dataTransfer.effectAllowed = "copy";
          }}
        >
          <button className="lib-main" onClick={() => onJump(h.id)} title="Jump to this highlight in the PDF">
            <span className="pill">p.{labelOf(h.page)}</span>
            <span className="lib-text">{h.text}</span>
            {quotedIds.has(h.id) && <span className="in-notes">in notes</span>}
          </button>
          <button className="lib-del" onClick={() => onDelete(h.id)} aria-label="Delete highlight">×</button>
        </li>
      ))}
    </ul>
  );
}
