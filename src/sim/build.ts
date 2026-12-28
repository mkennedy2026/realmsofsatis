/** What someone has made of their class: which skills they have learned, checked, and what those come to. */
import { SKILLS, SKILL_IDS, skillsFor, type AbilityDef, type SkillId, type SmallId } from './data/skills';
import { CLASSES } from './data/classes';
import { standing } from './data/xp';
import type { ClassId, Gear } from './types';

/** learned: every skill once for each time it was learned. ability: the one that has the button. */
export interface Build {
  learned: SkillId[];
  ability: SkillId | null;
}

export const NO_SKILLS: readonly SkillId[] = [];

export const rankOf = (learned: readonly SkillId[], id: SkillId): number => learned.reduce((n, s) => n + (s === id ? 1 : 0), 0);
export const knows = (p: { skills: readonly SkillId[] }, id: SkillId): boolean => p.skills.includes(id);

/** One for every level after the first. */
export const pointsAt = (level: number): number => level - 1;
/** Points that have gone into a branch. */
export const spentIn = (learned: readonly SkillId[], classId: ClassId, branch: number): number => learned.filter((id) => SKILLS[id].classId === classId && SKILLS[id].branch === branch).length;

/**
 * Whatever was asked for, as far as this class at this level can have it: no skill of another
 * class, none learned oftener than it can be, none before its branch has opened, and no more in
 * all than there are points for. What does not pass is left out, and so its points are free again.
 */
export function cleanBuild(classId: ClassId, xp: number, raw: { learned?: unknown; ability?: unknown }): Build {
  const wanted = (Array.isArray(raw.learned) ? raw.learned : []).filter((id): id is SkillId => typeof id === 'string' && Object.hasOwn(SKILLS, id));
  let left = pointsAt(standing(xp).level);
  const learned: SkillId[] = [];
  // Those that open first are looked at first, so the order they were learned in does not matter.
  for (const id of [...skillsFor(classId)].sort((a, b) => SKILLS[a].needs - SKILLS[b].needs)) {
    const { ranks, needs, branch } = SKILLS[id];
    if (spentIn(learned, classId, branch) < needs) continue;
    for (let n = Math.min(ranks, rankOf(wanted, id)); n > 0 && left > 0; n--, left--) learned.push(id);
  }
  learned.sort((a, b) => SKILL_IDS.indexOf(a) - SKILL_IDS.indexOf(b));
  const able = learned.filter((id) => SKILLS[id].ability);
  return { learned, ability: able.find((id) => id === raw.ability) ?? able[0] ?? null };
}

/** Why a skill cannot be learned just now, or null if it can. */
export type Hold = 'full' | 'branch' | 'points';
export function holdOn(classId: ClassId, xp: number, learned: readonly SkillId[], id: SkillId): Hold | null {
  const { ranks, needs, branch } = SKILLS[id];
  if (rankOf(learned, id) >= ranks) return 'full';
  if (spentIn(learned, classId, branch) < needs) return 'branch';
  return learned.length >= pointsAt(standing(xp).level) ? 'points' : null;
}

/** All that the small skills add to one thing. */
export const smallOf = (learned: readonly SkillId[], stat: SmallId): number => learned.reduce((sum, id) => sum + (SKILLS[id].small?.stat === stat ? SKILLS[id].small!.each : 0), 0);

/** The ability on the button, striking as hard for its class as the weapon in hand does. */
export function abilityOf(p: { classId: ClassId; gear: Gear; ability: SkillId | null }, attack: { damage: number }): AbilityDef | null {
  const def = p.ability && SKILLS[p.ability].ability;
  return def ? { ...def, damage: def.damage * (attack.damage / CLASSES[p.classId].attack.damage) } : null;
}
