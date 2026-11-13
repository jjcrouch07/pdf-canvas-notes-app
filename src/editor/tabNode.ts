import { Node, type CommandProps } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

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
            for (const el of Array.from(view.dom.querySelectorAll<HTMLElement>(".tab-char"))) {
              let stops: number[] = [];
              try {
                const pos = view.posAtDOM(el, 0);
                stops = (view.state.doc.resolve(pos).parent.attrs.tabStops as number[] | undefined) ?? [];
              } catch { /* not in the document right now */ }
              el.style.width = "0px";
              const x = el.offsetLeft;
              el.style.width = `${Math.max(4, nextTabStop(x, stops) - x)}px`;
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
