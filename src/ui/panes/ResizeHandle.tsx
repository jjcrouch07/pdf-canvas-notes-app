import type { KeyboardEvent, PointerEvent } from "react";

interface Props {
  label: string;
  valueNow?: number;
  onPointerDown?: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  onDoubleClick?: () => void;
}

/** The 8 px gap between two cards. With no handlers it is just a gap; with them it is a draggable, focusable separator. */
export function ResizeHandle(p: Props) {
  if (!p.onPointerDown) return <div className="pane-gap" aria-hidden />;
  return (
    <div
      className="pane-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label={p.label}
      aria-valuenow={p.valueNow}
      tabIndex={0}
      onPointerDown={p.onPointerDown}
      onKeyDown={p.onKeyDown}
      onDoubleClick={p.onDoubleClick}
    />
  );
}
