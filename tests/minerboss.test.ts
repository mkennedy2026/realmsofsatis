/** The Forgotten Miner: comes up under your feet, and drills at you across the shaft. */
import { describe, expect, it } from 'vitest';
import { untouchable } from '../src/sim/combat';
import { ENEMIES } from '../src/sim/data/enemies';
import { arena, count, only } from './arena';

const [PICK, DRILL] = [0, 1];
const windup = (move: number) => ENEMIES.minerboss.moves![move].windup;

/** Alone with him, once he has made his entrance. */
function shaft(at = { x: 18, y: 14 }, from = { x: 18, y: 8 }) {
  const s = arena({ role: 'lair', at, foes: [['minerboss', from.x, from.y]] });
  s.sim.state.rooms[s.room].introduced = true;
  const [boss] = s.foes;
  Object.assign(boss, { targetId: s.me.id, mode: 'chase', cooldown: 99 });
  const make = (move: number) => Object.assign(boss, { action: 'attack', actionTime: 0, move, struck: [], facing: Math.atan2(s.me.y - boss.y, s.me.x - boss.x) });
  const dig = () => Object.assign(boss, { action: 'vanish', actionTime: 0 });
  /** Until the ground shakes. */
  const shaken = () => {
    for (let i = 0; i < 300 && !s.sim.state.hazards.length; i++) s.step(1 / 60);
    expect(s.sim.state.hazards.length, 'the ground shakes').toBeGreaterThan(0);
  };
  return { ...s, boss, make, dig, shaken };
}

describe('the Forgotten Miner', () => {
  it('swings a pick that can be parried', () => {
    const s = shaft({ x: 18, y: 9.7 });
    s.make(PICK);
    const events = s.step(1, () => ({ aim: -Math.PI / 2, block: windup(PICK) - s.boss.actionTime < 0.09 }));
    expect(count(events, 'parry')).toBe(1);
    expect(s.boss.action).toBe('stagger');
  });

  it('goes under, and the ground shakes where he will come up before he does', () => {
    const s = shaft();
    s.dig();
    s.shaken();
    const [h] = s.sim.state.hazards;
    expect(h.kind).toBe('tremor');
    expect(h.warn).toBeGreaterThanOrEqual(0.7);
    expect(Math.hypot(h.x - s.me.x, h.y - s.me.y)).toBeLessThan(1);
    expect(untouchable(s.boss)).toBe(true);
    const up = s.step(1);
    expect(count(up, 'appear')).toBe(1);
    expect(count(up, 'hit')).toBe(1);
    expect(Math.hypot(s.boss.x - h.x, s.boss.y - h.y)).toBeLessThan(1);
  });

  it('comes up under nobody who has walked off the spot', () => {
    const s = shaft();
    s.dig();
    s.shaken();
    expect(count(s.step(1, { moveX: 1 }), 'hit')).toBe(0);
  });

  it('drills at you, bending after you, and sticks fast in a wall', () => {
    const hit = shaft({ x: 18, y: 14 });
    hit.make(DRILL);
    expect(count(hit.step(2.2), 'hit')).toBe(1);

    const s = shaft({ x: 25.5, y: 9 }, { x: 21, y: 9 });
    s.make(DRILL);
    const events = s.step(windup(DRILL) + 1.6, () => {
      const left = windup(DRILL) - s.boss.actionTime;
      return s.boss.action === 'attack' && left < 0.2 ? { moveY: 1, dodge: left < 0.1 } : {};
    });
    expect(count(events, 'hit')).toBe(0);
    expect(count(events, 'crash')).toBe(1);
    expect(s.boss.action).toBe('stagger');
    expect(s.boss.staggerFor).toBeGreaterThan(1.8);
  });

  it('brings the roof down when he is badly hurt and hits a wall', () => {
    const s = shaft({ x: 24, y: 17 }, { x: 24, y: 9 });
    s.boss.enraged = true;
    s.make(DRILL);
    s.boss.facing = 0;
    s.boss.actionTime = windup(DRILL);
    s.step(1);
    expect(s.sim.state.shells.length).toBeGreaterThan(2);
  });

  it('flies into a rage once, at half his health', () => {
    const s = shaft();
    s.boss.hp = s.boss.maxHp / 2 - 1;
    s.boss.cooldown = 1;
    const events = s.step(15, () => {
      s.me.hp = s.me.maxHp;
      return {};
    });
    expect(count(events, 'enraged')).toBe(1);
  });

  it('uses all he has, and goes under more than one of a party', () => {
    const s = shaft();
    const friend = s.sim.addPlayer('p2');
    Object.assign(friend, { x: 10, y: 17 });
    s.boss.cooldown = 0;
    const moves = new Set<number>();
    const under = new Set<number>();
    const events = s.step(90, {}, () => {
      s.boss.hp = s.boss.maxHp;
      for (const p of s.sim.state.players) p.hp = p.maxHp;
      if (s.boss.action === 'attack') moves.add(s.boss.move);
      for (const h of s.sim.state.hazards) if (h.kind === 'tremor') under.add(Math.hypot(h.x - s.me.x, h.y - s.me.y) < Math.hypot(h.x - friend.x, h.y - friend.y) ? s.me.id : friend.id);
    });
    expect([...moves].sort()).toEqual([PICK, DRILL]);
    expect(only(events, 'vanished').length).toBeGreaterThan(2);
    expect(under.size).toBe(2);
  });

  it('comes up and goes home if everyone has left while he was under', () => {
    const s = shaft();
    s.dig();
    Object.assign(s.me, { x: 18, y: 31 });
    s.step(16);
    expect([s.boss.action, s.boss.targetId, s.boss.hp]).toEqual(['idle', null, s.boss.maxHp]);
  });
});
