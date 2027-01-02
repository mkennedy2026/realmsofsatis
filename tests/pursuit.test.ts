/** Once roused, a foe comes after you wherever you can be got to. Until then it keeps to its place. */
import { describe, expect, it } from 'vitest';
import { hidden } from '../src/sim/combat';
import { ENEMIES } from '../src/sim/data/enemies';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { LEVELS } from '../src/sim/dungeon/levels';
import { updateOpenings } from '../src/sim/loot';
import { dist } from '../src/sim/math';
import { NO_INPUT, type EnemyState, type EnemyTypeId, type PlayerState, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { broken } from './invariants';

type Placed = [type: EnemyTypeId, x: number, y: number, more?: { wave?: number }];

/**
 * A room, and another to the east and below it, joined by a passage with a corner in it.
 * `bars` and `gate` stand across the passage where it leaves the first room.
 */
function bent(foes: Placed[], { barrier, pool = false }: { barrier?: 'bars' | 'gate'; pool?: boolean } = {}) {
  const b = new DungeonBuilder(48, 40);
  const home = b.room('Home', 4, 4, 17, 15);
  b.room('Far', 26, 24, 41, 35);
  b.carve(18, 8, 33, 10);
  b.carve(31, 8, 33, 23);
  if (pool) b.water(4, 4, 8, 8);
  if (barrier) b.barrier(barrier, 18, 8, 18, 10, home);
  for (let i = 0; i < 4; i++) b.playerSpawn(32 + i, 33);
  for (const [type, x, y, more] of foes) b.enemy(type, x, y, home, 0, more);
  return { dungeon: b.build(), home };
}

function start(foes: Placed[], at: { x: number; y: number }, options: Parameters<typeof bent>[1] = {}, party = 1) {
  const { dungeon, home } = bent(foes, options);
  const sim = new Simulation(dungeon, 5);
  const players = Array.from({ length: party }, (_, i) => Object.assign(sim.addPlayer(`p${i}`, 'knight'), at, { hp: 9999, maxHp: 9999 }));
  const hosts = [...sim.state.enemies];
  const step = (seconds: number, watch: () => void = () => {}) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const now = sim.step(Object.fromEntries(players.map((p) => [p.playerId, NO_INPUT])));
      const problem = broken(sim, now);
      if (problem && !/health|foes standing|all foes dead/.test(problem)) throw new Error(problem);
      for (const p of players) if (p.action !== 'dead') p.hp = p.maxHp;
      events.push(...now);
      watch();
    }
    return events;
  };
  return { sim, players, me: players[0], foes: hosts, home, step };
}

const rouse = (e: EnemyState, p: PlayerState) => Object.assign(e, { targetId: p.id, mode: 'chase' });
const slay = (a: PlayerState | EnemyState) => Object.assign(a, { hp: 0, action: 'dead', actionTime: 0, moving: false });
const inHome = (a: { x: number; y: number }) => a.x < 18 && a.y < 16;
const HERE = { x: 12, y: 9 };
const FAR = { x: 36, y: 31 };

