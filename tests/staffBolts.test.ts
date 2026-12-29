/** Staff bolts hit what they are seen to cross, not only the circle a foe stands on. */
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/sim/data/enemies';
import type { EnemyTypeId } from '../src/sim/types';
import { arena } from './arena';

const types = Object.keys(ENEMIES) as EnemyTypeId[];
/** Metres north of its feet at which a bolt, flying at 1.12 m under the tilted camera, still crosses the floor line of a foe. */
const shot = (classId: 'mage' | 'warlock', type: EnemyTypeId, off: number): boolean => {
  const { foes: [e], press } = arena({ classId, foes: [[type, 18, 12]], at: { x: 13, y: 12 + off }, still: true });
  return press({ attack: true, aim: 0 }, 1).some((ev) => (ev.type === 'hit' || ev.type === 'block') && ev.targetId === e.id);
};

describe.each(['mage', 'warlock'] as const)('a %s’s bolt', (classId) => {
  it.each(types)('hits a %s dead centre, off centre to either side, and across its body', (type) => {
    // -0.55, +0.55: a near miss of the circle. +1: drawn across its middle, though south of its feet.
    for (const off of [0, -0.55, 0.55, 1]) expect(shot(classId, type, off), `off ${off}`).toBe(true);
    for (const off of [-2.6, 2.6]) expect(shot(classId, type, off), `off ${off}`).toBe(false);
  });
  it.each(['kingdong', 'bonecaller', 'warlord'] as const)('hits the head of a tall %s', (type) => {
    expect(shot(classId, type, -1)).toBe(true);
  });
});

it('leaves arrows as narrow as they were', () => {
  const { foes: [e], press } = arena({ classId: 'archer', foes: [['skeleton', 18, 12]], at: { x: 13, y: 12.7 }, still: true });
  press({ attack: true, aim: 0 }, 1);
  expect(e.hp).toBe(e.maxHp);
});

it('catches the struck foe in a heavy ball of fire wherever on its body it was struck', () => {
  for (const off of [-1.8, 1.4]) {
    const { foes: [e], step } = arena({ classId: 'mage', foes: [['kingdong', 18, 12]], at: { x: 13, y: 12 + off }, still: true });
    step(1.5, (t) => ({ attack: t < 1, aim: 0 }));
    expect(e.hp, `off ${off}`).toBeLessThan(e.maxHp);
  }
});
