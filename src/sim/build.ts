/** What someone has made of their class: which skills they have learned, checked, and what those come to. */
import { SKILLS, SKILL_TIERS, skillsFor, type AbilityDef, type SkillId, type SmallId } from './data/skills';
import { CLASSES } from './data/classes';
import { standing } from './data/xp';
import type { ClassId, Gear } from './types';

/** learned: one skill per unlocked tier. ability: the one that has the button. */
export interface Build {
  learned: SkillId[];
  ability: SkillId | null;
}

export const NO_SKILLS: readonly SkillId[] = [];

export const rankOf = (learned: readonly SkillId[], id: SkillId): number => learned.reduce((n, s) => n + (s === id ? 1 : 0), 0);
export const knows = (p: { skills: readonly SkillId[] }, id: SkillId): boolean => p.skills.includes(id);

/** One on each even level, up to ten. */
export const pointsAt = (level: number): number => Math.max(0, Math.min(10, Math.floor(level / 2)));
/** Points that have gone into a branch. */
export const spentIn = (learned: readonly SkillId[], classId: ClassId, branch: number): number => learned.filter((id) => SKILLS[id].classId === classId && SKILLS[id].branch === branch).length;

/**
 * Keep only requested choices this class can afford, with one pick at each consecutive tier.
 * Old or conflicting input is resolved shallowest tier first, then by branch and choice order.
 * Invalid choices and repeat ranks are dropped and their points remain free.
 */
export function cleanBuild(classId: ClassId, xp: number, raw: { learned?: unknown; ability?: unknown }): Build {
  const wanted = new Set(Array.isArray(raw.learned) ? raw.learned : []);
  const branches = SKILL_TIERS[classId];
  let left = pointsAt(standing(xp).level);
  const kept = new Set<SkillId>();
  const depth = branches.map(() => 0);
  for (let tier = 0; left > 0 && tier < branches[0].length; tier++) {
    for (const [branch, tiers] of branches.entries()) {
      if (!left || depth[branch] !== tier) continue;
      const choice = tiers[tier].find((id) => wanted.has(id));
      if (choice === undefined) continue;
      kept.add(choice);
      depth[branch]++;
      left--;
    }
  }
  const learned = skillsFor(classId).filter((id) => kept.has(id));
  const able = learned.filter((id) => SKILLS[id].ability);
  return { learned, ability: able.find((id) => id === raw.ability) ?? able[0] ?? null };
}

/** Why a skill cannot be learned just now, or null if it can. */
export type Hold = 'full' | 'branch' | 'points';
export function holdOn(classId: ClassId, xp: number, learned: readonly SkillId[], id: SkillId): Hold | null {
  if (!Object.hasOwn(SKILLS, id) || SKILLS[id].classId !== classId) return 'branch';
  if (learned.includes(id)) return 'full';
  const { needs, branch } = SKILLS[id];
  const tiers = SKILL_TIERS[classId][branch];
  const hasPick = (tier: readonly SkillId[]) => tier.some((choice) => learned.includes(choice));
  if (hasPick(tiers[needs]) || !tiers.slice(0, needs).every(hasPick)) return 'branch';
  return learned.length >= pointsAt(standing(xp).level) ? 'points' : null;
}

/** All that the small skills add to one thing. */
export const smallOf = (learned: readonly SkillId[], stat: SmallId): number => learned.reduce((sum, id) => sum + (SKILLS[id].small?.stat === stat ? SKILLS[id].small!.each : 0), 0);

/** The ability on the button, striking as hard for its class as the weapon in hand does. */
export function abilityOf(p: { classId: ClassId; gear: Gear; ability: SkillId | null }, attack: { damage: number }): AbilityDef | null {
  const def = p.ability && SKILLS[p.ability].ability;
  return def ? { ...def, damage: def.damage * (attack.damage / CLASSES[p.classId].attack.damage) } : null;
}
