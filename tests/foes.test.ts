/** How each kind of foe goes about it, and the rooms that lock with them inside. */
import { describe, expect, it } from 'vitest';
import { RISE_TIME } from '../src/sim/ai';
import { hidden } from '../src/sim/combat';
import { ENEMIES } from '../src/sim/data/enemies';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import type { Dungeon } from '../src/sim/dungeon/types';
import { leaveSpoils } from '../src/sim/gear';
import { dist } from '../src/sim/math';
import { NO_INPUT, type EnemyState, type EnemyTypeId, type PlayerInput, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { broken } from './invariants';

type Placed = [type: EnemyTypeId, x: number, y: number, more?: { wave?: number; beat?: { x: number; y: number }[] }];

/** Two bare rooms, one above the other, with a passage between them. The upper one is 24 by 14, and locks if asked to. */
function twoRooms(foes: Placed[], { locks = false, pool = false, facing = Math.PI / 2 } = {}): Dungeon {
  const b = new DungeonBuilder(40, 44);
  const lower = b.room('Below', 10, 28, 29, 37);
  const upper = b.room('Above', 8, 6, 31, 19);
  b.carve(18, 20, 21, 27);
  if (pool) b.water(8, 6, 14, 12);
  if (locks) b.barrier('bars', 18, 20, 21, 20, upper);
  for (let i = 0; i < 4; i++) b.playerSpawn(18 + i, 34);
  for (const [type, x, y, more] of foes) b.enemy(type, x, y, upper, facing, more);
  b.enemy('skeleton', 11, 36, lower, 0); // so that the game is not won by emptying the other room
  return b.build();
}

function start(foes: Placed[], at: { x: number; y: number }, options = {}) {
  const sim = new Simulation(twoRooms(foes, options), 5);
  const me = sim.addPlayer('p1', 'knight');
  Object.assign(me, at, { hp: 9999, maxHp: 9999 });
  const others = sim.state.enemies.filter((e) => e.roomId === 1);
  const step = (seconds: number, input: Partial<PlayerInput> | ((t: number) => Partial<PlayerInput>) = {}, watch: () => void = () => {}) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const now = sim.step({ p1: { ...NO_INPUT, ...(typeof input === 'function' ? input(i / 60) : input) } });
      const problem = broken(sim, now);
      if (problem && !/health/.test(problem)) throw new Error(problem);
      me.hp = me.maxHp;
      events.push(...now);
      watch();
    }
    return events;
  };
  return { sim, me, foes: others, step };
}
const has = (events: SimEvent[], type: SimEvent['type']) => events.filter((e) => e.type === type).length;

describe('noticing', () => {
  it('goes by sight, and less behind the back', () => {
    const ahead = start([['bandit', 20, 9]], { x: 20, y: 15 });
    ahead.step(0.5);
    expect(ahead.foes[0].targetId).toBe(ahead.me.id);
    const behind = start([['bandit', 20, 9]], { x: 20, y: 15 }, { facing: -Math.PI / 2 });
    behind.step(0.5);
    expect(behind.foes[0].targetId).toBeNull();
    Object.assign(behind.me, { y: 12.5 });
    behind.step(0.5);
    expect(behind.foes[0].targetId).toBe(behind.me.id);
  });

  it('spreads by a shout, but only to those near by', () => {
    const { foes, me, step } = start([['skeleton', 20, 9], ['skeleton', 25, 9], ['skeleton', 9.5, 18]], { x: 20, y: 15 }, { facing: Math.PI / 2 });
    foes[1].facing = foes[2].facing = -Math.PI / 2;
    step(0.2);
    expect(foes[1].targetId).toBe(me.id);
    expect(foes[2].targetId).toBeNull();
  });

  it('gives a moment before anyone moves', () => {
    const { foes, step } = start([['bandit', 20, 9]], { x: 20, y: 15 });
    step(0.1);
    expect(foes[0].mode).toBe('startle');
    expect(foes[0].y).toBe(9);
  });

  it('lets a patrol walk its beat until then', () => {
    const beat = [{ x: 12, y: 9 }, { x: 27, y: 9 }];
    const { foes, step } = start([['armored', 12, 9, { beat }]], { x: 20, y: 34 });
    let furthest = 0;
    step(30, {}, () => (furthest = Math.max(furthest, foes[0].x)));
    expect(furthest).toBeGreaterThan(20);
    expect(foes[0].targetId).toBeNull();
  });
});

