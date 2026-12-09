import { Node, mergeAttributes, type CommandProps } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { kindAt, parseTabKinds, labelLead, tabWidth, type TabKinds } from "../core/tabKinds";
import { measureAfterTab, offsetFromRoot, rangeWidth } from "./tabMeasure";

/** Where tabs land when a paragraph has no stops (or the text is past its last one): every half inch at 96 dpi. */
export const DEFAULT_TAB_PX = 48;

/**
 * The position a tab at `x` jumps to: the first stop to the right of `x`, or, with none left, the next multiple of
 * `every`. All positions are unzoomed px measured from the text's left edge.
 */
export function nextTabStop(x: number, stops: readonly number[], every: number = DEFAULT_TAB_PX): number {
  const stop = stops.find((s) => s > x);
  return stop ?? (Math.floor(x / every) + 1) * every;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabNode: {
      insertTab: () => ReturnType;
    };
  }
}

/**
 * Sets the width of every tab and every `.tab-lead` spacer in the editor, left to right. Each tab also records where it landed
 * (`data-stop`, `data-kind`) so the overflow guard can see when a segment no longer fits its stop. Synchronous, so a caller
 * can lay out and measure in one go.
 */
export function layoutTabs(view: EditorView): void {
    // Left to right, one at a time: a tab's position depends on the tabs before it.
    // CSS zoom scales client rects but not offsetLeft, so measured text is divided by the live scale.
    const scale = view.dom.offsetWidth ? view.dom.getBoundingClientRect().width / view.dom.offsetWidth : 1;
    // A `.tab-lead` spacer starts each segment of a line with a right stop; it stays 0 unless the tab that ends
    // its segment lands on a right stop, when it moves the label so the label ends on the stop.
    // Every spacer is reset first: a center/right/decimal tab measures the text up to the next tab, which includes
    // any spacer in it, so a stale width would skew it.
    for (const sp of Array.from(view.dom.querySelectorAll<HTMLElement>(".tab-lead"))) sp.style.width = "0px";
    let pendingLead: HTMLElement | null = null;
    for (const el of Array.from(view.dom.querySelectorAll<HTMLElement>(".tab-lead, .tab-char"))) {
      if (el.classList.contains("tab-lead")) { pendingLead = el; continue; }
      const lead = pendingLead;
      pendingLead = null;
      if (el.hasAttribute("data-boundary")) {
        // SPIKE: a zero-width tab that only ends the segment before it (see ghostCaret.ts).
        el.style.width = "0px";
        el.dataset.stop = String(offsetFromRoot(el.getBoundingClientRect(), view.dom.getBoundingClientRect(), scale));
        el.dataset.kind = "left";
        continue;
      }
      let stops: number[] = [];
      let kinds: TabKinds = {};
      try {
        const pos = view.posAtDOM(el, 0);
        const parent = view.state.doc.resolve(pos).parent;
        stops = (parent.attrs.tabStops as number[] | undefined) ?? [];
        kinds = parseTabKinds(parent.attrs.tabKinds);
      } catch { /* not in the document right now */ }
      el.style.width = "0px";
      const x = offsetFromRoot(el.getBoundingClientRect(), view.dom.getBoundingClientRect(), scale);
      const stop = nextTabStop(x, stops);
      const kind = stops.includes(stop) ? kindAt(kinds, stop) : "left";
  el.dataset.stop = String(stop);
  el.dataset.kind = kind;
      // Only when the label sits on one visual line with its tab; a label that wraps is left alone.
      const tr = el.getBoundingClientRect();
      const lr = lead?.getBoundingClientRect();
      const sameLine = !!lr && tr.top < lr.bottom && tr.bottom > lr.top;
      if (kind === "right" && lead && sameLine) lead.style.width = `${labelLead(x, stop)}px`;
      const plain = kind === "left" || kind === "right";
      const width = tabWidth(kind, x, stop, plain ? { width: 0, beforeDecimal: null } : measureAfterTab(el, (r) => rangeWidth(r, scale)));
      el.style.width = `${width}px`;
    }
}

/**
 * An inline tab. It is an empty box whose width is set after layout (see the plugin below) so the text after it starts
 * on the next tab stop. Widths are CSS px, which are the same at every notes zoom, so zoom needs no special care.
 */
export const Tab = Node.create({
  name: "tab",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  priority: 50, // after the list and table Tab handlers, so those keep working
  parseHTML: () => [{ tag: "span[data-tab]" }],
  addAttributes() {
    return { boundary: { default: false, parseHTML: (el) => el.hasAttribute("data-boundary"), renderHTML: (a) => (a.boundary ? { "data-boundary": "" } : {}) } };
  },
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes({ class: "tab-char", "data-tab": "" }, HTMLAttributes)],
  renderText: () => "\t",
  addCommands() {
    return {
      // Spaces typed just before the caret were only padding toward a stop: the tab replaces them (one undo step).
      insertTab: () => ({ state, tr, dispatch }: CommandProps) => {
        const { $from, empty } = state.selection;
        const spaces = empty ? ($from.parent.textBetween(0, $from.parentOffset, "", "\n").match(/[ \u00a0]+$/)?.[0].length ?? 0) : 0;
        if (spaces > 0) tr.delete($from.pos - spaces, $from.pos);
        if (dispatch) dispatch(tr.replaceSelectionWith(this.type.create(), false).scrollIntoView());
        return true;
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const e = this.editor;
        if (e.isActive("listItem") || e.isActive("tableCell") || e.isActive("tableHeader")) return false;
        return e.commands.insertTab();
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        view: (view) => {
          let frame = 0;
          const layout = () => { frame = 0; layoutTabs(view); };
          const schedule = () => { if (!frame && typeof requestAnimationFrame === "function") frame = requestAnimationFrame(layout); };
          // Wrapping changes when the pane or the zoom changes the width, so lay out again then too.
          const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
          ro?.observe(view.dom);
          schedule();
          return { update: schedule, destroy: () => { ro?.disconnect(); if (frame) cancelAnimationFrame(frame); } };
        },
      }),
    ];
  },
});
