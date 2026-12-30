import { expect, it } from 'vitest';
import { arena, only } from './arena';
import { CHAINS } from '../src/sim/kingSpecials';

function hall(at = { x: 23, y: 13 }, pillar = false) {
  const a = arena({ foes: [['kingdong', 13, 13]], at, build: b => { if (pillar) b.prop('pillar', 20, 13); } });
  const [king] = a.foes;
  a.sim.state.rooms[a.room].introduced = true;
  Object.assign(king, { action: 'idle', intro: 0, targetId: a.me.id, facing: 0, mode: 'chase', cooldown: 0, specialIn: 0, specialsSeen: 3, lastSpecial: 'drop' });
  const guest = (x: number, y: number) => Object.assign(a.sim.addPlayer(`p${a.sim.state.players.length + 1}`), { x, y });
  return { ...a, king, guest };
}

it('starts showing specials within five seconds of opening combat, at full health', () => {
  const a = hall({ x: 19, y: 13 });
  delete a.king.specialIn;
  a.king.specialsSeen = 0;
  expect(only(a.step(5), 'kingSpecial').find(e => e.phase === 'warn')?.kind).toBe('roof');
  expect(a.king.hp).toBe(a.king.maxHp);
});

it('winds up an avalanche, hits only bodies in its path, and staggers at the wall', () => {
  const a = hall();
  const first = a.guest(19, 12.2);
  const side = a.guest(19, 16);
  expect(a.step(1/60)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'kingSpecial', kind: 'charge', phase: 'warn' })]));
  const start = a.king.x;
  expect(only(a.step(0.65), 'hit')).toHaveLength(0);
  expect(a.king.x).toBeCloseTo(start);
  const hits = only(a.step(2.1), 'hit');
  expect(hits.map(x => x.targetId).sort()).toEqual([a.me.id, first.id].sort());
  expect(side.hp).toBe(side.maxHp);
  expect(a.king.action).toBe('stagger');
  expect(a.king.staggerFor).toBeGreaterThanOrEqual(1.9);
  a.step(1);
  expect(a.king.action).toBe('stagger');
});

it('can dodge the locked avalanche heading and use a pillar to stop him', () => {
  const a = hall(undefined, true);
  a.step(0.53);
  a.step(2, t => ({ moveY: 1, dodge: t < 0.04 }));
  expect(a.me.hp).toBe(a.me.maxHp);
  expect(a.king.x).toBeLessThan(20);
  expect(a.king.action).toBe('stagger');
});


it('tracks one player from the air, locks the landing half a second before impact, and leaves a short shock and recovery', () => {
  const a = hall({ x: 19, y: 13 });
  a.king.lastSpecial = 'charge';
  const other = a.guest(19, 18);
  expect(a.step(1/60)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'kingSpecial', kind: 'drop', phase: 'warn' })]));
  expect(only(a.step(0.7, { moveX: 1 }), 'hit')).toHaveLength(0);
  const [shadow] = a.sim.state.shells;
  expect(shadow).toMatchObject({ kingDrop: a.king.id });
  const start = shadow.x;
  a.step(0.45, { moveX: 1 });
  expect(shadow.x).toBeGreaterThan(start + 0.5);
  while (shadow.left > 0.48) a.step(1/60);
  const locked = shadow.x;
  expect(only(a.step(0.28, { moveX: 1 }), 'hit')).toHaveLength(0);
  expect(shadow.x).toBe(locked);
  const impact = a.step(0.65, t => ({ moveX: 1, dodge: t < 0.04 }));
  expect(only(impact, 'ground')).toEqual([expect.objectContaining({ kind: 'shock', x: locked })]);
  expect(a.king.special?.phase).toBe('rest');
  expect(other.hp).toBe(other.maxHp);
  expect(a.me.hp).toBe(a.me.maxHp);
});

it('the drop hurts both players who stay in the shadow, but not someone outside it', () => {
  const a = hall({ x: 19, y: 13 });
  a.king.lastSpecial = 'charge';
  const near = a.guest(19, 14.45);
  const clear = a.guest(25, 18);
  const hp = [a.me.hp, near.hp];
  const hits = only(a.step(2.5), 'hit');
  expect([a.me.hp, near.hp]).not.toEqual(hp);
  expect(hits.map(e => e.targetId).sort()).toEqual([a.me.id, near.id].sort());
  expect(clear.hp).toBe(clear.maxHp);
});


