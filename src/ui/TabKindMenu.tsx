import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { exactStop, TAB_KINDS, type TabKind } from "../core/tabKinds";
import { scopeLabel, type StopScope } from "../editor/tabRuns";

export interface TabKindMenuProps {
  stop: number;
  kind: TabKind;
  left: number;
  top: number;
  /** Which lines an edit hits; the header names it. */
  scope: StopScope | null;
  /** A text selection hides "Remove from this line only". */
  hasSelection?: boolean;
  /** The caret's line, 0-based, for "line N". */
  caretLine?: number | null;
  canMatchAbove?: boolean;
  /** Largest position the field accepts. */
  max?: number;
  onKind(k: TabKind): void;
  onRemoveScope(): void;
  onRemoveLine?(): void;
  onPosition?(px: number): void;
  onMatchAbove?(): void;
  /** A remove item is hovered or focused (on) or left (off). */
  onPreview?(on: boolean, which: "scope" | "line"): void;
  onClose(): void;
}

export const KIND_NAMES: Record<TabKind, string> = { left: "Left", center: "Center", right: "Right", decimal: "Decimal" };
const inches = (px: number): string => (px / 96).toFixed(2).replace(/\.?0+$/, "");
const plural = (n: number): string => `${n} ${n === 1 ? "line" : "lines"}`;

function removeText(s: StopScope): string {
  const n = s.b - s.a + 1;
  if (s.mode === "column") return `Remove stop from column (${plural(n)})`;
  return `Remove stop from selection (${n === 1 ? `line ${s.a + 1}` : `lines ${s.a + 1}–${s.b + 1}`})`;
}

/** The kind menu of a tab stop: kind, exact position, match-above and the remove choices, each saying how many lines it touches. */
export function TabKindMenu(p: TabKindMenuProps) {
  const el = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(String(p.stop));
  const [problem, setProblem] = useState("");
  const max = p.max ?? 624;
  const onClose = useRef(p.onClose);
  onClose.current = p.onClose;
  const close = () => onClose.current();

  // Focus lands on the current kind; a press outside closes.
  useEffect(() => {
    const items = Array.from(el.current?.querySelectorAll<HTMLElement>("button") ?? []);
    (items.find((b) => b.getAttribute("aria-checked") === "true") ?? items[0])?.focus();
    const outside = (ev: PointerEvent) => { if (!el.current?.contains(ev.target as Node)) onClose.current(); };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, []);

  const keys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    e.preventDefault();
    const items = Array.from(el.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  const submit = () => {
    const px = /^\d+$/.test(draft.trim()) ? exactStop(Number(draft.trim()), max) : null;
    if (px === null) { setProblem(`Enter a whole number from 1 to ${max}`); return; }
    setProblem("");
    p.onPosition?.(px);
  };
  const preview = (which: "scope" | "line") => ({
    onPointerOver: () => p.onPreview?.(true, which), onPointerOut: () => p.onPreview?.(false, which),
    onFocus: () => p.onPreview?.(true, which), onBlur: () => p.onPreview?.(false, which),
  });

  return createPortal(
    <div className="mk-menu" role="menu" aria-label={`Tab stop at ${inches(p.stop)} inches`} ref={el} style={{ left: p.left, top: p.top }} onKeyDown={keys}>
      {p.scope && <div className="mk-scope">{scopeLabel(p.scope)}</div>}
      {TAB_KINDS.map((k) => (
        <button key={k} type="button" role="menuitemradio" aria-checked={p.kind === k} onClick={() => { p.onKind(k); close(); }}>{KIND_NAMES[k]}</button>
      ))}
      {p.onPosition && (
        <div className="mk-pos">
          <label>Position (px)
            <input type="text" inputMode="numeric" value={draft} aria-invalid={!!problem}
              onChange={(e) => { setDraft(e.target.value); setProblem(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); submit(); } }} />
          </label>
          {problem && <div role="alert" className="mk-err">{problem}</div>}
        </div>
      )}
      {p.onMatchAbove && (
        <button type="button" role="menuitem" disabled={!p.canMatchAbove} onClick={() => { p.onMatchAbove?.(); close(); }}>Match stops of line above</button>
      )}
      <button type="button" role="menuitem" className="rm" onClick={() => { p.onRemoveScope(); close(); }} {...preview("scope")}>
        {p.scope ? removeText(p.scope) : "Remove stop"}
      </button>
      {p.onRemoveLine && !p.hasSelection && p.caretLine != null && (
        <button type="button" role="menuitem" className="rm" onClick={() => { p.onRemoveLine?.(); close(); }} {...preview("line")}>
          {`Remove from this line only (line ${p.caretLine + 1})`}
        </button>
      )}
    </div>,
    document.body,
  );
}
