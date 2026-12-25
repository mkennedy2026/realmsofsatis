/** How a block is got home: the pushes that take it there, from someone standing somewhere. */
export interface Square {
  x: number;
  y: number;
}

export interface Push {
  from: Square;
  to: Square;
}

const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * Null if it cannot be done. `clear` says whether a tile can be stood on or pushed into,
 * leaving the block itself out of it.
 */
export function pushPath(clear: (t: Square) => boolean, stone: Square, goal: Square, who: Square): Push[] | null {
  const key = (t: Square) => t.y * 4096 + t.x;
  const reach = (from: Square, block: Square) => {
    const seen = new Set([key(from)]);
    const queue = [from];
    for (const at of queue) {
      for (const [dx, dy] of WAYS) {
        const next = { x: at.x + dx, y: at.y + dy };
        if (seen.has(key(next)) || key(next) === key(block) || !clear(next)) continue;
        seen.add(key(next));
        queue.push(next);
      }
    }
    return seen;
  };
  interface Step {
    stone: Square;
    who: Square;
    back: Step | null;
  }
  const seen = new Set<string>();
  const queue: Step[] = [{ stone, who, back: null }];
  for (const at of queue) {
    if (key(at.stone) === key(goal)) {
      const out: Push[] = [];
      for (let s: Step = at; s.back; s = s.back) out.unshift({ from: { x: 2 * s.back.stone.x - s.stone.x, y: 2 * s.back.stone.y - s.stone.y }, to: s.stone });
      return out;
    }
    const able = reach(at.who, at.stone);
    for (const [dx, dy] of WAYS) {
      const next = { x: at.stone.x + dx, y: at.stone.y + dy };
      const from = { x: at.stone.x - dx, y: at.stone.y - dy };
      const id = `${key(next)}:${dx}${dy}`;
      if (seen.has(id) || !clear(next) || !able.has(key(from))) continue;
      seen.add(id);
      queue.push({ stone: next, who: at.stone, back: at });
    }
  }
  return null;
}
