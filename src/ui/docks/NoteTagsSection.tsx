import { Plus } from "lucide-react";
import { useState } from "react";
import { normalizeTag } from "../../core/labels";
import { Modal } from "../Modal";

interface Props {
  tags: { name: string; count: number }[];
  disabled: boolean;
  onCreate: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onDelete: (name: string) => void;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The notebook's tag list in the sidebar: chips, a + field to create, and an Edit mode to rename and delete. */
export function NoteTagsSection({ tags, disabled, onCreate, onRename, onDelete }: Props) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirm, setConfirm] = useState<{ name: string; count: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const closeAdd = () => { setAdding(false); setDraft(""); setError(null); };
  const submitAdd = () => {
    const name = normalizeTag(draft);
    if (!name) return;
    if (tags.some((t) => same(t.name, name))) { setError("That tag already exists."); return; }
    onCreate(name);
    setDraft("");
    setError(null);
  };
  const submitRename = (from: string) => {
    const name = normalizeTag(renameDraft);
    if (!name) return;
    if (tags.some((t) => same(t.name, name) && !same(t.name, from))) { setError("That tag already exists."); return; }
    setRenaming(null);
    setError(null);
    if (name !== from) onRename(from, name);
  };
  const askDelete = (t: { name: string; count: number }) => { if (t.count === 0) onDelete(t.name); else setConfirm(t); };
  const enter = (e: React.KeyboardEvent, ok: () => void, cancel: () => void) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ok(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
  };

  return (
    <section className="dk-notetags" aria-label="Tags">
      <div className="dk-gh">
        <span>Tags</span>
        <span className="dk-gh-acts">
          {!editing && <button type="button" className="dk-ib" disabled={disabled} aria-label="New tag" title="New tag" aria-expanded={adding} onClick={() => (adding ? closeAdd() : setAdding(true))}><Plus size={14} /></button>}
          <button type="button" className="dk-tagedit" disabled={disabled} aria-pressed={editing} onClick={() => { setEditing((v) => !v); closeAdd(); setRenaming(null); setError(null); }}>{editing ? "Done" : "Edit"}</button>
        </span>
      </div>
      {adding && !editing && (
        <div className="dk-tagadd">
          <input className="field" aria-label="New tag name" placeholder="Tag name" autoFocus value={draft} disabled={disabled}
            onChange={(e) => { setDraft(e.target.value); setError(null); }} onKeyDown={(e) => enter(e, submitAdd, closeAdd)} />
          <button type="button" className="btn pri" disabled={disabled} onClick={submitAdd}>Add</button>
        </div>
      )}
      {error && <p className="dk-tagerr" role="alert">{error}</p>}
      {tags.length === 0 && <p className="dk-empty">No tags yet. Add one with +.</p>}
      {!editing && tags.length > 0 && (
        <div className="dk-chips dk-tagchips">{tags.map((t) => <span key={t.name} className="dk-tagchip">{t.name}</span>)}</div>
      )}
      {editing && (
        <ul className="dk-tagrows">
          {tags.map((t) => (
            <li key={t.name} className="dk-tagrow">
              {renaming === t.name ? (
                <input className="field" aria-label={"Rename tag " + t.name} autoFocus value={renameDraft} disabled={disabled}
                  onChange={(e) => { setRenameDraft(e.target.value); setError(null); }} onKeyDown={(e) => enter(e, () => submitRename(t.name), () => { setRenaming(null); setError(null); })} />
              ) : (
                <>
                  <span className="dk-tagname">{t.name}<span className="dk-tagcount">{t.count === 0 ? "" : t.count === 1 ? "1 note" : t.count + " notes"}</span></span>
                  <span className="dk-tagacts">
                    <button type="button" className="dk-tagbtn" disabled={disabled} aria-label={"Rename tag " + t.name} onClick={() => { setRenaming(t.name); setRenameDraft(t.name); setError(null); }}>Rename</button>
                    <button type="button" className="dk-tagbtn dk-tagbtn--danger" disabled={disabled} aria-label={"Delete tag " + t.name} onClick={() => askDelete(t)}>Delete</button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {confirm && (
        <Modal
          title={`Delete tag ${confirm.name}?`}
          body={`${confirm.count === 1 ? "1 note uses" : confirm.count + " notes use"} it. ${confirm.count === 1 ? "It keeps" : "They keep"} its text but lose the tag.`}
          confirmLabel="Delete" danger
          onConfirm={() => { const n = confirm.name; setConfirm(null); onDelete(n); }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </section>
  );
}
