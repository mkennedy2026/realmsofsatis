/** The same dungeon, with its puzzle rooms laid out as hard as the difficulty asks. */
import type { DifficultyId } from '../data/difficulty';
import type { Dungeon } from './types';

const LEVEL: Record<DifficultyId, 0 | 1 | 2> = { page: 0, squire: 0, knight: 1, lord: 2 };

/**
 * The map itself is shared: only what stands in the puzzle rooms, and what is asked of you
 * there, differ. A dungeon with nothing to choose between comes back as it is.
 */
export function furnish(d: Dungeon, difficulty: DifficultyId): Dungeon {
  if (!d.puzzles.some((p) => p.ways)) return d;
  const level = LEVEL[difficulty];
  const extra = d.puzzles.flatMap((p) => (p.ways?.[level].things ?? []).map((t) => ({ ...t, of: p.id })));
  return {
    ...d,
    things: [...d.things, ...extra],
    puzzles: d.puzzles.map(({ ways, ...p }) => ({ ...p, ...ways?.[level].params })),
  };
}