describe('pursuit', () => {
  const kinds: EnemyTypeId[] = ['skeleton', 'bandit', 'armored', 'sentinelstone', 'furnaceguard', 'magmahound', 'deepminer', 'mimic', 'sailor'];
  it.each(kinds)('a roused %s comes round the corners after you, however long you are out of sight', (type) => {
    const run = start([[type, 10, 9]], FAR);
    const [e] = run.foes;
    e.action = 'idle';
    rouse(e, run.me);
    run.step(30);
    expect(e.targetId).toBe(run.me.id);
    expect(dist(e.x, e.y, run.me.x, run.me.y)).toBeLessThan(7);
  });

  it.each(['crossbow', 'crystalcrawler'] as const)('a roused %s comes until it can shoot you', (type) => {
    const run = start([[type, 10, 9]], FAR);
    rouse(run.foes[0], run.me);
    const events = run.step(30);
    expect(inHome(run.foes[0])).toBe(false);
    expect(events.some((ev) => ev.type === 'shot' && ev.actorId === run.foes[0].id)).toBe(true);
  });

  it('a knight who saw you does not stop at his post, nor at his door', () => {
    const run = start([['armored', 10, 9]], HERE);
    run.step(0.5);
    expect(run.foes[0].targetId).toBe(run.me.id);
    Object.assign(run.me, FAR);
    run.step(30);
    expect(dist(run.foes[0].x, run.foes[0].y, run.me.x, run.me.y)).toBeLessThan(4);
  });

  it('a lurker follows you from the water as far as it takes', () => {
    const run = start([['sailor', 5, 5], ['sailor', 7, 5]], FAR, { pool: true });
    for (const e of run.foes) {
      e.action = 'idle';
      rouse(e, run.me);
    }
    run.step(35);
    for (const e of run.foes) {
      expect(hidden(e)).toBe(false);
      expect(inHome(e)).toBe(false);
    }
  });

  it('times its crossing of a swinging blade rather than walking into the sweep', () => {
    const b = new DungeonBuilder(24, 30);
    const home = b.room('Home', 6, 3, 14, 11);
    b.carve(8, 12, 11, 17);
    b.room('Far', 6, 18, 14, 26);
    b.blade(8.1, 11.9, 15, 0.6);
    b.enemy('sailor', 9.5, 9.5, home);
    b.playerSpawn(9.5, 24.5);
    const sim = new Simulation(b.build(), 3);
    const me = sim.addPlayer('p1', 'knight');
    const [e] = sim.state.enemies;
    e.action = 'idle';
    rouse(e, me);

    for (let t = 0; t < 6 * 60; t++) sim.step({ p1: NO_INPUT });

    expect(e.y).toBeGreaterThan(18);
    expect(e.hp).toBe(e.maxHp);
  });

  it('leaves alone those who have not noticed anyone', () => {
    const run = start([['skeleton', 10, 9], ['sailor', 5, 5]], FAR, { pool: true });
    run.step(10);
    expect(run.foes.map((e) => e.targetId)).toEqual([null, null]);
    expect([run.foes[0].x, run.foes[0].y]).toEqual([10, 9]);
    expect(run.foes[1].action).toBe('sunk');
  });

  it.each(['gate', 'bars'] as const)('is stopped by a shut %s, waits, and comes on when it opens', (barrier) => {
    const run = start([['skeleton', 10, 9]], FAR, { barrier });
    const [e] = run.foes;
    if (barrier === 'bars') {
      run.sim.state.rooms[run.home].locked = true;
      // Kept shut for the test: with nobody inside they would go up at once.
      run.sim.map.setOpenings([18 + 8 * 48, 18 + 9 * 48, 18 + 10 * 48], []);
      (run.sim.state.rooms[run.home] as { locked: boolean }).locked = false;
    }
    rouse(e, run.me);
    run.step(10);
    expect(e.x).toBeLessThan(18);
    expect(e.targetId).toBe(run.me.id);
    expect(e.moving).toBe(false);
    run.sim.state.opened.push(...run.sim.dungeon.barriers.map((b) => b.id));
    updateOpenings(run.sim.state, run.sim.map);
    run.step(20);
    expect(dist(e.x, e.y, run.me.x, run.me.y)).toBeLessThan(5);
  });

  it('goes on to another of the party when the one it was after dies, though it cannot see them', () => {
    const run = start([['skeleton', 10, 9]], HERE, {}, 2);
    const [a, b] = run.players;
    Object.assign(b, FAR);
    rouse(run.foes[0], a);
    run.step(1);
    slay(a);
    run.step(30);
    expect(run.foes[0].targetId).toBe(b.id);
    expect(dist(run.foes[0].x, run.foes[0].y, b.x, b.y)).toBeLessThan(5);
  });

  it('keeps pursuing its quarry without crossing the open party entrance', () => {
    const run = start([['skeleton', 10, 9], ['skeleton', 12, 12]], HERE, { barrier: 'bars' }, 2);
    const outside = run.players[1];
    Object.assign(outside, FAR);
    for (const e of run.foes) rouse(e, outside);
    let furthest = 0;
    run.step(10, () => { furthest = Math.max(furthest, ...run.foes.map((e) => e.x + e.radius)); });
    expect(run.sim.state.rooms[run.home]).toMatchObject({ locked: true, admitting: true });
    expect(run.sim.map.isOpen(18, 9)).toBe(true);
    expect(furthest).toBeLessThanOrEqual(18 + 1e-6);
    expect(run.foes.map((e) => e.targetId)).toEqual([outside.id, outside.id]);
  });

  it('does not let knockback send a boss through the open party entrance', () => {
    const run = start([['warlord', 12, 9]], HERE, { barrier: 'bars' }, 2);
    Object.assign(run.players[1], FAR);
    run.step(0.1);
    const [boss] = run.foes;
    expect(run.sim.state.rooms[run.home]).toMatchObject({ locked: true, admitting: true });
    expect(run.sim.map.isOpen(18, 9)).toBe(true);
    Object.assign(boss, { x: 18 - boss.radius, y: 9.5, kx: 30 });
    let furthest = 0;
    const events = run.step(1, () => { furthest = Math.max(furthest, boss.x + boss.radius); });
    expect(furthest).toBeLessThanOrEqual(18 + 1e-6);
    expect(run.sim.state.rooms[run.home]).toMatchObject({ locked: true, admitting: true, cleared: false });
    expect(events.some((ev) => ev.type === 'unlocked')).toBe(false);
  });
});

