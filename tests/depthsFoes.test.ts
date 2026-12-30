/** Those who dwell in Dongs Depths: that they are all known to the game, and that no two of them fight alike. */
import { describe, expect, it } from 'vitest';
import { PURSE, SPOILS } from '../src/sim/data/coins';
import { ENEMIES } from '../src/sim/data/enemies';
import { strike, untouchable } from '../src/sim/combat';
import { FOE_XP } from '../src/sim/data/xp';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { NO_INPUT, type EnemyTypeId } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena, count, only } from './arena';
import { broken } from './invariants';

const REGULAR = ['deepminer', 'magmahound', 'crystalcrawler', 'furnaceguard', 'sentinelstone'] as EnemyTypeId[];
const BOSSES = ['minerboss', 'kingdong'] as EnemyTypeId[];

describe('the seven of Dongs Depths', () => {
  it('are each defined, and worth something', () => {
    for (const id of [...REGULAR, ...BOSSES]) {
      expect(ENEMIES[id]?.id, id).toBe(id);
      expect(FOE_XP[id], id).toBeGreaterThan(0);
      expect(PURSE[id], id).toBeGreaterThan(0);
      expect(SPOILS[id], id).toBeGreaterThan(0);
    }
    expect(BOSSES.map((id) => ENEMIES[id].boss)).toEqual([true, true]);
    expect(REGULAR.some((id) => ENEMIES[id].boss)).toBe(false);
  });

  it('each go about it in their own way', () => {
    const ways = [...REGULAR, ...BOSSES].map((id) => ENEMIES[id].style);
    expect(new Set(ways).size).toBe(ways.length);
  });

  it('stand where the level puts them, in a game that runs', () => {
    const sim = new Simulation(buildDongsDepths(5), 5, 'knight', 2);
    sim.addPlayer('p1');
    for (const id of [...REGULAR, ...BOSSES]) expect(sim.state.enemies.some((e) => e.type === id), id).toBe(true);
    for (let i = 0; i < 120; i++) expect(broken(sim, sim.step({ p1: NO_INPUT }))).toBeNull();
  });
});

/** Its next move decided, and made at once. */
const make = (s: ReturnType<typeof arena>, move: number) => {
  Object.assign(s.foes[0], { action: 'attack', actionTime: 0, move, struck: [], targetId: s.me.id, mode: 'chase', cooldown: 9, trick: 9 });
};
const POUNCE = 1;

describe('a magma hound', () => {
  const den = (x: number, y: number) => arena({ foes: [['magmahound', x, y]], at: { x: 18, y: 15 } });

  it('leaves the ground burning where it comes down, a moment before it bites', () => {
    const s = den(18, 11);
    make(s, POUNCE);
    const events = s.step(1.1);
    const [laid] = only(events, 'ground');
    expect(laid).toMatchObject({ kind: 'cinders' });
    const [h] = s.sim.state.hazards;
    expect(h).toMatchObject({ kind: 'cinders', by: s.foes[0].id });
    s.sim.state.enemies = s.sim.state.enemies.filter((e) => e !== s.foes[0]);
    Object.assign(s.me, { x: h.x, y: h.y, hp: s.me.maxHp });
    s.step(1);
    const burnt = s.me.maxHp - s.me.hp;
    expect(burnt).toBeGreaterThan(0);
    expect(burnt, 'it singes, and gives time to step off').toBeLessThan(25);
    s.step(4);
    expect(s.sim.state.hazards).toEqual([]);
  });

  it('lopes round out of reach between one spring and the next', () => {
    const s = den(18, 10);
    make(s, POUNCE);
    s.step(2.5);
    s.foes[0].trick = 9;
    s.foes[0].cooldown = 9;
    s.step(1);
    const gaps: number[] = [];
    const turns: number[] = [];
    s.step(3, {}, () => {
      const [e] = s.foes;
      e.cooldown = e.trick = 9;
      gaps.push(Math.hypot(e.x - s.me.x, e.y - s.me.y));
      turns.push(Math.atan2(e.y - s.me.y, e.x - s.me.x));
    });
    expect(Math.min(...gaps)).toBeGreaterThan(2);
    expect(Math.max(...gaps)).toBeLessThan(6);
    expect(new Set(turns.map((a) => Math.round(a * 2))).size, 'it gets round').toBeGreaterThan(5);
  });

  it('springs of its own accord at someone in the open', () => {
    const s = den(18, 10);
    expect(count(s.step(10), 'ground')).toBeGreaterThan(1);
  });
});

