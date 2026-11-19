export type Dir = "row" | "col";
export type Zone = "left" | "right" | "top" | "bottom";
export type LayoutNode =
  | { t: "pane"; id: string }
  | { t: "split"; dir: Dir; kids: LayoutNode[]; sizes: number[] };

/** Smallest share of a split's total size either neighbour may keep when resizing. */
export const MIN_SHARE = 0.12;

export function leaves(node: LayoutNode | null): string[] {
  if (!node) return [];
  if (node.t === "pane") return [node.id];
  return node.kids.flatMap((k) => leaves(k));
}

/** Collapses one-child splits and merges same-direction child splits into the parent. */
function tidy(dir: Dir, kids: LayoutNode[], sizes: number[]): LayoutNode {
  if (kids.length === 1) return kids[0];
  const outKids: LayoutNode[] = [];
  const outSizes: number[] = [];
  kids.forEach((kid, i) => {
    if (kid.t === "split" && kid.dir === dir) {
      const sub = kid.sizes.reduce((a, b) => a + b, 0);
      kid.kids.forEach((k, j) => {
        outKids.push(k);
        outSizes.push((kid.sizes[j] / sub) * sizes[i]);
      });
    } else {
      outKids.push(kid);
      outSizes.push(sizes[i]);
    }
  });
  return { t: "split", dir, kids: outKids, sizes: outSizes };
}

export function removePane(node: LayoutNode, id: string): LayoutNode | null {
  if (node.t === "pane") return node.id === id ? null : node;
  const kids: LayoutNode[] = [];
  const sizes: number[] = [];
  node.kids.forEach((k, i) => {
    const r = removePane(k, id);
    if (r) {
      kids.push(r);
      sizes.push(node.sizes[i]);
    }
  });
  if (kids.length === 0) return null;
  return tidy(node.dir, kids, sizes);
}

export function splitPane(
  node: LayoutNode,
  targetId: string,
  zone: Zone,
  newId: string,
): LayoutNode {
  const dir: Dir = zone === "left" || zone === "right" ? "row" : "col";
  const before = zone === "left" || zone === "top";
  const fresh: LayoutNode = { t: "pane", id: newId };
  const pair = (target: LayoutNode): LayoutNode => ({
    t: "split",
    dir,
    kids: before ? [fresh, target] : [target, fresh],
    sizes: [1, 1],
  });
  if (node.t === "pane") return node.id === targetId ? pair(node) : node;
  const idx = node.kids.findIndex((k) => k.t === "pane" && k.id === targetId);
  if (idx >= 0 && node.dir === dir) {
    const kids = node.kids.slice();
    const sizes = node.sizes.slice();
    const half = sizes[idx] / 2;
    sizes[idx] = half;
    kids.splice(before ? idx : idx + 1, 0, fresh);
    sizes.splice(before ? idx : idx + 1, 0, half);
    return { ...node, kids, sizes };
  }
  return {
    ...node,
    kids: node.kids.map((k, i) =>
      i === idx ? pair(k) : splitPane(k, targetId, zone, newId),
    ),
  };
}

export function resizeAt(
  node: LayoutNode,
  path: number[],
  index: number,
  delta: number,
): LayoutNode {
  if (node.t === "pane") return node;
  if (path.length > 0) {
    const [head, ...rest] = path;
    if (head < 0 || head >= node.kids.length) return node;
    return {
      ...node,
      kids: node.kids.map((k, i) => (i === head ? resizeAt(k, rest, index, delta) : k)),
    };
  }
  if (index < 0 || index + 1 >= node.sizes.length) return node;
  const total = node.sizes.reduce((a, b) => a + b, 0);
  const a = node.sizes[index];
  const b = node.sizes[index + 1];
  const both = a + b;
  const min = MIN_SHARE * total;
  if (both < 2 * min) return node;
  const nextA = Math.min(Math.max(a + delta * total, min), both - min);
  const sizes = node.sizes.slice();
  sizes[index] = nextA;
  sizes[index + 1] = both - nextA;
  return { ...node, sizes };
}
