import { nameOf, type Character } from '../../meta/characters';
import { holdOn, pointsAt, spentIn } from '../../sim/build';
import { BRANCHES, SKILLS, SKILL_TIERS } from '../../sim/data/skills';
import { standing } from '../../sim/data/xp';

export type ChoiceState = 'available' | 'locked' | 'no-points' | 'selected' | 'excluded';

/** The ordered paths shown in camp, with zero-based tier indexes. */
export function campTree(hero: Character) {
  const { classId, xp, learned, ability: active } = hero;
  const { level } = standing(xp);
  const paths = SKILL_TIERS[classId].map((tiers, branch) => ({
    title: BRANCHES[classId][branch],
    spent: spentIn(learned, classId, branch),
    tiers: tiers.map((ids, index) => {
      const picked = ids.find((id) => learned.includes(id));
      return {
        index,
        choices: ids.map((id) => {
          const why = holdOn(classId, xp, learned, id);
          const state: ChoiceState = id === picked ? 'selected' : picked ? 'excluded' : why === 'branch' ? 'locked' : why === 'points' ? 'no-points' : 'available';
          const action: 'learn' | 'choose' | null = state === 'available' ? 'learn' : state === 'selected' && SKILLS[id].ability && id !== active ? 'choose' : null;
          return { id, state, action };
        }),
      };
    }),
  }));
  return { paths, active, level, name: nameOf(hero), free: pointsAt(level) - learned.length, refund: learned.length };
}