describe('dangerous ground', () => {
  const lay = (s: ReturnType<typeof arena>, more: object) =>
    s.sim.state.hazards.push({ id: s.sim.state.nextId++, kind: 'cinders', by: -1, x: 18, y: 13, toX: 18, toY: 13, r: 1, grows: 0, warn: 0, left: 3, total: 3, damage: 5, struck: [], ...more });

  it('hurts nobody before its time, nor its own side', () => {
    const s = arena({ foes: [['skeleton', 18.2, 13.9]], still: true });
    lay(s, { warn: 1 });
    expect(count(s.step(0.9), 'hit')).toBe(0);
    const hits = only(s.step(1), 'hit');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.targetId === s.me.id)).toBe(true);
  });

  it('of a line catches whoever stands along it and not beside it', () => {
    const s = arena({});
    const friend = s.sim.addPlayer('p2');
    Object.assign(s.me, { x: 18, y: 13 });
    Object.assign(friend, { x: 18, y: 15 });
    lay(s, { kind: 'fissure', x: 12, toX: 24, r: 0.5 });
    const hits = only(s.step(0.3), 'hit');
    expect(new Set(hits.map((h) => h.targetId))).toEqual(new Set([s.me.id]));
  });

  const ring = { kind: 'shock', x: 18, y: 7, toX: 18, toY: 7, r: 0.5, grows: 7, left: 1.4, total: 1.4, damage: 18 };
  it('of a ring passes each of them once as it spreads', () => {
    const s = arena({});
    const friend = s.sim.addPlayer('p2');
    Object.assign(friend, { x: 20, y: 9 });
    lay(s, ring);
    const hits = only(s.step(2), 'hit');
    expect(hits.map((h) => h.targetId).sort()).toEqual([s.me.id, friend.id].sort());
  });

  it('of a ring can be rolled through, and breaks on a pillar', () => {
    const rolled = arena({ at: { x: 18, y: 12 } });
    lay(rolled, ring);
    let done = false;
    const hits = rolled.step(2, () => {
      const [h] = rolled.sim.state.hazards;
      const near = !!h && Math.hypot(rolled.me.x - h.x, rolled.me.y - h.y) - h.r < 1.5;
      const now = near && !done;
      if (now) done = true;
      return { dodge: now, moveY: now ? -1 : 0 };
    });
    expect(count(hits, 'hit')).toBe(0);
    const behind = arena({ at: { x: 18, y: 13 }, build: (b) => b.prop('pillar', 18, 11) });
    lay(behind, ring);
    expect(count(behind.step(2), 'hit')).toBe(0);
  });

  it('is still, for those looking on at an entrance', () => {
    const s = arena({ role: 'lair', at: { x: 18, y: 15 }, foes: [['warlord', 18, 8]] });
    s.step(0.1);
    lay(s, { y: 15, toY: 15 });
    expect(count(s.step(1.5), 'hit')).toBe(0);
  });
});

