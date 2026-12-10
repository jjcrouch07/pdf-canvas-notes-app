import { useEffect, useRef, useState } from "react";
import { BOX_MAX_H, BOX_W } from "../core/commentBox";

interface Props {
  text: string;
  editing: boolean;
  left: number;
  top: number;
  onEdit: () => void;
  /** `refocus` is true when saved with Enter or Escape, so the caret can return to the note. */
  onSave: (text: string, refocus: boolean) => void;
  onDelete: () => void;
  onHold: () => void;
  onRelease: () => void;
}

/** A comment's floating box. Shows the text; click it to edit. Enter or leaving the box saves, Shift+Enter is a new line. */
export function CommentBox(p: Props) {
  const [draft, setDraft] = useState(p.text);
  const area = useRef<HTMLTextAreaElement>(null);
  const saved = useRef(false);

  useEffect(() => {
    if (!p.editing) return;
    saved.current = false;
    setDraft(p.text);
    const el = area.current;
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    // Start a fresh draft each time editing begins; later prop changes must not reset what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.editing]);

  const save = (refocus: boolean) => {
    if (saved.current) return;
    saved.current = true;
    p.onSave(draft, refocus);
  };

  return (
    <div
      className="cmt-box" role="dialog" aria-label="Comment"
      style={{ left: p.left, top: p.top, width: BOX_W, maxHeight: BOX_MAX_H }}
      onMouseEnter={p.onHold} onMouseLeave={() => { if (!p.editing) p.onRelease(); }}
    >
      {p.editing ? (
        <textarea
          ref={area} className="cmt-edit" value={draft} rows={3} aria-label="Comment text"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => save(false)}
          onKeyDown={(e) => {
            // Stop the key here: Escape also closes side bars and clears the PDF selection higher up, and Enter must not reach the note.
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); save(true); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); save(true); }
          }}
        />
      ) : (
        <button type="button" className="cmt-text" onClick={p.onEdit} title="Click to edit">{p.text}</button>
      )}
      <button type="button" className="cmt-del" onMouseDown={(e) => e.preventDefault()} onClick={p.onDelete}>Delete</button>
    </div>
  );
}