describe('foes in a room', () => {
  it('do not follow you out of it, and are waiting when you come back', () => {
    const kinds: Placed[] = [['skeleton', 14, 10], ['bandit', 20, 10], ['armored', 26, 10], ['crossbow', 23, 8]];
    const { sim, foes, me, step } = start(kinds, { x: 20, y: 16 });
    step(1);
    expect(foes.every((e) => e.targetId === me.id)).toBe(true);
    Object.assign(me, { x: 20, y: 33 });
    step(5);
    for (const e of foes) expect(e.y, e.type).toBeLessThan(21);
    // Down the passage, in plain sight, they still stay where they are.
    Object.assign(me, { x: 20, y: 24.5 });
    step(3);
    for (const e of foes) expect(e.y, e.type).toBeLessThan(21);
    Object.assign(me, { x: 20, y: 15 });
    step(3);
    expect(foes.some((e) => dist(e.x, e.y, me.x, me.y) < 3)).toBe(true);
    expect(sim.state.phase).toBe('playing');
  });

  it('come after whoever has hurt them, for a while', () => {
    const { foes, step } = start([['bandit', 20, 17]], { x: 20, y: 25 });
    step(1);
    expect(foes[0].y).toBeLessThan(20.5);
    foes[0].grudge = 6;
    let furthest = 0;
    step(2.5, {}, () => (furthest = Math.max(furthest, foes[0].y)));
    expect(furthest).toBeGreaterThan(21.5);
  });
});