it('the full-health roof gives warning, drops three spaced waves and leaves a safe aisle for the party', () => {
  const a = hall({ x: 9, y: 7 });
  a.king.specialsSeen = 0;
  const neighbor = a.guest(13, 7);
  const safe = a.guest(13, 9.2);
  expect(a.step(1/60)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'kingSpecial', kind: 'roof', phase: 'warn' })]));
  expect(only(a.step(0.69), 'hit')).toHaveLength(0);
  expect(a.sim.state.shells).toHaveLength(0);
  const waves = new Set<number>();
  const damage = only(a.step(3, {}, () => {
    for (const sh of a.sim.state.shells) {
      expect(sh.r).toBeLessThan(1.4);
      expect(Math.abs(sh.y - safe.y)).toBeGreaterThan(sh.r + safe.radius);
      waves.add(Math.round(sh.total * 10));
    }
  }), 'hit');
  expect(waves.size).toBe(3);
  expect(damage.map(h => h.targetId)).toEqual(expect.arrayContaining([a.me.id, neighbor.id]));
  expect(safe.hp).toBe(safe.maxHp);
  expect(a.king.special?.phase).toBe('rest');
});

it('a roof shadow leaves time to walk into a safe aisle', () => {
  const a = hall({ x: 9, y: 7 });
  a.king.specialsSeen = 0;
  a.step(0.86);
  expect(a.sim.state.shells.some(s => Math.hypot(s.x - a.me.x, s.y - a.me.y) < s.r && s.left > 0.7)).toBe(true);
  a.step(0.58, { moveY: 1 });
  a.step(2.5);
  expect(a.me.hp).toBe(a.me.maxHp);
});


it('chains travel out to the party, reel in their catches, and give a second cue before the pound', () => {
  const a = hall({ x: 19, y: 13 });
  Object.assign(a.king, { specialsSeen: 1, lastSpecial: 'roof' });
  const nearby = a.guest(16, 17);
  const far = a.guest(24, 13);
  expect(a.step(1/60)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'kingSpecial', kind: 'chains', phase: 'warn' })]));
  a.step(1);
  expect(a.king.special?.chains).toBeUndefined();
  a.step(0.08);
  expect(a.king.special?.chains?.map(c => c.target)).toEqual([a.me.id, nearby.id]);
  expect(a.king.special?.chains?.some(c => c.caught)).toBe(false);
  const flight = a.king.special!.chains![0].meet - CHAINS.windup;
  expect(flight).toBeGreaterThan(0.46);
  expect(flight).toBeLessThan(0.52);
  a.step(1.26);
  expect(a.me.x).toBeLessThan(16.3);
  expect(a.me.hp).toBe(a.me.maxHp);
  expect(nearby.y).toBeLessThan(16.2);
  expect(far.x).toBe(24);
  const hits = only(a.step(0.95), 'hit');
  expect(hits.map(h => h.targetId).sort()).toEqual([a.me.id, nearby.id].sort());
  expect(a.king.special?.phase).toBe('rest');
});

it('a roll avoids the throw, and a separate late roll escapes the pound', () => {
  const make = () => { const a = hall({ x: 19, y: 13 }); Object.assign(a.king, { specialsSeen: 1, lastSpecial: 'roof' }); return a; };
  const early = make();
  early.step(CHAINS.windup + 0.25);
  early.step(0.55, t => ({ moveY: 1, dodge: t < 0.04 }));
  early.step(1.7);
  expect(early.me.x).toBeCloseTo(19);
  expect(early.me.hp).toBe(early.me.maxHp);
  const late = make();
  late.step(CHAINS.reel + 0.18);
  expect(late.me.x).toBeLessThan(16.3);
  late.step(0.85, t => ({ moveX: 1, dodge: t < 0.04 }));
  expect(late.me.hp).toBe(late.me.maxHp);
});


it('stage two furnace breath sweeps the front, stops at a pillar and wears off before another attack', () => {
  const a = hall({ x: 17, y: 15.8 }, true);
  Object.assign(a.king, { stage: 2, specialsSeen: 3, lastSpecial: 'chains' });
  const open = a.guest(17, 12.3);
  const behind = a.guest(9, 13);
  const covered = a.guest(20.7, 13);
  const out = a.guest(23, 18);
  expect(a.step(1/60)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'kingSpecial', kind: 'breath', phase: 'warn' })]));
  expect(only(a.step(0.92), 'hit')).toHaveLength(0);
  const hits = only(a.step(2.13), 'hit');
  expect(hits.map(h => h.targetId).sort()).toEqual([a.me.id, open.id].sort());
  for (const p of [behind, covered, out]) expect(p.hp).toBe(p.maxHp);
  expect(a.king.special?.phase).toBe('rest');
  a.step(0.69);
  expect(a.king.special?.phase).toBe('rest');
});

it('the furnace windup gives time to sidestep behind the planted king', () => {
  const a = hall({ x: 15.2, y: 13 });
  Object.assign(a.king, { stage: 2, specialsSeen: 3, lastSpecial: 'chains' });
  a.step(0.48, { moveY: 1 });
  a.step(1.3, { moveX: -1 });
  a.step(1.45);
  expect(a.me.hp).toBe(a.me.maxHp);
});
