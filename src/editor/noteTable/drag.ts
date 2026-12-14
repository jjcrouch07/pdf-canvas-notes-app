import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { toPageDelta } from "../../core/noteBox";
import { boundaryRun, dragBoundary, isSpanEdge, layoutRows, snap, snapTargets, validTable, type CellSpec } from "../../core/tableGeometry";
import { TEXT_W_PX } from "../../ui/ribbon/rulerGeometry";

/** A seam for tests: jsdom has no layout, so they supply the page zoom. Unset, the zoom is read from the table's client rect against its offset width. */
export const tableDrag: { zoom: { current: ((table: HTMLElement) => number) | null } } = { zoom: { current: null } };

const HIT_W = 8;

type Scope = "row" | "run";
interface Drag { zone: HTMLElement; row: number; x: number; startX: number; zoom: number; rows: CellSpec[][]; live: CellSpec[][] | null; stop: () => void }

const specsOf = (node: PMNode): CellSpec[][] => node.children.map((r) => r.children.map((c) => ({ w: Number(c.attrs.w), rowspan: Number(c.attrs.rowspan) })));
const rangeLabel = (rows: number[]): string => (rows.length === 1 ? `Row ${rows[0] + 1}` : `Rows ${rows[0] + 1}-${rows[rows.length - 1] + 1}`);

/**
 * Boundary hit zones over a table, with a scope chip on each, and the pointer drag that resizes cells.
 * The zones live in an overlay next to the content DOM, so ProseMirror never sees them. During a drag the widths are previewed straight on the
 * cell elements; the document is written once, on release, through setTableWidths (one undo step).
 */
