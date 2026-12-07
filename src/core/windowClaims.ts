/**
 * Which window holds which notebook folder, so a notebook is open in only one window.
 * A claim counts only while its window is still alive; the caller passes the live window labels.
 * Pure: no Tauri or DOM, so it is tested with plain Maps.
 */

/** Folder to the label of the window that holds it. */
export type Claims = ReadonlyMap<string, string>;

/** A window holds one notebook at a time: claiming another drops its earlier claim. */
export function claim(claims: Claims, folder: string, label: string): Claims {
  const next = new Map(release(claims, label));
  next.set(folder, label);
  return next;
}

export function release(claims: Claims, label: string): Claims {
  return new Map([...claims].filter(([, l]) => l !== label));
}

/** The other live window holding `folder`, or null (a gone window's claim is stale and ignored). */
export function ownerOf(claims: Claims, folder: string, self: string, live: readonly string[]): string | null {
  const owner = claims.get(folder);
  return owner && owner !== self && live.includes(owner) ? owner : null;
}

/** When two windows claim the same folder at once, the lower label keeps it: returns that winner if it is not `self`. */
export function contested(claims: Claims, folder: string, self: string, live: readonly string[]): string | null {
  const owner = ownerOf(claims, folder, self, live);
  return owner !== null && owner < self ? owner : null;
}
