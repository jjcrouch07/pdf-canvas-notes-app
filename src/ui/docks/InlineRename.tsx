import { useEffect, useRef } from "react";
import { commitName } from "./nameRules";

/** An in-place name editor. Enter or blur commits, Escape cancels, and it settles at most once. */
export function InlineRename({ value, label, onCommit, onCancel }: { value: string; label: string; onCommit: (next: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const settle = (cancel: boolean) => {
    if (done.current) return;
    done.current = true;
    const next = cancel ? null : commitName(value, ref.current?.value ?? value);
    if (next === null) onCancel();
    else onCommit(next);
  };

  return (
    <input
      ref={ref}
      className="dk-rename"
      aria-label={label}
      defaultValue={value}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return; // Enter confirms an IME candidate, not the name
        if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); settle(false); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); settle(true); }
      }}
      onBlur={() => settle(false)}
    />
  );
}
