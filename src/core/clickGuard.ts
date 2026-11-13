/**
 * A drag-selection ends with mouseup and is then followed by a click on the page. When the selection has already been
 * consumed (the Highlight tool highlights it at once), that click must not count as a page click. `selected` is called when
 * a mouseup produced a selection, `pressed` on every new mouse-down (so a later, real click is never swallowed), and
 * `consume` by the click handler: true once, right after a selection.
 */
export class ClickGuard {
  private swallow = false;
  selected(): void { this.swallow = true; }
  pressed(): void { this.swallow = false; }
  consume(): boolean { const s = this.swallow; this.swallow = false; return s; }
}