describe('each its own way', () => {
  it('skeletons get round you instead of queueing up', () => {
    const { foes, me, step } = start([['skeleton', 17, 9], ['skeleton', 20, 8], ['skeleton', 23, 9]], { x: 20, y: 14 });
    let widest = 0;
    step(8, {}, () => {
      if (foes.some((e) => dist(e.x, e.y, me.x, me.y) > 3.4)) return;
      const round = foes.map((e) => Math.atan2(e.y - me.y, e.x - me.x)).sort((a, b) => a - b);
      const gaps = round.map((a, i) => (i ? a - round[i - 1] : a + Math.PI * 2 - round[round.length - 1]));
      widest = Math.max(widest, Math.PI * 2 - Math.max(...gaps));
    });
    expect(widest, 'how much of the circle they cover').toBeGreaterThan(Math.PI);
  });

  /** Walks backwards round the room with the foe in front. */
  const backAway = (type: EnemyTypeId) => {
    const run = start([[type, 9, 12]], { x: 12, y: 12 }, { facing: 0 });
    const events = run.step(5, (t) => ({ moveX: t > 0.7 ? 1 : 0, aim: Math.PI }));
    return { ...run, events };
  };

  it('nothing is beaten by walking backwards: skeletons leap, and bandits throw', () => {
    const bones = backAway('skeleton');
    expect(has(bones.events, 'hit'), 'a leap that lands').toBeGreaterThan(0);
    const thief = backAway('bandit');
    const thrown = thief.events.filter((e) => e.type === 'shot');
    expect(thrown.length).toBeGreaterThan(0);
    expect(thrown[0]).toMatchObject({ kind: 'axe' });
  });

  it('a thrown hatchet can be blocked, and stepped out of the way of', () => {
    const throwAt = (input: (t: number) => Partial<PlayerInput>) => {
      const run = start([['bandit', 14, 12]], { x: 20, y: 12 });
      const [e] = run.foes;
      Object.assign(e, { targetId: run.me.id, mode: 'chase', facing: 0, action: 'attack', actionTime: 0, move: 1, struck: [], cooldown: 99, trick: 99 });
      return run.step(1.6, input);
    };
    expect(has(throwAt(() => ({ aim: Math.PI })), 'hit')).toBe(1);
    const blocked = throwAt(() => ({ aim: Math.PI, block: true }));
    expect(has(blocked, 'hit')).toBe(0);
    expect(has(blocked, 'block')).toBe(1);
    expect(has(throwAt((t) => ({ aim: Math.PI, moveY: t > 0.35 ? 1 : 0 })), 'hit')).toBe(0);
  });

  it('a bandit who is badly hurt runs to his friends, once', () => {
    const { foes, step } = start([['bandit', 19, 13], ['bandit', 29, 8], ['crossbow', 30, 10]], { x: 18, y: 15 });
    step(1);
    foes[0].hp = 20;
    let fled = false;
    step(4, {}, () => (fled ||= foes[0].mode === 'flee'));
    expect(fled).toBe(true);
    expect(foes[0].fled).toBe(true);
    step(6);
    let again = false;
    step(4, {}, () => (again ||= foes[0].mode === 'flee'));
    expect(again).toBe(false);
  });

  it('an armoured knight keeps to his post, but puts his shoulder down if you shoot at him', () => {
    const { foes, me, step } = start([['armored', 12, 9]], { x: 20, y: 9 });
    foes[0].facing = 0;
    const calm = step(4);
    expect(foes[0].targetId).toBe(me.id);
    expect(dist(foes[0].x, foes[0].y, 12, 9)).toBeLessThan(3);
    expect(has(calm, 'hit')).toBe(0);
    Object.assign(me, { x: foes[0].x + 6, y: 9 });
    let charged = false;
    for (let i = 0; i < 8 && !charged; i++) {
      foes[0].grudge = 6;
      step(1, {}, () => (charged ||= foes[0].action === 'attack' && foes[0].move === 1));
    }
    expect(charged).toBe(true);
  });

  it('and is left reeling if he meets a wall instead', () => {
    const { foes, me, step } = start([['armored', 27, 9]], { x: 24, y: 15 });
    Object.assign(foes[0], { targetId: me.id, mode: 'chase', facing: 0, action: 'attack', actionTime: 0.79, move: 1, struck: [] });
    const events = step(1);
    expect(has(events, 'crash')).toBe(1);
    expect(foes[0].action).toBe('stagger');
  });

  it('the drowned go back to the water when you keep away from it', () => {
    const { foes, me, step } = start([['sailor', 10, 8], ['sailor', 12, 10]], { x: 15.5, y: 11 }, { pool: true });
    step(4);
    expect(foes.some((e) => !hidden(e)), 'they come up').toBe(true);
    Object.assign(me, { x: 29, y: 17 });
    step(9);
    expect(foes.filter((e) => e.action === 'sunk').length, 'and go down again, all but one').toBe(1);
  });

  it('crossbowmen keep their distance', () => {
    const { foes, me, step } = start([['crossbow', 20, 9]], { x: 20, y: 12 });
    const shots = step(6);
    expect(dist(foes[0].x, foes[0].y, me.x, me.y)).toBeGreaterThan(3.2);
    expect(has(shots, 'shot')).toBeGreaterThan(1);
  });
});

