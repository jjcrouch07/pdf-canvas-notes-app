import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  label: string;
  colors: readonly string[];
  /** The colour at the caret, or null for the default. */
  current: string | null;
  onPick: (colour: string | null) => void;
  icon: ReactNode;
  disabled?: boolean;
}

/** A ribbon button that opens a small swatch menu. The bar under the icon shows the last colour used. */
export function ColorMenu({ label, colors, current, onPick, icon, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState(colors[0]);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const pick = (c: string | null) => { if (c) setLast(c); onPick(c); setOpen(false); };
  return (
    <span className="color-menu" ref={root}>
      <button type="button" className="btn ghost icon swbtn" aria-label={label} aria-haspopup="true" aria-expanded={open} disabled={disabled}
        onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
        {icon}
        <span className="bar" style={{ background: current ?? last }} />
      </button>
      {open && (
        <div className="color-pop" role="menu" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
          {colors.map((c) => (
            <button key={c} type="button" role="menuitem" className="color-swatch" aria-label={c} aria-pressed={current === c} style={{ background: c }} onClick={() => pick(c)} />
          ))}
          <button type="button" role="menuitem" className="btn" style={{ height: 22, padding: "0 8px" }} onClick={() => pick(null)}>None</button>
        </div>
      )}
    </span>
  );
}
