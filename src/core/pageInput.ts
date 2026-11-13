/** The file page a typed page-box entry means, or null when it is not a whole number from 1 to `total`. */
export function parsePageInput(text: string, total: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= total ? n : null;
}
