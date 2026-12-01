import { useEffect, useRef, type KeyboardEvent } from "react";

export interface TabMenuProps {
  x: number;
  y: number;
  canSplit: boolean;
  onSplitRight: () => void;
  onSplitBelow: () => void;
  onMoveToOther: () => void;
  /** When given, the menu has a Rename item. */
  onRename?: () => void;
  onClose: () => void;
}

/** The tab menu: a few real buttons, arrow keys move between them, Escape or an outside click closes it. */
export function TabMenu(p: TabMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { onClose } = p;

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [onClose]);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);

  const items = () => Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') ?? []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const list = items();
    if (list.length === 0) return;
    e.preventDefault();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1
      : e.key === "ArrowDown" ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1);
    list[next].focus();
  };

  const run = (fn: () => void) => () => { fn(); onClose(); };
  // Keep it on screen: the menu is about 190 by 110 px.
  const left = Math.max(4, Math.min(p.x, window.innerWidth - 196));
  const top = Math.max(4, Math.min(p.y, window.innerHeight - (p.onRename ? 144 : 116)));

  return (
    <div ref={ref} className="tabmenu" role="menu" aria-label="Tab menu" style={{ left, top }} onKeyDown={onKeyDown}>
      <button type="button" role="menuitem" disabled={!p.canSplit} onClick={run(p.onSplitRight)}>Split right</button>
      <button type="button" role="menuitem" disabled={!p.canSplit} onClick={run(p.onSplitBelow)}>Split below</button>
      <button type="button" role="menuitem" onClick={run(p.onMoveToOther)}>Move to other pane</button>
      {p.onRename && <button type="button" role="menuitem" onClick={run(p.onRename)}>Rename</button>}
    </div>
  );
}
