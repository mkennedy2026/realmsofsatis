import { describe, expect, it } from 'vitest';
import { campTree } from '../src/client/menu/campTree';
import { CLASS_IDS } from '../src/sim/data/classes';
import { BRANCHES, SKILL_TIERS } from '../src/sim/data/skills';

import type { Character } from '../src/meta/characters';
import { levelCost } from '../src/sim/data/xp';

const blank = { xp: 0, learned: [], ability: null };
const knight: Character = { classId: 'knight', ...blank };
const xpAt = (level: number) => Array.from({ length: level - 1 }, (_, i) => levelCost(i + 1)).reduce((a, b) => a + b, 0);

describe('camp skill tree', () => {
  it.each(CLASS_IDS)('shows all 24 %s skills in three ordered, zero-based paths', (classId) => {
    const { paths } = campTree({ classId, ...blank });
    expect(paths.map((path) => path.title)).toEqual(BRANCHES[classId]);
    expect(paths.map((path) => path.tiers.map((tier) => tier.choices.map((choice) => choice.id)))).toEqual(SKILL_TIERS[classId]);
    expect(paths.flatMap((path) => path.tiers.flatMap((tier) => tier.choices))).toHaveLength(24);
    expect(paths.every(({ tiers }) => tiers.map(({ index }) => index).join() === '0,1,2,3,4')).toBe(true);
  });

  it('distinguishes available, locked, selected and excluded choices', () => {
    const hero = { ...knight, xp: xpAt(4) };
    const [initial] = campTree(hero).paths;
    expect(initial.tiers[0].choices.map(({ state }) => state)).toEqual(['available', 'available']);
    expect(initial.tiers[1].choices.map(({ state }) => state)).toEqual(['locked', 'locked']);
    const [picked] = campTree({ ...hero, learned: ['k_brace'] }).paths;
    expect(picked.tiers[0].choices.map(({ state }) => state)).toEqual(['excluded', 'selected']);
    expect(picked.tiers[1].choices.map(({ state }) => state)).toEqual(['available', 'available']);
  });

  it('offers equip only for a learned, unequipped active ability', () => {
    const hero: Character = { ...knight, xp: xpAt(20), learned: ['k_health', 'k_jar', 'k_rush', 'k_thrift', 'k_riposte', 'k_lunge'], ability: 'k_rush' };
    const { paths, active } = campTree(hero);
    expect(active).toBe('k_rush');
    expect(paths.map((path) => path.tiers[2].choices[0].action)).toEqual([null, 'choose', null]);
    expect(paths[0].tiers[0].choices[0].action).toBeNull();
    expect(paths[0].tiers[3].choices[0].action).toBe('learn');
    expect(campTree({ ...hero, ability: 'k_lunge' }).paths[0].tiers[2].choices[0].action).toBe('choose');
  });

  it('keeps the named hero identity and presents the level-20 budget and full refund', () => {
    const tree = campTree({ ...knight, name: 'Alden', xp: xpAt(20), learned: ['k_health', 'k_tough'] });
    expect(tree).toMatchObject({ name: 'Alden', level: 20, free: 8, refund: 2 });
  });

  it('uses the class name and no refund for a fresh hero', () => {
    expect(campTree(knight)).toMatchObject({ name: 'Knight', level: 1, free: 0, refund: 0, active: null });
  });

  it('shows no points on an otherwise open tier without calling it locked', () => {
    const [path] = campTree({ ...knight, xp: xpAt(2), learned: ['k_health'] }).paths;
    expect(path.tiers[1].choices.every(({ state }) => state === 'no-points')).toBe(true);
    expect(path.tiers[2].choices[0].state).toBe('locked');
    expect(path.spent).toBe(1);
  });
});
