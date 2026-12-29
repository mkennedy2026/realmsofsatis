/** Flasks on the floor, how many anyone can carry, and which rooms give health back. */
import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/sim/data/classes';
import { flasksFor, leavePhial } from '../src/sim/phials';
import { arena, count, only, type Setting } from './arena';

describe('flasks on the floor', () => {
  it('are picked up by walking over them, once they have landed, by whoever has room', () => {
    const s = arena();
    s.me.flasks = 1;
    leavePhial(s.sim.state, 20, 13);
    s.step(1);
    expect([s.me.flasks, s.sim.state.phials.length]).toEqual([1, 1]);
    const events = s.step(0.8, { moveX: 1, aim: 0 });
    expect([s.me.flasks, s.sim.state.phials.length, count(events, 'flask')]).toEqual([2, 0, 1]);
  });

  it('do not leap into the hand that broke the barrel', () => {
    const s = arena();
    s.me.flasks = 0;
    leavePhial(s.sim.state, 18.3, 13);
    s.step(0.2);
    expect(s.me.flasks).toBe(0);
    s.step(0.4);
    expect(s.me.flasks).toBe(1);
  });

  it('are left lying by those with no room and by the fallen, for a companion to have', () => {
    const s = arena();
    const friend = s.sim.addPlayer('p2', 'mage', {});
    Object.assign(friend, { x: 18, y: 14, flasks: 0, hp: 0, action: 'dead' });
    leavePhial(s.sim.state, 18, 13.4);
    s.step(1);
    expect(s.sim.state.phials.length).toBe(1);
    Object.assign(friend, { hp: 40, action: 'idle' });
    s.step(0.2);
    expect([friend.flasks, s.me.flasks, s.sim.state.phials.length]).toEqual([1, s.me.flaskCap, 0]);
  });

  it('are still there after a reload', () => {
    const s = arena();
    leavePhial(s.sim.state, 24, 13);
    s.sim.restore(s.sim.snapshot());
    expect(s.sim.state.phials).toMatchObject([{ x: 24, y: 13 }]);
  });
});

describe('what can be carried', () => {
  it('is three at first, or as many as one sets out with, and one more for each thing bought at the camp', () => {
    expect([flasksFor(2, []), flasksFor(3, []), flasksFor(5, []), flasksFor(3, ['belt']), flasksFor(3, ['belt', 'satchel'])]).toEqual([3, 3, 5, 4, 5]);
    expect(arena().me.flaskCap).toBe(Math.max(3, CLASSES.knight.flask.count));
    expect(arena({ perks: ['belt', 'satchel'] }).me.flaskCap).toBe(arena().me.flaskCap + 2);
  });
});

describe('a cleared room', () => {
  const mended = (setting: Setting) => {
    const s = arena({ foes: [['skeleton', 19.3, 13]], still: true, ...setting });
    for (const e of s.foes) Object.assign(e, { hp: 1, guard: 0 });
    s.me.hp = 20;
    s.me.stamina = 60;
    const events = s.step(1.2, (t) => ({ aim: 0, attack: t % 0.5 < 0.1 }));
    const [ev] = only(events, 'roomCleared');
    expect(ev, JSON.stringify(setting)).toBeDefined();
    expect(s.me.hp).toBe(20 + Math.round((s.me.maxHp - 20) * ev.mends));
    return ev.mends;
  };

  it('gives a quarter of what is missing, and half after a harder one', () => {
    expect(mended({})).toBe(0.25);
    expect(mended({ role: 'lair' })).toBe(0.5);
    expect(mended({ locks: true })).toBe(0.5);
    expect(mended({ foes: [['skeleton', 19.3, 13, { elite: 'swift' as never }]] })).toBe(0.5);
  });
});
