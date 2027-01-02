/** Dongs Depths: the Furnace Guard's footing under his maul, and a King Dong who gets about. */
import { describe, expect, it } from 'vitest';
import { stagger } from '../src/sim/actor';
import { harm, strike } from '../src/sim/combat';
import { ENEMIES } from '../src/sim/data/enemies';
import { angleDiff } from '../src/sim/math';
import type { SimEvent } from '../src/sim/types';
import { arena, count } from './arena';

const SWING = 0;

/** A guard with his back to a knight, who has wind for as many blows as he likes. */
function rear(foe: 'furnaceguard' | 'armored' = 'furnaceguard') {
  const s = arena({ foes: [[foe, 18, 10]], at: { x: 18, y: 11.2 } });
  const [guard] = s.foes;
  Object.assign(guard, { facing: -Math.PI / 2, targetId: s.me.id, mode: 'chase', cooldown: 99, trick: 99, hp: 2000, maxHp: 2000 });
  Object.assign(s.me, { facing: -Math.PI / 2, heavy: true });
  return { ...s, guard };
}

describe('the Furnace Guard keeps his feet', () => {
  it('takes heavy blow after heavy blow in the back without reeling, and is hurt by each', () => {
    const s = rear();
    for (let i = 0; i < 8; i++) {
      const before = s.guard.hp;
      strike(s.me, s.guard, []);
      expect(s.guard.hp).toBeLessThan(before);
      expect(s.guard.action).not.toBe('stagger');
    }
  });

  it('carries his swing through a beating', () => {
    const s = rear();
    Object.assign(s.guard, { action: 'attack', actionTime: 0.3, move: 0, struck: [] });
    for (let i = 0; i < 4; i++) strike(s.me, s.guard, []);
    expect([s.guard.action, s.guard.actionTime]).toEqual(['attack', 0.3]);
  });

  it('is not put off his feet by cold, a prayer, a snare or a shield rush either', () => {
    const s = rear();
    stagger(s.guard, 1.1);
    expect(s.guard.action).not.toBe('stagger');
  });

  it('still reels when parried, for the whole of that time and no longer, however he is struck', () => {
    const s = rear();
    // Face to face, with the shield up just in time.
    Object.assign(s.me, { x: 18, y: 11.4, heavy: false });
    Object.assign(s.guard, { facing: Math.PI / 2, action: 'attack', actionTime: 0, move: 0, struck: [] });
    const { windup } = ENEMIES.furnaceguard.attack;
    const events: SimEvent[] = [];
    for (let i = 0; i < 60 && s.guard.action !== 'stagger'; i++) events.push(...s.step(1 / 60, { aim: -Math.PI / 2, block: windup - s.guard.actionTime < 0.09 }));
    expect(count(events, 'parry')).toBe(1);
    expect([s.guard.action, s.guard.staggerFor]).toEqual(['stagger', ENEMIES.furnaceguard.parryStagger]);
    const hp = s.guard.hp;
    s.me.heavy = true;
    strike(s.me, s.guard, []);
    strike(s.me, s.guard, []);
    expect(s.guard.hp).toBeLessThan(hp);
    expect([s.guard.action, s.guard.staggerFor]).toEqual(['stagger', ENEMIES.furnaceguard.parryStagger]);
    s.step(ENEMIES.furnaceguard.parryStagger + 0.1);
    expect(s.guard.action).not.toBe('stagger');
  });

  it('is the only one so planted: an armoured knight struck the same way still reels', () => {
    const s = rear('armored');
    strike(s.me, s.guard, []);
    expect(s.guard.action).toBe('stagger');
  });
});

/** King Dong fighting one of two, the other behind him. */
function court() {
  const s = arena({ role: 'hall', at: { x: 18, y: 16 }, foes: [['kingdong', 18, 11]] });
  s.sim.state.rooms[s.room].introduced = true;
  const other = Object.assign(s.sim.addPlayer('p2', 'knight'), { x: 18, y: 6 });
  const [king] = s.foes;
  Object.assign(king, { targetId: s.me.id, mode: 'chase', cooldown: 99, specialIn: 99, facing: Math.PI / 2, intro: 0 });
  const off = () => Math.abs(angleDiff(Math.atan2(other.y - king.y, other.x - king.x), king.facing));
  return { ...s, king, other, off };
}

describe('King Dong gets about', () => {
  it('turns on the other one for a single good hit', () => {
    const s = court();
    harm(s.king, 7, s.other.id, 'cold', []);
    s.step(0.1);
    expect(s.king.targetId).toBe(s.other.id);
  });

  it('is soon ready to turn back again', () => {
    const s = court();
    harm(s.king, 20, s.other.id, 'cold', []);
    s.step(0.8);
    expect(s.king.targetId).toBe(s.other.id);
    harm(s.king, 60, s.me.id, 'cold', []);
    s.step(0.05);
    expect(s.king.targetId).toBe(s.me.id);
  });

  it('does not dither between two who hurt him alike', () => {
    const s = court();
    for (let i = 0; i < 6; i++) {
      harm(s.king, 20, s.other.id, 'cold', []);
      harm(s.king, 20, s.me.id, 'cold', []);
      s.step(0.3);
      expect(s.king.targetId).toBe(s.me.id);
    }
  });

  it('wheels round on someone behind him in well under a second', () => {
    const s = court();
    harm(s.king, 40, s.other.id, 'cold', []);
    s.step(0.65);
    expect(s.off()).toBeLessThan(0.5);
  });

  it('covers ground briskly', () => {
    const s = court();
    s.me.y = 19;
    s.other.y = 19;
    const from = s.king.y;
    s.step(1);
    expect(s.king.y - from).toBeGreaterThan(2.4);
  });

  it('finishes the swing he has begun, aimed where it was, before he turns', () => {
    const s = court();
    Object.assign(s.king, { action: 'attack', actionTime: 0, move: SWING, struck: [] });
    harm(s.king, 60, s.other.id, 'cold', []);
    const { windup, active, recovery } = ENEMIES.kingdong.attack;
    s.step(windup + active + recovery - 0.1);
    expect([s.king.action, s.king.targetId]).toEqual(['attack', s.me.id]);
    expect(s.king.facing).toBeCloseTo(Math.PI / 2, 1);
    s.step(0.2);
    expect(s.king.targetId).toBe(s.other.id);
  });

  it('keeps his long windup and recovery', () => {
    expect(ENEMIES.kingdong.attack).toMatchObject({ windup: 0.8, recovery: 0.8 });
    expect(ENEMIES.kingdong.moves!.map((m) => m.windup)).toEqual([0.8, 1.1, 0.95]);
  });
});
