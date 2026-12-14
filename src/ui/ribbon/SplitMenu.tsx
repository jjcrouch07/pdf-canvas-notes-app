import { useEffect, useRef, useState } from "react";
import { popPosition } from "./ColorMenu";

const COUNTS = [2, 3, 4, 5, 6, 7, 8];

interface Props {
  disabled?: boolean;
  /** Called once with N when a "Split into N" item is pressed. */
  onPick: (n: number) => void;
}

/** A ribbon button that opens a menu of "Split into N" items. Nothing happens until an item is pressed; the menu never takes focus from the editor. */
export function SplitMenu({ disabled, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    if (!open && button.current) {
      const r = button.current.getBoundingClientRect();
      setPos(popPosition({ left: r.left, bottom: r.bottom }, 120, window.innerWidth));
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    // Capture phase and stopped here, so while the menu is open this Escape reaches neither the editor (it would collapse a cell range) nor the app (it would clear the clip selection).
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); button.current?.focus(); } };
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey, true); window.removeEventListener("resize", close); window.removeEventListener("scroll", close, true); };
  }, [open]);

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);

  return (
    <span className="color-menu" ref={root}>
      <button type="button" ref={button} className="btn ghost" aria-label="Split into equal cells" title="Split the cell into equal cells" aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        onMouseDown={(e) => e.preventDefault()} onClick={toggle}>Split into N</button>
      {open && pos && (
        <div className="color-pop split-pop" style={pos} role="menu" aria-label="Split into equal cells" onMouseDown={(e) => e.preventDefault()}>
          {COUNTS.map((n) => (
            <button key={n} type="button" role="menuitem" className="btn ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onPick(n); }}>Split into {n}</button>
          ))}
        </div>
      )}
    </span>
  );
}
