import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { Dir, LayoutNode } from "../../workspace/tree";
import { resizeSplit, type Workspace } from "../../workspace/model";

/** Arrow-key step, as a fraction of the split's total size. */
const KEY_STEP = 0.05;

function splitAt(node: LayoutNode | null, path: number[]): Extract<LayoutNode, { t: "split" }> | null {
  let n = node;
  for (const i of path) {
    if (!n || n.t !== "split") return null;
    n = n.kids[i] ?? null;
  }
  return n && n.t === "split" ? n : null;
}

function withSizesAt(node: LayoutNode, path: number[], sizes: number[]): LayoutNode {
  if (node.t === "pane") return node;
  if (path.length === 0) return node.sizes.length === sizes.length ? { ...node, sizes } : node;
  const [head, ...rest] = path;
  if (head < 0 || head >= node.kids.length) return node;
  return { ...node, kids: node.kids.map((k, i) => (i === head ? withSizesAt(k, rest, sizes) : k)) };
}

export interface ResizeBarProps {
  /** The workspace this render saw: gives the split's sizes, and is the snapshot a drag starts from. */
  ws: Workspace;
  /** Path to the split holding this bar, and the index of the child to its left/top. */
  path: number[];
  index: number;
  dir: Dir;
  onChange: (update: (w: Workspace) => Workspace) => void;
}

/** The thin bar between two panes: drag it or use the arrow keys to move the boundary. */
export function ResizeBar({ ws, path, index, dir, onChange }: ResizeBarProps) {
  const drag = useRef<{ start: Workspace; from: number; size: number } | null>(null);
  const node = splitAt(ws.root, path);
  const total = node ? node.sizes.reduce((a, b) => a + b, 0) : 0;
  const now = node && total > 0 ? Math.round((node.sizes[index] / total) * 100) : 0;
  const row = dir === "row";

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const sign = e.key === (row ? "ArrowRight" : "ArrowDown") ? 1 : e.key === (row ? "ArrowLeft" : "ArrowUp") ? -1 : 0;
    if (!sign) return;
    e.preventDefault();
    onChange((w) => resizeSplit(w, path, index, sign * KEY_STEP));
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const size = e.currentTarget.parentElement?.getBoundingClientRect()[row ? "width" : "height"] ?? 0;
    if (size <= 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
    e.currentTarget.classList.add("drag");
    document.body.classList.add(row ? "dragging-col" : "dragging-row");
    drag.current = { start: ws, from: row ? e.clientX : e.clientY, size };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = ((row ? e.clientX : e.clientY) - d.from) / d.size;
    // Sizes come from the pointer-down workspace plus the total movement; everything else stays the latest.
    const target = splitAt(resizeSplit(d.start, path, index, delta).root, path);
    if (!target) return;
    onChange((w) => (w.root ? { ...w, root: withSizesAt(w.root, path, target.sizes) } : w));
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    e.currentTarget.classList.remove("drag");
    document.body.classList.remove("dragging-col", "dragging-row");
  };

  return (
    <div
      className="rz"
      role="separator"
      aria-orientation={row ? "vertical" : "horizontal"}
      aria-valuenow={now}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Resize panes"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
}
