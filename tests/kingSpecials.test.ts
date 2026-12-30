import { expect, it } from 'vitest';
import { arena, only } from './arena';

function hall(at = { x: 23, y: 13 }, pillar = false) {
  const a = arena({ foes: [['kingdong', 13, 13]], at, build: b => { if (pillar) b.prop('pillar', 20, 13); } });
  const [king] = a.foes;
  a.sim.state.rooms[a.room].introduced = true;
  Object.assign(king, { action: 'idle', intro: 0, targetId: a.me.id, facing: 0, mode: 'chase', cooldown: 0, specialIn: 0, lastSpecial: 'drop' });
  const guest = (x: number, y: number) => Object.assign(a.sim.addPlayer(`p${a.sim.state.players.length + 1}`), { x, y });
  return { ...a, king, guest };
}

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
