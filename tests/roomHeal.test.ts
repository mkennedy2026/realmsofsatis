import { expect, it } from 'vitest';
import { only, arena } from './arena';

it('mends a quarter of what is missing when a room is cleared', () => {
  const { sim, me, foes, step } = arena({ foes: [['skeleton', 10, 8]], still: true });
  step(0.1);
  me.hp = me.maxHp - 60;
  for (const f of foes) Object.assign(f, { hp: 0, action: 'dead' });
  const events = step(0.1);
  expect(only(events, 'roomCleared')).toHaveLength(1);
  expect(me.hp).toBe(me.maxHp - 45);
  expect(sim.state.phase).toBe('playing');
});

it('mends half of what is missing after a harder room', () => {
  const { me, foes, step } = arena({ foes: [['skeleton', 10, 8]], still: true, role: 'lair' });
  step(0.1);
  me.hp = me.maxHp - 60;
  for (const f of foes) Object.assign(f, { hp: 0, action: 'dead' });
  step(0.1);
  expect(me.hp).toBe(me.maxHp - 30);
});