describe('a crawler far from home', () => {
  it('cannot surface outside an entrance raised for the party', () => {
    const run = start([['crystalcrawler', 12, 9]], HERE, { barrier: 'bars' }, 2);
    const [, outside] = run.players;
    Object.assign(outside, { x: 25, y: 9.5 });
    run.step(0.1);
    expect(run.sim.state.rooms[run.home]).toMatchObject({ locked: true, admitting: true });
    const [e] = run.foes;
    rouse(e, outside);
    Object.assign(e, { x: 17, y: 9.5, action: 'vanish', actionTime: 0.9 });
    const rise = run.step(1 / 60).find((ev) => ev.type === 'rise' && ev.actorId === e.id);
    expect(rise).toMatchObject({ x: e.x, y: e.y });
    expect(inHome(e)).toBe(true);
  });

  it('goes to ground and comes up somewhere else near its quarry', () => {
    const run = start([['crystalcrawler', 10, 9]], FAR);
    const [e] = run.foes;
    Object.assign(e, { x: 34, y: 31, action: 'idle', trick: 0 });
    rouse(e, run.me);
    run.step(0.1);
    expect(e.action).toBe('vanish');
    run.step(1);
    expect(e.action).toBe('rise');
    expect(dist(e.x, e.y, run.me.x, run.me.y)).toBeGreaterThan(3.5);
  });
});

describe('bars and a chase', () => {
  it('keep the entrance open but guard the room if the last entrant dies during admission', () => {
    const run = start([['skeleton', 10, 9]], HERE, { barrier: 'bars' }, 2);
    const [a, b] = run.players;
    Object.assign(b, FAR);
    run.step(1);
    expect(run.sim.state.rooms[run.home].locked).toBe(true);
    slay(a);
    run.step(30);
    expect(run.sim.state.rooms[run.home]).toMatchObject({ locked: true, admitting: true, cleared: false });
    expect(run.sim.map.isOpen(18, 9)).toBe(true);
    expect(inHome(run.foes[0])).toBe(true);
  });

  it('do not wait on the first wave to die before the second comes, if the first is shut out', () => {
    const run = start([['skeleton', 14, 9], ['skeleton', 14, 12], ['skeleton', 6, 5, { wave: 2 }], ['skeleton', 6, 14, { wave: 2 }]], HERE, { barrier: 'bars' });
    const [first, other, ...second] = run.foes;
    // The first two were drawn away by someone now dead, before the bars came down again.
    for (const e of [first, other]) Object.assign(e, { x: 32, y: 20, action: 'idle' });
    for (const e of [first, other]) rouse(e, run.me);
    run.step(5);
    expect(run.sim.state.rooms[run.home].locked).toBe(true);
    expect(second.every((e) => e.action !== 'sunk')).toBe(true);
    for (const e of second) slay(e);
    run.step(0.2);
    expect(run.sim.state.rooms[run.home].locked).toBe(false);
  });
});