export function boundaryDrag(dom: HTMLElement, body: HTMLElement, editor: Editor, getPos: () => number | undefined, initial: PMNode) {
  let node = initial;
  let chipRun = false; // the chip's choice; Shift while dragging also selects "run"
  let drag: Drag | null = null;
  let shiftHeld = false; // Shift state during a drag, from pointer events and Shift key events
  const layer = document.createElement("div");
  layer.className = "nt-drag";
  layer.contentEditable = "false";
  dom.append(layer);

  const rowEls = (): HTMLElement[] => Array.from(body.querySelectorAll<HTMLElement>(":scope > .nt-row"));
  const zones = (): HTMLElement[] => Array.from(layer.querySelectorAll<HTMLElement>(".nt-zone"));

  /** Sets every in-flow cell's width and margin, and every spanning cell's left, exactly as the document and its decorations would. */
  const paint = (rows: CellSpec[][]): void => {
    if (!validTable(rows, TEXT_W_PX)) return;
    const placed = layoutRows(rows, TEXT_W_PX);
    rowEls().forEach((rowEl, r) => {
      let end = 0;
      rowEl.querySelectorAll<HTMLElement>(":scope > .nt-cell").forEach((c, i) => {
        const p = placed.find((x) => x.row === r && x.index === i);
        if (!p) return;
        c.style.width = `${p.w}px`;
        if (p.rowspan === 1) {
          c.style.marginLeft = p.x > end ? `${p.x - end}px` : "";
          end = p.x + p.w;
        } else c.style.left = `${p.x}px`;
      });
    });
  };

  const scopeOf = (): Scope => (chipRun || shiftHeld ? "run" : "row");

  const label = (z: HTMLElement): void => {
    const rows = specsOf(node);
    const r = Number(z.dataset.row);
    const x = Number(z.dataset.x);
    const c = z.querySelector<HTMLButtonElement>(".nt-chip")!;
    const run = boundaryRun(rows, r, x);
    const span = isSpanEdge(rows, r, x);
    c.disabled = span || run.length < 2;
    c.setAttribute("aria-pressed", String(!c.disabled && scopeOf() === "run"));
    c.textContent = span ? `${rangeLabel(run)} (merged cell)` : !c.disabled && scopeOf() === "run" ? `${run.length} rows that line up` : "This row";
    c.title = c.disabled ? (span ? "A merged cell's edge moves every row it covers" : "No other row has a boundary here") : "Switch between this row and the rows that line up (or hold Shift while dragging)";
  };

  const place = (): void => {
    const els = rowEls();
    zones().forEach((z) => {
      const el = els[Number(z.dataset.row)];
      z.style.top = `${el?.offsetTop ?? 0}px`;
      z.style.height = `${el?.offsetHeight ?? 0}px`;
    });
  };

  const rebuild = (): void => {
    if (drag) return;
    layer.replaceChildren();
    const rows = specsOf(node);
    if (!validTable(rows, TEXT_W_PX)) return;
    const placed = layoutRows(rows, TEXT_W_PX);
    rows.forEach((_r, r) => {
      const xs = new Set<number>();
      placed.filter((p) => p.row <= r && r < p.row + p.rowspan).forEach((p) => [p.x, p.x + p.w].forEach((e) => { if (e > 0 && e < TEXT_W_PX) xs.add(e); }));
      [...xs].sort((a, b) => a - b).forEach((x) => {
        const z = document.createElement("div");
        z.className = "nt-zone";
        z.dataset.row = String(r);
        z.dataset.x = String(x);
        z.style.left = `${x - HIT_W / 2}px`;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "nt-chip";
        chip.addEventListener("pointerdown", (e) => e.stopPropagation());
        chip.addEventListener("keydown", (e) => e.stopPropagation()); // Enter and Space activate the button; they are not editor keys // the chip is a button, not a drag handle
        chip.addEventListener("click", (e) => {
          e.preventDefault();
          if (chip.disabled || drag) return;
          chipRun = !chipRun;
          zones().forEach(label);
        });
        z.append(chip);
        z.addEventListener("pointerdown", (e) => start(e, z));
        layer.append(z);
        label(z);
      });
    });
    place();
  };

  const zoom = (): number => tableDrag.zoom.current?.(dom) ?? (dom.offsetWidth > 0 ? dom.getBoundingClientRect().width / dom.offsetWidth : 1);

  const start = (e: PointerEvent, zone: HTMLElement): void => {
    if (e.button !== 0 || drag || (e.target as HTMLElement).closest(".nt-chip")) return;
    e.preventDefault();
    const doc = dom.ownerDocument;
    const onMove = (ev: PointerEvent): void => step(ev);
    const onUp = (): void => finish(true);
    const onCancel = (): void => finish(false);
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(false); }
      else if (ev.key === "Shift") { shiftHeld = ev.type === "keydown"; label(zone); }
    };
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    doc.addEventListener("pointercancel", onCancel);
    doc.addEventListener("keydown", onKey, true);
    doc.addEventListener("keyup", onKey, true);
    const stop = (): void => {
      doc.removeEventListener("pointermove", onMove);
      doc.removeEventListener("pointerup", onUp);
      doc.removeEventListener("pointercancel", onCancel);
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("keyup", onKey, true);
    };
    try { zone.setPointerCapture?.(e.pointerId); } catch { /* synthetic or already released */ }
    shiftHeld = e.shiftKey;
    drag = { zone, row: Number(zone.dataset.row), x: Number(zone.dataset.x), startX: e.clientX, zoom: zoom(), rows: specsOf(node), live: null, stop };
    zone.classList.add("nt-dragging");
    dom.classList.add("nt-active");
  };

  const step = (e: PointerEvent): void => {
    if (!drag) return;
    const d = toPageDelta(e.clientX - drag.startX, 0, drag.zoom).dx;
    let target = drag.x + d;
    if (!e.altKey) target = snap(target, snapTargets(drag.rows, drag.row));
    if (e.shiftKey !== shiftHeld) { shiftHeld = e.shiftKey; label(drag.zone); }
    const scope = scopeOf();
    const next = dragBoundary(drag.rows, drag.row, drag.x, target - drag.x, scope, TEXT_W_PX);
    if (!next) return;
    drag.live = next;
    paint(next);
    const before = layoutRows(drag.rows, TEXT_W_PX).find((p) => p.row <= drag!.row && drag!.row < p.row + p.rowspan && p.x + p.w === drag!.x);
    const after = before && layoutRows(next, TEXT_W_PX).find((p) => p.row === before.row && p.index === before.index);
    if (after) drag.zone.style.left = `${after.x + after.w - HIT_W / 2}px`; // the zone follows the boundary
  };

  const finish = (commit: boolean): void => {
    const d = drag;
    if (!d) return;
    shiftHeld = false;
    drag = null; // cleared first: a second release or a throw below cannot write twice
    d.stop();
    d.zone.classList.remove("nt-dragging");
    dom.classList.remove("nt-active");
    const pos = getPos();
    const changed = d.live && JSON.stringify(d.live) !== JSON.stringify(d.rows);
    if (commit && changed && pos != null && editor.commands.setTableWidths(pos, d.live!)) { rebuild(); return; }
    paint(specsOf(node)); // the document as it is now, which a cancelled drag must leave alone
    rebuild();
  };

  rebuild();
  return {
    layer,
    place,
    update(n: PMNode): void {
      node = n;
      if (drag && JSON.stringify(specsOf(n)) !== JSON.stringify(drag.rows)) finish(false); // widths changed under the drag (undo, remote edit): do not overwrite them on release
      else rebuild();
    },
    destroy(): void { drag?.stop(); drag = null; layer.remove(); },
  };
}
