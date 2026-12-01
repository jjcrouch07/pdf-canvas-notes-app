import { useRef, useState } from "react";

interface Props {
  /** The file page being read. */
  current: number;
  total: number;
  /** The number printed on a file page: what the box shows. */
  labelOf: (page: number) => string;
  /** The file page a typed printed number means, or null when there is none. */
  resolve: (text: string) => number | null;
  onGoto: (page: number) => void;
}

/** The page box: type the page number printed on the page and press Enter (or leave the box) to go there; Escape puts the box back. */
export function PageBox({ current, total, labelOf, resolve, onGoto }: Props) {
  // null means "follow the page being read".
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const commit = () => {
    if (cancelled.current) { cancelled.current = false; setDraft(null); return; }
    const n = resolve(draft ?? "");
    setDraft(null);
    if (n !== null && n !== current) onGoto(n);
  };
  return (
    <span className="pageno">
      <input className="field" aria-label="Page" title="The page number printed on the page" inputMode="text" value={draft ?? labelOf(current)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => { cancelled.current = false; e.currentTarget.select(); }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") { cancelled.current = true; e.currentTarget.blur(); }
        }} />
      <span className="of">/ {labelOf(total)}</span>
    </span>
  );
}