describe('boss entrances', () => {
  it('are safe from whatever followed you in', () => {
    const run = start([['warlord', 10, 9]], FAR);
    run.sim.state.enemies.push({ ...structuredClone(run.foes[0]), id: 900, type: 'skeleton', roomId: 1, x: 20, y: 9, radius: 0.3, targetId: run.me.id, mode: 'chase', cooldown: 0 });
    Object.assign(run.me, { x: 16, y: 9 });
    let hurtDuringIntro = 0;
    run.step(6, () => {
      if (run.foes[0].intro > 0 && run.me.cover !== 0) hurtDuringIntro++;
    });
    expect(run.foes[0].intro).toBe(0);
    expect(hurtDuringIntro).toBe(0);
  });
});

describe('on the real levels', () => {
  /** Puts one roused foe in another room's ground and sees that it arrives, with every door open. */
  for (const level of [1, 2]) {
    it(`level ${level}: a roused foe walks from any room to the next but one without sticking`, () => {
      const stuck: string[] = [];
      let tried = 0;
      for (const seed of [1, 2, 3]) {
        const sim = new Simulation(LEVELS[level - 1].build!(seed), seed, 'knight', level);
        const me = sim.addPlayer('p1', 'knight');
        const s = sim.state;
        s.opened.push(...sim.dungeon.barriers.map((b) => b.id));
        updateOpenings(s, sim.map);
        const all = [...s.enemies];
        const foes = all.filter((e) => !ENEMIES[e.type].boss && ENEMIES[e.type].style !== 'thief');
        for (let i = 0; i < foes.length; i += 4) {
          const e = structuredClone(foes[i]);
          // Someone else's home, not far off: where the quarry stands.
          const other = foes
            .filter((o) => o.roomId !== e.roomId && dist(o.x, o.y, e.x, e.y) > 14 && dist(o.x, o.y, e.x, e.y) < 30)
            .find((o) => sim.map.isFree(o.homeX, o.homeY, me.radius));
          if (!other) continue;
          s.enemies = [e];
          s.hazards = [];
          Object.assign(e, { action: 'idle', wave: 0, mode: 'chase', targetId: me.id, cooldown: 1e9, trick: 1e9 });
          Object.assign(me, { x: other.homeX, y: other.homeY, hp: 1e6, maxHp: 1e6 });
          tried++;
          let there = false;
          for (let t = 0; t < 150 * 60 && !there; t++) {
            Object.assign(me, { x: other.homeX, y: other.homeY, hp: 1e6, kx: 0, ky: 0 });
            sim.step({ p1: NO_INPUT });
            e.cooldown = e.trick = 1e9;
            // Near enough to fight: archers stop further off than swordsmen.
            there = dist(e.x, e.y, me.x, me.y) < 9 && sim.map.lineOfSight(e.x, e.y, me.x, me.y);
          }
          if (!there) stuck.push(`seed ${seed} ${e.type} at ${e.x.toFixed(2)},${e.y.toFixed(2)} from ${e.homeX},${e.homeY} to ${me.x},${me.y}`);
        }
      }
      expect(tried).toBeGreaterThan(10);
      expect(stuck).toEqual([]);
    }, 120_000);
  }
});
