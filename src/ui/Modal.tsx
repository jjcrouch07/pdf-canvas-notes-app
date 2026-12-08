import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  title: string;
  body?: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  /** When set, shows a text field; its trimmed value is passed to onConfirm. */
  input?: { label: string; initial?: string; placeholder?: string };
  /** Extra fields shown under the text field. */
  extra?: ReactNode;
  /** Blocks the confirm button (for example, a required extra field is empty). */
  blocked?: boolean;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

/** In-app dialog; the app never uses window.alert, confirm or prompt. */
export function Modal({ title, body, confirmLabel, danger, busy, input, extra, blocked, onConfirm, onCancel }: Props) {
  const first = useRef<HTMLButtonElement | HTMLInputElement>(null);
  const [value, setValue] = useState(input?.initial ?? "");
  // The parent passes a new onCancel every render, so read the latest through refs: the effect then runs once and
  // does not pull focus back to the first field on every keystroke in another field.
  const latest = useRef({ busy, onCancel });
  latest.current = { busy, onCancel };
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !latest.current.busy) latest.current.onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const ok = (!input || value.trim() !== "") && !blocked;
  const submit = () => { if (ok && !busy) onConfirm(value.trim()); };
  // Drawn into document.body: inside the sidebar, its transformed, clipped panel would shrink and cut the dialog.
  return createPortal(
    <div className="backdrop" role="presentation">
      <form className="modal" role="dialog" aria-modal="true" aria-label={title} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h3>{title}</h3>
        {body && <p>{body}</p>}
        {input && (
          <label>
            <span className="sr" style={{ position: "absolute", left: -9999 }}>{input.label}</span>
            <input ref={first as React.RefObject<HTMLInputElement>} className="field" aria-label={input.label} placeholder={input.placeholder} value={value} onChange={(e) => setValue(e.target.value)} disabled={busy} />
          </label>
        )}
        {extra}
        <div className="acts">
          <button type="button" className="btn" ref={input ? undefined : (first as React.RefObject<HTMLButtonElement>)} onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className={"btn " + (danger ? "danger" : "pri")} disabled={busy || !ok}>{busy ? <><span className="spinner" aria-hidden />Working…</> : confirmLabel}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
