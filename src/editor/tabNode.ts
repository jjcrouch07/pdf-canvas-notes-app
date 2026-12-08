import { Node, type CommandProps } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { kindAt, parseTabKinds, splitLead, tabWidth, type TabKinds } from "../core/tabKinds";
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
  renderHTML: () => ["span", { class: "tab-char", "data-tab": "" }],
  renderText: () => "\t",
  addCommands() {
    return { insertTab: () => ({ commands }: CommandProps) => commands.insertContent({ type: this.name }) };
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
          const layout = () => {
            frame = 0;
            // Left to right, one at a time: a tab's position depends on the tabs before it.
            // CSS zoom scales client rects but not offsetLeft, so measured text is divided by the live scale.
            const scale = view.dom.offsetWidth ? view.dom.getBoundingClientRect().width / view.dom.offsetWidth : 1;
            // A `.tab-lead` spacer starts each segment of a line with a split stop; it stays 0 unless the tab that ends
            // its segment lands on a split stop, when it moves the label so the label ends on the stop.
            let pendingLead: HTMLElement | null = null;
            for (const el of Array.from(view.dom.querySelectorAll<HTMLElement>(".tab-lead, .tab-char"))) {
              if (el.classList.contains("tab-lead")) { el.style.width = "0px"; pendingLead = el; continue; }
              const lead = pendingLead;
              pendingLead = null;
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
              if (kind === "split" && lead) lead.style.width = `${splitLead(x, stop)}px`;
              const plain = kind === "left" || kind === "split";
              const width = tabWidth(kind, x, stop, plain ? { width: 0, beforeDecimal: null } : measureAfterTab(el, (r) => rangeWidth(r, scale)));
              el.style.width = `${width}px`;
            }
          };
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
