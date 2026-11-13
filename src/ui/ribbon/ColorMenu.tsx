import { useEffect, useRef, useState, type ReactNode } from "react";

/** Where the swatch menu goes: just under its button, kept inside the window. (It is fixed-position so the ribbon cannot clip it.) */
export function popPosition(anchor: { left: number; bottom: number }, popWidth: number, viewportWidth: number): { top: number; left: number } {
  return { top: anchor.bottom + 4, left: Math.max(8, Math.min(anchor.left, viewportWidth - popWidth - 8)) };
}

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
  const button = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const toggle = () => {
    if (!open && button.current) {
      const r = button.current.getBoundingClientRect();
      setPos(popPosition({ left: r.left, bottom: r.bottom }, colors.length * 28 + 90, window.innerWidth));
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); window.removeEventListener("resize", close); window.removeEventListener("scroll", close, true); };
  }, [open]);

  const pick = (c: string | null) => { if (c) setLast(c); onPick(c); setOpen(false); };
  return (
    <span className="color-menu" ref={root}>
      <button type="button" ref={button} className="btn ghost icon swbtn" aria-label={label} aria-haspopup="true" aria-expanded={open} disabled={disabled}
        onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        {icon}
        <span className="bar" style={{ background: current ?? last }} />
      </button>
      {open && pos && (
        <div className="color-pop" style={pos} role="menu" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
          {colors.map((c) => (
            <button key={c} type="button" role="menuitem" className="color-swatch" aria-label={c} aria-pressed={current === c} style={{ background: c }} onClick={() => pick(c)} />
          ))}
          <button type="button" role="menuitem" className="btn" style={{ height: 22, padding: "0 8px" }} onClick={() => pick(null)}>None</button>
        </div>
      )}
    </span>
  );
}
