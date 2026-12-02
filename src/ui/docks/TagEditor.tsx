import { X } from "lucide-react";
import { useId, useState } from "react";
import { addTag, normalizeTag, removeTag } from "../../core/labels";

interface Props {
  tags: string[];
  /** Tags already used elsewhere; typing one reuses its spelling and the field offers them. */
  suggestions: string[];
  label: string;
  onChange: (tags: string[]) => void;
}

/** Tag chips with a text field. Enter adds (never submits an enclosing form); × removes. */
export function TagEditor({ tags, suggestions, label, onChange }: Props) {
  const [text, setText] = useState("");
  const listId = useId();
  const add = () => {
    const t = normalizeTag(text);
    if (!t) return;
    const spelled = suggestions.find((s) => s.toLowerCase() === t.toLowerCase()) ?? t;
    setText("");
    const next = addTag(tags, spelled);
    if (next.length !== tags.length) onChange(next);
  };
  return (
    <div className="dk-tags">
      <div className="dk-chips">
        {tags.map((t) => (
          <span key={t} className="dk-tagchip">
            {t}
            <button type="button" aria-label={"Remove tag " + t} onClick={() => onChange(removeTag(tags, t))}><X size={11} strokeWidth={2.6} /></button>
          </span>
        ))}
      </div>
      <input
        className="field" aria-label={label} placeholder="Add a tag, then Enter" list={listId} value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); add(); }
        }}
      />
      <datalist id={listId}>{suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase())).map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  );
}
