/** Who someone has played as, and what each has learned. For now there is one for each class. */
import { CLASS_IDS } from '../sim/data/classes';
import type { ClassId } from '../sim/types';

export interface Character {
  classId: ClassId;
  /** All of it, from every run. The level comes out of this and is not kept. */
  xp: number;
}

export const xpOf = (all: readonly Character[], classId: ClassId): number => all.find((c) => c.classId === classId)?.xp ?? 0;

/** Adds to what this class has learned, and begins its record if it has none. */
export function teach(all: Character[], classId: ClassId, xp: number): void {
  if (xp <= 0) return;
  const one = all.find((c) => c.classId === classId);
  if (one) one.xp += xp;
  else all.push({ classId, xp });
}

/** Whatever was saved, by this version or any other, with nobody in it twice. `count` makes a sound number of anything. */
export function cleanCharacters(raw: unknown, count: (v: unknown) => number): Character[] {
  const list = (Array.isArray(raw) ? raw : []).filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null);
  return CLASS_IDS.map((classId) => ({ classId, xp: Math.max(0, ...list.filter((c) => c.classId === classId).map((c) => count(c.xp))) })).filter((c) => c.xp > 0);
}