describe('a deep miner', () => {
  const LOB = 1;
  it('lobs a charge that comes down where you were going, with time to get clear', () => {
    const s = arena({ foes: [['deepminer', 18, 8]], at: { x: 18, y: 14 } });
    make(s, LOB);
    s.step(0.7);
    const [shell] = s.sim.state.shells;
    expect(shell).toMatchObject({ body: false });
    expect(Math.hypot(shell.x - s.me.x, shell.y - s.me.y)).toBeLessThan(0.6);
    expect(shell.left).toBeGreaterThan(0.7);
    s.foes[0].hp = s.foes[0].maxHp;
    const stood = s.step(1.2);
    expect(count(stood, 'slam')).toBe(1);
    expect(s.me.hp).toBeLessThan(s.me.maxHp);
    expect(s.me.maxHp - s.me.hp, 'less than a cannonball').toBeLessThan(20);

    const w = arena({ foes: [['deepminer', 18, 8]], at: { x: 18, y: 14 } });
    make(w, LOB);
    w.step(0.7);
    w.sim.state.enemies = w.sim.state.enemies.filter((e) => e !== w.foes[0]);
    w.step(1.2, { moveX: 1 });
    expect(w.me.hp, 'walked out of it').toBe(w.me.maxHp);
  });

  it('does so of its own accord to someone who keeps away, and gives ground after', () => {
    const s = arena({ foes: [['deepminer', 18, 8]], at: { x: 18, y: 14 } });
    let lobs = 0;
    for (let i = 0; i < 20 * 60; i++) {
      const before = s.sim.state.shells.length;
      s.me.hp = s.me.maxHp;
      if (Math.hypot(s.foes[0].x - s.me.x, s.foes[0].y - s.me.y) < 3) Object.assign(s.me, { x: 18, y: s.foes[0].y < 13 ? 18 : 7.5 });
      s.step(1 / 60);
      if (s.sim.state.shells.length > before) lobs++;
    }
    expect(lobs).toBeGreaterThan(1);
  });
});

describe('a crystal crawler', () => {
  it('spits a fan of shards with room to stand between', () => {
    const s = arena({ foes: [['crystalcrawler', 18, 7]], at: { x: 18, y: 13 } });
    make(s, 0);
    const [shot] = only(s.step(0.75), 'shot');
    expect(shot.actorId).toBe(s.foes[0].id);
    const dirs = s.sim.state.bolts.map((b) => Math.atan2(b.vy, b.vx)).sort();
    expect(dirs).toHaveLength(3);
    expect(dirs[1] - dirs[0]).toBeGreaterThan(0.2);
  });

  it('goes to ground when crowded, cannot be hurt there, and comes up at a distance', () => {
    const s = arena({ foes: [['crystalcrawler', 18, 9]], at: { x: 18, y: 10.4 } });
    const [e] = s.foes;
    Object.assign(e, { targetId: s.me.id, mode: 'chase', cooldown: 1 });
    const events = s.step(0.5);
    expect(count(events, 'vanished')).toBe(1);
    expect([e.action, untouchable(e)]).toEqual(['vanish', true]);
    const up = s.step(1.2);
    expect(only(up, 'rise')[0]).toMatchObject({ actorId: e.id });
    expect(Math.hypot(e.x - s.me.x, e.y - s.me.y)).toBeGreaterThan(3);
    expect(count(s.step(4), 'shot')).toBeGreaterThan(0);
  });

  it('does not stay down when there is nobody left to hide from', () => {
    const s = arena({ foes: [['crystalcrawler', 18, 9]], at: { x: 18, y: 30 } });
    Object.assign(s.foes[0], { action: 'vanish', actionTime: 0 });
    s.step(4);
    expect(s.foes[0].action).toBe('idle');
  });
});

