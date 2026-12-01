import { GripHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { colorOf } from "../core/highlight";
import { dragRect } from "../core/textBox";
import type { Highlight, HlRect } from "../core/types";

interface Props {
  box: Highlight;
  /** Text size in CSS px, scaled with the page by the caller. */
  fontPx: number;
  editing: boolean;
  /** The page element the box sits on, to turn a pointer drag into page fractions. */
  pageEl: () => HTMLElement | null;
  onStartEdit: (id: string) => void;
  /** Typing finished with different, non-blank text. */
  onChange: (id: string, text: string) => void;
  /** Typing finished with blank text: the box is not kept. */
  onDiscard: (id: string) => void;
  onRect: (id: string, rect: HlRect) => void;
  onDelete: (id: string) => void;
  /** Typing finished with the text unchanged. */
  onStopEdit?: (id: string) => void;
}

/** A text box on a PDF page: it shows its text; click to type, drag the bar to move it, pull the corner to resize it. */
export function PdfTextBox({ box, fontPx, editing, pageEl, onStartEdit, onChange, onDiscard, onRect, onDelete, onStopEdit }: Props) {
  const [live, setLive] = useState<HlRect | null>(null);
  const settled = useRef(false);
  useEffect(() => { settled.current = false; }, [editing]);
  const r = live ?? box.rects[0];

  const settle = (text: string) => {
    if (settled.current) return;
    settled.current = true;
    if (text.trim() === "") onDiscard(box.id);
    else if (text !== box.text) onChange(box.id, text);
    else onStopEdit?.(box.id);
  };

  const startDrag = (mode: "move" | "resize") => (e: PointerEvent<HTMLElement>) => {
    const page = pageEl();
    if (!page || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const b = page.getBoundingClientRect();
    const start = box.rects[0];
    const x0 = e.clientX;
    const y0 = e.clientY;
    let last = start;
    const move = (ev: globalThis.PointerEvent) => {
      last = dragRect(start, (ev.clientX - x0) / b.width, (ev.clientY - y0) / b.height, mode);
      setLive(last);
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      setLive(null);
      if (last !== start) onRect(box.id, last);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  };

  return (
    <div
      className={"tbox" + (editing ? " tbox--editing" : "")}
      data-hid={box.id}
      data-color={colorOf(box)}
      style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, fontSize: fontPx }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="tbox-bar" onPointerDown={startDrag("move")}>
        <GripHorizontal size={12} aria-hidden />
        <button type="button" className="tbox-x" aria-label="Delete text box" title="Delete text box" onPointerDown={(e) => e.stopPropagation()} onClick={() => onDelete(box.id)}>
          <X size={12} strokeWidth={2.4} aria-hidden />
        </button>
      </div>
      {editing ? (
        <textarea
          className="tbox-edit"
          aria-label="Text box text"
          defaultValue={box.text}
          autoFocus
          onBlur={(e) => settle(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); settle(e.currentTarget.value); } }}
        />
      ) : (
        <div className="tbox-text" onClick={() => onStartEdit(box.id)}>{box.text}</div>
      )}
      <span className="tbox-resize" aria-hidden onPointerDown={startDrag("resize")} />
    </div>
  );
}
