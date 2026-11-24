import { useEffect, useRef, useState } from "react";

interface Props {
  noteTitle: string;
  hasChildren: boolean;
  currentParentId: string | null;
  /** Top-level notes other than the note itself. */
  targets: { id: string; title: string }[];
  onMove: (parentId: string | null) => void;
  onCancel: () => void;
}

/** Picks where a note goes: the top level or under another top-level note. */
export function MoveNoteDialog({ noteTitle, hasChildren, currentParentId, targets, onMove, onCancel }: Props) {
  const [choice, setChoice] = useState<string | null>(currentParentId);
  const cancel = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  useEffect(() => {
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") cancelRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const options: { id: string | null; title: string }[] = [{ id: null, title: "Top level" }, ...(hasChildren ? [] : targets)];
  const unchanged = choice === currentParentId;
  return (
    <div className="backdrop" role="presentation">
      <form className="modal dk-move" role="dialog" aria-modal="true" aria-label={`Move ${noteTitle}`} onSubmit={(e) => { e.preventDefault(); if (!unchanged) onMove(choice); }}>
        <h3 className="dk-move-t">Move "{noteTitle}"</h3>
        {hasChildren && <p>A note with sub-notes can't go inside another note.</p>}
        <div className="dk-move-list" role="radiogroup" aria-label="Move to">
          {options.map((o) => (
            <label key={o.id ?? "top"} className="dk-move-opt">
              <input type="radio" name="dk-move" checked={choice === o.id} onChange={() => setChoice(o.id)} />
              <span>{o.title}</span>
            </label>
          ))}
        </div>
        <div className="acts">
          <button type="button" className="btn" ref={cancel} onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn pri" disabled={unchanged}>Move</button>
        </div>
      </form>
    </div>
  );
}
