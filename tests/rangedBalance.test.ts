import { describe, expect, it } from 'vitest';
import type { ClassId } from '../src/sim/types';
import { arena, only } from './arena';

function shoot(classId: ClassId, charge: boolean) {
  const s = arena({ classId, foes: [['skeleton', 21, 13], ['skeleton', 24, 13]], still: true });
  for (const foe of s.foes) foe.hp = foe.maxHp = 200;
  const held = charge ? s.step(1.25, { attack: true, aim: 0 }) : s.step(1 / 60, { attack: true, aim: 0 });
  expect(only(held, 'shot')).toHaveLength(0);
  if (!charge && classId === 'warlock') expect(only(s.step(0.26), 'shot')).toHaveLength(0);
  const events = s.step(1.5);
  expect(only(events, 'shot')).toMatchObject([{ heavy: charge }]);
  return only(events, 'hit').filter(ev => ev.sourceId === s.me.id);
}

describe('ranged weapon balance through real shots', () => {
  it('makes a tapped Skull Crook slower and heavier than before', () => {
    expect(shoot('warlock', false)).toMatchObject([{ damage: 22, how: 'strike' }]);
  });

  it('keeps the charged Warlock bolt piercing with a larger hit', () => {
    expect(shoot('warlock', true)).toMatchObject([{ damage: 56, how: 'heavy' }, { damage: 56, how: 'heavy' }]);
  });

  it('makes the standard bow full draw noticeably stronger without raising tap damage', () => {
    expect(shoot('archer', false)).toMatchObject([{ damage: 18, how: 'strike' }]);
    expect(shoot('archer', true)).toMatchObject([{ damage: 64, how: 'heavy' }, { damage: 64, how: 'heavy' }]);
  });
});
