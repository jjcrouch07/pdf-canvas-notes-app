import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { placeMenu, type Rect } from "./placeMenu";

export type MenuEntry = "separator" | { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean };

/** A row's actions menu in a fixed layer, so a dock's overflow never clips it. */
export function RowMenu({ anchor, items, label, onClose }: { anchor: Rect; items: MenuEntry[]; label: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: anchor.left, top: anchor.bottom + 4 });

  const buttons = () => Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') ?? []);

  useLayoutEffect(() => {
    // offset sizes ignore the mid-animation scale transform that getBoundingClientRect would include
    const el = ref.current!;
    setPos(placeMenu(anchor, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
    buttons()[0]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onDown = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [onClose]);

  const onKeyDown = (e: KeyboardEvent) => {
    const list = buttons();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (document.activeElement as HTMLButtonElement | null)?.click(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
  };

  // Portaled to the body: a dock panel has will-change: transform (a containing block for fixed children) and overflow: hidden.
  return createPortal(
    <div ref={ref} className="dk-menu" role="menu" aria-label={label} style={{ left: pos.left, top: pos.top }} onKeyDown={onKeyDown}>
      {items.map((it, i) =>
        it === "separator" ? (
          <hr key={i} className="dk-menu-sep" role="separator" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={"dk-menu-item" + (it.danger ? " dk-menu-item--danger" : "")}
            disabled={it.disabled}
            onClick={() => { it.onSelect(); onClose(); }}
          >
            {it.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