describe('a furnace guard', () => {
  const VENT = 1;
  it('has substantially more health and shorter attack cycles without losing its tells', () => {
    const guard = ENEMIES.furnaceguard;
    const s = arena({ foes: [['furnaceguard', 18, 8]] });
    expect(s.foes[0].maxHp).toBeGreaterThanOrEqual(230);
    for (const [move, maxWindup, maxCycle] of [[guard.attack, 0.65, 1.55], [guard.moves![VENT], 0.75, 2.12]] as const) {
      expect(move.windup).toBeGreaterThanOrEqual(0.55);
      expect(move.windup).toBeLessThanOrEqual(maxWindup);
      expect(move.windup + move.active + move.recovery).toBeLessThanOrEqual(maxCycle);
    }
    expect(guard.cooldown[1]).toBeLessThanOrEqual(1.15);
  });
  it('opens its door and sends a line of fire along the floor', () => {
    const s = arena({ foes: [['furnaceguard', 18, 8]], at: { x: 18, y: 12 } });
    make(s, VENT);
    s.step(1);
    const [h] = s.sim.state.hazards;
    expect(h.kind).toBe('fissure');
    expect(Math.hypot(h.toX - h.x, h.toY - h.y)).toBeGreaterThan(4);
    s.step(1);
    expect(s.me.hp).toBeLessThan(s.me.maxHp);
  });

  it('has no armour while the door stands open', () => {
    const blow = (at: number) => {
      const s = arena({ foes: [['furnaceguard', 18, 8]], at: { x: 18, y: 9.4 } });
      make(s, VENT);
      Object.assign(s.foes[0], { actionTime: at, facing: Math.PI / 2 });
      strike(s.me, s.foes[0], []);
      return s.foes[0].maxHp - s.foes[0].hp;
    };
    const { windup, active } = ENEMIES.furnaceguard.moves![VENT];
    expect(blow(windup + active + 0.1)).toBeGreaterThan(blow(0.1) * 1.7);
  });

  it('comes after someone who keeps their distance, venting as it does', () => {
    const s = arena({ foes: [['furnaceguard', 10, 9]], at: { x: 10, y: 15 } });
    let vents = 0;
    let furthest = 0;
    let at = { x: 10, y: 15 };
    for (let i = 0; i < 25 * 60; i++) {
      s.me.hp = s.me.maxHp;
      // Whenever it closes up, off to the other end of the room.
      if (Math.hypot(s.foes[0].x - at.x, s.foes[0].y - at.y) < 4) at = at.x < 18 ? { x: 24, y: 16 } : { x: 10, y: 15 };
      Object.assign(s.me, { ...at, kx: 0, ky: 0 });
      vents += only(s.step(1 / 60), 'ground').length;
      furthest = Math.max(furthest, Math.hypot(s.foes[0].x - 10, s.foes[0].y - 9));
    }
    expect(vents).toBeGreaterThan(1);
    expect(furthest, 'well away from where it was put').toBeGreaterThan(10);
  });
});

describe('a stone sentinel', () => {
  it('is a statue to anyone at a distance, whatever goes on about it', () => {
    const s = arena({ foes: [['sentinelstone', 10, 8], ['skeleton', 13, 8]], at: { x: 16, y: 11 } });
    s.step(4);
    expect(s.foes[1].targetId).toBe(s.me.id);
    expect(s.foes[0]).toMatchObject({ targetId: null, x: 10, y: 8, action: 'idle' });
  });

  it('wakes for someone close, even behind it, and for a blow', () => {
    const near = arena({ foes: [['sentinelstone', 18, 12]], at: { x: 18, y: 9.5 } });
    near.step(0.2);
    expect(near.foes[0].targetId).toBe(near.me.id);
    const shot = arena({ foes: [['sentinelstone', 10, 8]], at: { x: 18, y: 8 } });
    strike(shot.me, shot.foes[0], []);
    shot.step(1.5);
    expect(shot.foes[0].x).toBeGreaterThan(10.3);
  });

  it('sends a ring out from where its fists come down', () => {
    const s = arena({ foes: [['sentinelstone', 18, 9]], at: { x: 18, y: 13.6 } });
    make(s, 0);
    const events = s.step(1.2);
    expect(only(events, 'ground')[0]).toMatchObject({ kind: 'shock' });
    expect(count(events, 'slam')).toBe(1);
  });
});
