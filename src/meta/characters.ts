/** Who someone has played as, and what each has learned. For now there is one for each class. */
import { cleanBuild, holdOn, type Build } from '../sim/build';
import { CLASS_IDS } from '../sim/data/classes';
import { SKILLS, type SkillId } from '../sim/data/skills';
import type { ClassId } from '../sim/types';

export interface Character extends Build {
  classId: ClassId;
  /** All of it, from every run. The level comes out of this and is not kept, and neither are the points still to spend. */
  xp: number;
}

const blank = (classId: ClassId): Character => ({ classId, xp: 0, learned: [], ability: null });

/** The record for a class, or an empty one if it has none yet. */
export const characterOf = (all: readonly Character[], classId: ClassId): Character => all.find((c) => c.classId === classId) ?? blank(classId);
export const xpOf = (all: readonly Character[], classId: ClassId): number => characterOf(all, classId).xp;

/** Adds to what this class has learned, and begins its record if it has none. */
export function teach(all: Character[], classId: ClassId, xp: number): void {
  if (xp <= 0) return;
  const one = all.find((c) => c.classId === classId);
  if (one) one.xp += xp;
  else all.push({ ...blank(classId), xp });
}

/** What can be done about skills: learn one, put one on the button, or forget them all and have every point back. */
export type Training = { act: 'learn' | 'choose'; id: SkillId } | { act: 'reset' };

/** Does it if it can be done. Everything is checked here, so whoever keeps the record need trust nobody. */
export function train(all: Character[], classId: ClassId, order: Training): boolean {
  const one = all.find((c) => c.classId === classId);
  if (!one) return false;
  if (order.act === 'reset') {
    one.learned = [];
    one.ability = null;
    return true;
  }
  const { act, id } = order;
  if (!Object.hasOwn(SKILLS, id) || SKILLS[id].classId !== classId) return false;
  if (act === 'choose') {
    if (!SKILLS[id].ability || !one.learned.includes(id)) return false;
    one.ability = id;
    return true;
  }
  if (act !== 'learn' || holdOn(classId, one.xp, one.learned, id)) return false;
  Object.assign(one, cleanBuild(classId, one.xp, { learned: [...one.learned, id], ability: one.ability }));
  return true;
}

/** Whatever was saved, by this version or any other, with nobody in it twice. `count` makes a sound number of anything. */
export function cleanCharacters(raw: unknown, count: (v: unknown) => number): Character[] {
  const list = (Array.isArray(raw) ? raw : []).filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null);
  return CLASS_IDS.flatMap((classId) => {
    const [best] = list.filter((c) => c.classId === classId).sort((a, b) => count(b.xp) - count(a.xp));
    const xp = best ? count(best.xp) : 0;
    return xp > 0 ? [{ classId, xp, ...cleanBuild(classId, xp, best) }] : [];
  });
}
