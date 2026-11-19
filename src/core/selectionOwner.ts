/**
 * Several PDF panes report on the same mouseup: the one holding the selection reports it, every other one reports
 * `null`. A `null` therefore only clears the current selection when it comes from the pane (`owner`) that made it;
 * a selection always replaces whatever was there.
 */
export function reportSelection<S extends { owner: string }>(cur: S | null, owner: string, next: S | null): S | null {
  if (next) return next;
  return cur && cur.owner === owner ? null : cur;
}
