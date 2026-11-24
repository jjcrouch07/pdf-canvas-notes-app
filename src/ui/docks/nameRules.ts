/** The name to save for a rename: the trimmed draft, or null when it is blank or unchanged. */
export function commitName(previous: string, draft: string): string | null {
  const next = draft.trim();
  return next === "" || next === previous ? null : next;
}