describe('a room that locks', () => {
  const crowd: Placed[] = [['skeleton', 12, 9, { wave: 1 }], ['bandit', 27, 9, { wave: 1 }], ['skeleton', 14, 16, { wave: 2 }], ['bandit', 26, 16, { wave: 2 }]];
  const kill = (e: EnemyState) => Object.assign(e, { hp: 0, action: 'dead', actionTime: 0 });

  it('looks empty, and shuts once you are well inside it and not before', () => {
    const { sim, foes, me, step } = start(crowd, { x: 20, y: 22 }, { locks: true });
    step(1);
    expect(foes.every((e) => e.action === 'sunk')).toBe(true);
    Object.assign(me, { x: 20, y: 19 });
    step(0.5);
    expect(sim.state.rooms[1].locked).toBe(false);
    Object.assign(me, { x: 20, y: 15 });
    expect(has(step(0.1), 'locked')).toBe(1);
    // There is no way out.
    step(2, { moveY: 1 });
    expect(me.y).toBeLessThan(20);
  });

  it('sends its people out in two halves, and opens when the last is dead', () => {
    const { sim, foes, step } = start(crowd, { x: 20, y: 13 }, { locks: true });
    step(RISE_TIME + 1.5);
    expect(foes.map((e) => hidden(e))).toEqual([false, false, true, true]);
    kill(foes[0]);
    step(RISE_TIME + 1.5);
    expect(foes.slice(2).every((e) => !hidden(e)), 'the rest come when the first are all but done for').toBe(true);
    expect(sim.state.rooms[1].locked).toBe(true);
    foes.forEach(kill);
    const events = step(0.1);
    expect(has(events, 'unlocked')).toBe(1);
    expect(has(events, 'roomCleared')).toBe(1);
    expect(sim.state.rooms[1].locked).toBe(false);
    expect(has(step(3), 'locked'), 'it does not happen twice').toBe(0);
  });

  it('never leaves you waiting on someone under the water, wherever in the room you stand', () => {
    const { foes, me, step } = start([['sailor', 10, 8], ['skeleton', 27, 9, { wave: 1 }], ['skeleton', 25, 9, { wave: 2 }]], { x: 20, y: 13 }, { locks: true, pool: true });
    step(1);
    foes.slice(1).forEach(kill);
    // As far from the water as can be, with your back to the wall.
    Object.assign(me, { x: 32 - me.radius, y: 17 });
    step(3);
    expect(hidden(foes[0])).toBe(false);
    step(12);
    expect(dist(foes[0].x, foes[0].y, me.x, me.y), 'and he does come').toBeLessThan(4);
  });

  it('opens again if whoever was in there dies, for a friend to come and try', () => {
    const { sim, me, step } = start(crowd, { x: 20, y: 13 }, { locks: true });
    const friend = sim.addPlayer('p2', 'paladin');
    Object.assign(friend, { x: 20, y: 34 });
    step(1);
    expect(sim.state.rooms[1].locked).toBe(true);
    Object.assign(me, { hp: 0, maxHp: 0, action: 'dead' });
    for (let i = 0; i < 6; i++) sim.step({});
    expect(sim.state.rooms[1].locked).toBe(false);
    Object.assign(friend, { x: 20, y: 13 });
    for (let i = 0; i < 6; i++) sim.step({});
    expect(sim.state.rooms[1].locked).toBe(true);
  });

  it('is still shut after a save and load', () => {
    const { sim, step } = start(crowd, { x: 20, y: 13 }, { locks: true });
    step(1);
    const again = new Simulation(sim.dungeon, 1);
    again.restore(JSON.parse(JSON.stringify(sim.state)));
    const me = again.state.players[0];
    for (let i = 0; i < 180; i++) {
      me.hp = me.maxHp;
      again.step({ p1: { ...NO_INPUT, moveY: 1 } });
    }
    expect(again.state.rooms[1].locked).toBe(true);
    expect(me.y).toBeLessThan(20);
  });
});

describe('what the captain leaves', () => {
  it('is better the more of the level has been seen, and best of all when none of it was missed', () => {
    const worth = { common: 0, uncommon: 1, rare: 2, legendary: 3 };
    const from = (found: number) => {
      let [total, legends, things] = [0, 0, 0];
      for (let seed = 0; seed < 60; seed++) {
        const sim = new Simulation(twoRooms([['dutchman', 20, 10]]), seed);
        sim.addPlayer('p1', 'knight');
        leaveSpoils(sim.state, sim.map, sim.state.enemies.find((e) => ENEMIES[e.type].boss)!, [], found);
        for (const { item } of sim.state.drops) total += worth[item.rarity];
        things += sim.state.drops.length;
        legends += Number(sim.state.drops.some((d) => d.item.rarity === 'legendary'));
      }
      return { average: total / things, legends, things: things / 60 };
    };
    const [none, half, whole] = [from(0), from(0.5), from(1)];
    expect(half.average).toBeGreaterThan(none.average);
    expect(whole.average).toBeGreaterThan(half.average);
    expect(whole.legends).toBe(60);
    expect(whole.things).toBeGreaterThan(none.things);
  });
});
