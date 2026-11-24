import { useRef, useState } from "react";
import { parsePageInput } from "../core/pageInput";

interface Props {
  /** The file page being read. */
  current: number;
  total: number;
  onGoto: (page: number) => void;
}

/** The page box: type a file page and press Enter (or leave the box) to go there; Escape puts the box back. */
export function PageBox({ current, total, onGoto }: Props) {
  // null means "follow the page being read".
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const commit = () => {
    if (cancelled.current) { cancelled.current = false; setDraft(null); return; }
    const n = parsePageInput(draft ?? "", total);
    setDraft(null);
    if (n !== null && n !== current) onGoto(n);
  };
  return (
    <span className="pageno">
      <input className="field" aria-label="File page" inputMode="numeric" value={draft ?? String(current)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => { cancelled.current = false; e.currentTarget.select(); }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") { cancelled.current = true; e.currentTarget.blur(); }
        }} />
      <span className="of">/ {total}</span>
    </span>
  );
}
