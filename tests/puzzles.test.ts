/** The puzzles, each done alone and with a friend, done wrong, and left half done. */
import { describe, expect, it } from 'vitest';
import type { DungeonBuilder } from '../src/sim/dungeon/builder';
import { heldShut, inReach } from '../src/sim/loot';
import { NO_INPUT, type ClassId, type PlayerInput, type SimEvent } from '../src/sim/types';
import { arena, count, only } from './arena';
import { broken } from './invariants';

const GRID = { x0: 14, y0: 9, x1: 20, y1: 14 };
/** How long the made-up floor shows its way. */
const SHOWN = 2.6;
const PATH = [[16, 14], [16, 13], [17, 13], [18, 13], [18, 12], [18, 11], [17, 11], [16, 11], [16, 10], [16, 9]].map(([x, y]) => ({ x, y }));

const LAMPS = (b: DungeonBuilder, room: number) => {
  b.puzzle('lamps', room, 18, 12, { seconds: 6 });
  for (const [i, [x, y]] of [[10, 8], [26, 8], [18, 18]].entries()) b.thing('lamp', x, y, room, i);
  b.chest(18, 6.2, room, 'prize');
};
const PLATES = (b: DungeonBuilder, room: number) => {
  b.puzzle('plates', room, 18, 8);
  b.thing('plate', 14.5, 12.5, room, 0);
  b.thing('plate', 22.5, 12.5, room, 1);
  b.thing('block', 14.5, 9.5, room, 0);
};
const BELLS = (b: DungeonBuilder, room: number) => {
  b.puzzle('bells', room, 18, 12, { order: [2, 0, 1] });
  for (const [i, x] of [12, 18, 24].entries()) b.thing('bell', x, 8, room, i);
  b.thing('tablet', 24, 29, 0, 0);
};
const FLOOR = (b: DungeonBuilder, room: number) => b.puzzle('floor', room, 17, 7, { grid: { ...GRID, path: PATH }, seconds: SHOWN });

type Set = ReturnType<typeof arena>;
/** Walks someone to a point in a straight line. */
function walk(s: Set, x: number, y: number, seconds = 8, near = 0.08): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const [dx, dy] = [x - s.me.x, y - s.me.y];
    const d = Math.hypot(dx, dy);
    if (d < near) break;
    const pace = Math.min(1, d * 6);
    events.push(...s.step(1 / 60, { moveX: (dx / d) * pace, moveY: (dy / d) * pace }));
  }
  return events;
}
const hit = (s: Set, x: number, y: number) => s.press({ aim: Math.atan2(y - s.me.y, x - s.me.x), attack: true }, 0.6);
const solved = (s: Set) => s.sim.state.puzzles[0].solved;

describe('lamps', () => {
  it('burn for a while when struck, and together open what is shut', () => {
    const s = arena({ build: LAMPS, at: { x: 18, y: 16.9 } });
    const chest = s.sim.state.chests[0];
    expect(heldShut(s.sim.state, s.d, chest)).toBe('sealed');
    expect(count(hit(s, 18, 18), 'lit')).toBe(1);
    walk(s, 11, 8.6, 5);
    hit(s, 10, 8);
    expect(s.sim.state.things.filter((t) => t.on)).toHaveLength(2);
    walk(s, 25, 8.6, 6);
    hit(s, 26, 8);
    // 18 metres takes too long at a walk for lamps that burn six seconds.
    expect(solved(s)).toBe(false);
    for (const t of s.sim.state.things) t.left = 6;
    for (const t of s.sim.state.things) t.on = t.mark !== 1;
    hit(s, 26, 8);
    expect(solved(s)).toBe(true);
    expect(heldShut(s.sim.state, s.d, chest)).toBeNull();
    expect(s.sim.state.things.filter((t) => t.kind === 'relic')).toHaveLength(0);
    s.step(10);
    expect(s.sim.state.things.filter((t) => t.kind === 'lamp').every((t) => t.on)).toBe(true);
  });

  it('go out by themselves', () => {
    const s = arena({ build: LAMPS, at: { x: 18, y: 16.9 } });
    hit(s, 18, 18);
    expect(count(s.step(6), 'released')).toBe(1);
    expect(s.sim.state.things.some((t) => t.on)).toBe(false);
  });

  it.each(['knight', 'paladin', 'mage', 'archer'] as ClassId[])('can be lit by a %s', (classId) => {
    const s = arena({ classId, build: LAMPS, at: { x: 18, y: 17.1 } });
    expect(count(s.press({ aim: Math.PI / 2, attack: true }, 0.6), 'lit')).toBe(1);
    expect(count(s.step(2.2, (t) => ({ aim: Math.PI / 2, attack: t < 1.1 })), 'lit')).toBe(1);
  });

  it('can be lit from across the room by whoever shoots', () => {
    for (const classId of ['mage', 'archer'] as const) {
      const s = arena({ classId, build: LAMPS, at: { x: 18, y: 13 } });
      expect(count(s.press({ aim: Math.PI / 2, attack: true }, 1), 'lit')).toBe(1);
    }
  });
});

describe('plates', () => {
  it('want a weight on each: a block will do for one of them', () => {
    const s = arena({ build: PLATES, at: { x: 14.5, y: 8.4 } });
    const block = s.sim.state.things.find((t) => t.kind === 'block')!;
    const events = s.step(4, () => (block.y < 12 ? { moveY: 1 } : {}));
    expect(count(events, 'shoved')).toBe(3);
    expect([block.x, block.y]).toEqual([14.5, 12.5]);
    expect(count(events, 'pressed')).toBe(1);
    expect(solved(s)).toBe(false);
    walk(s, 22.5, 11);
    walk(s, 22.5, 12.4);
    expect(solved(s)).toBe(true);
    // It stays so, and the block will not move again.
    walk(s, 18, 15);
    expect(s.sim.state.things.filter((t) => t.kind === 'plate').every((t) => t.on)).toBe(true);
  });

  it('go down under two friends without any block', () => {
    const s = arena({ build: PLATES, at: { x: 14.5, y: 12.5 } });
    s.step(0.2);
    expect(solved(s)).toBe(false);
    Object.assign(s.sim.addPlayer('p2'), { x: 22.5, y: 12.5 });
    s.step(0.1);
    expect(solved(s)).toBe(true);
  });

  it('come up again when the weight goes', () => {
    const s = arena({ build: PLATES, at: { x: 22.5, y: 12.5 } });
    s.step(0.1);
    expect(count(walk(s, 22.5, 15), 'released')).toBe(1);
  });

  it('a block does not go into walls, other blocks or people, and never lands on anybody', () => {
    const s = arena({
      at: { x: 8.5, y: 13.5 },
      build: (b, room) => {
        b.puzzle('plates', room, 18, 8);
        b.thing('plate', 27.5, 18.5, room, 0);
        b.thing('block', 7.5, 13.5, room, 0);
        b.thing('block', 14.5, 9.5, room, 1);
        b.thing('block', 15.5, 9.5, room, 2);
      },
    });
    const [first, second] = s.sim.state.things.filter((t) => t.kind === 'block');
    s.step(2, { moveX: -1 });
    expect(first.x).toBe(6.5);
    s.step(1, { moveX: -1 });
    expect(first.x).toBe(6.5);
    Object.assign(s.me, { x: 13.4, y: 9.5 });
    s.step(2, { moveX: 1 });
    expect(second.x).toBe(14.5);
    const other = s.sim.addPlayer('p2');
    Object.assign(other, { x: 14.5, y: 10.6 });
    Object.assign(s.me, { x: 14.5, y: 8.4 });
    s.step(2, { moveY: 1 });
    expect(second.y).toBe(9.5);
  });

  it('are put back for whoever leaves the block in a corner', () => {
    const s = arena({ build: PLATES, at: { x: 14.5, y: 10.6 } });
    const block = s.sim.state.things.find((t) => t.kind === 'block')!;
    s.step(6, { moveY: -1 });
    expect(block.y).toBe(5.5);
    Object.assign(s.me, { x: 17, y: 24 });
    s.step(0.1);
    expect([block.x, block.y]).toEqual([14.5, 9.5]);
    expect(s.sim.map.isOpen(14, 9)).toBe(false);
    expect(s.sim.map.isOpen(14, 5)).toBe(true);
  });

  it('cannot be walked through, and block the way of everyone', () => {
    const s = arena({ build: PLATES, at: { x: 12, y: 9.5 }, foes: [['skeleton', 17, 9.5]] });
    s.me.hp = 1e9 as number;
    s.me.hp = s.me.maxHp;
    for (let i = 0; i < 240; i++) {
      s.me.hp = s.me.maxHp;
      s.step(1 / 60);
      const b = s.sim.state.things.find((t) => t.kind === 'block')!;
      for (const a of [s.me, ...s.foes]) expect(Math.abs(a.x - b.x) < 0.45 && Math.abs(a.y - b.y) < 0.45).toBe(false);
    }
  });
});

describe('bells', () => {
  const strikeBell = (s: Set, mark: number) => {
    const bell = s.sim.state.things.find((t) => t.kind === 'bell' && t.mark === mark)!;
    Object.assign(s.me, { x: bell.x, y: bell.y + 1.1 });
    return hit(s, bell.x, bell.y);
  };

  it('are rung in the order on the tablet', () => {
    const s = arena({ build: BELLS });
    for (const mark of [2, 0, 1]) {
      expect(solved(s)).toBe(false);
      strikeBell(s, mark);
    }
    expect(solved(s)).toBe(true);
  });

  it('wake two of the dead when they are rung wrong, and start again', () => {
    const s = arena({ build: BELLS });
    strikeBell(s, 2);
    const events = strikeBell(s, 1);
    expect([count(events, 'undone'), count(events, 'rise')]).toEqual([1, 2]);
    expect(s.sim.state.puzzles[0].step).toBe(0);
    expect(s.sim.state.things.some((t) => t.on)).toBe(false);
    // No more of them while those two are up.
    expect(count(strikeBell(s, 1), 'rise')).toBe(0);
  });

  it('do not mind the right one being struck twice', () => {
    const s = arena({ build: BELLS });
    strikeBell(s, 2);
    strikeBell(s, 2);
    expect(s.sim.state.puzzles[0].step).toBe(1);
  });

  it('are struck once by a shot that comes in threes', () => {
    const s = arena({ build: (b, room) => {
      b.puzzle('count', room, 18, 12, { order: [1] });
      b.thing('bell', 18, 8, room, 0);
    }, classId: 'mage', at: { x: 18, y: 9.1 } });
    s.me.boons.push('embers');
    const events = hit(s, 18, 8);
    expect(events.filter((e) => e.type === 'shot')).toHaveLength(1);
    expect(count(events, 'rung')).toBe(1);
    expect(s.sim.state.puzzles[0].step).toBe(1);
  });

  it('the tablet can be read, and is remembered', () => {
    const s = arena({ build: BELLS, at: { x: 24, y: 30 } });
    expect(inReach(s.sim.state, s.d, s.me)).toHaveProperty('thing');
    expect(only(s.press({ use: true }), 'tablet')[0].puzzle).toBe(0);
    expect(s.sim.state.puzzles[0].known).toBe(true);
  });
});

describe('the floor', () => {
  const cross = (s: Set) => {
    const events: SimEvent[] = [];
    for (const { x, y } of PATH) events.push(...walk(s, x + 0.5, y + 0.5));
    events.push(...walk(s, 16.5, 8.2));
    return events;
  };

  it('shows the way across from the edge, and is done by walking it', () => {
    const s = arena({ build: FLOOR, at: { x: 16.5, y: 17.5 } });
    expect(count(s.step(0.5), 'shown')).toBe(0);
    expect(count(walk(s, 16.5, 16.2), 'shown')).toBe(1);
    expect(s.sim.state.puzzles[0].left).toBeGreaterThan(SHOWN - 0.6);
    s.step(SHOWN);
    expect(s.sim.state.puzzles[0].left).toBe(0);
    const events = cross(s);
    expect(count(events, 'misstep')).toBe(0);
    expect(count(events, 'solved')).toBe(1);
    expect(s.me.hp).toBe(s.me.maxHp);
  });

  it('bites whoever strays, and will not be done by running over it', () => {
    const s = arena({ build: FLOOR, at: { x: 19.5, y: 16.2 } });
    s.step(0.1);
    const events = walk(s, 19.5, 8, 4);
    expect(count(events, 'misstep')).toBeGreaterThan(1);
    expect(s.me.hp).toBeLessThan(s.me.maxHp);
    expect(solved(s)).toBe(false);
  });

  it('can be tried again from the start', () => {
    const s = arena({ build: FLOOR, at: { x: 19.5, y: 16.2 } });
    walk(s, 19.5, 13.5, 1);
    walk(s, 19.5, 16.4);
    s.step(1);
    expect(s.sim.state.puzzles[0].step).toBe(1);
    walk(s, 16.5, 15.5);
    expect(count(cross(s), 'solved')).toBe(1);
  });

  it('is not beaten by going round, or by rolling over the stones', () => {
    const s = arena({ build: FLOOR, at: { x: 10, y: 18 } });
    walk(s, 10, 6.5);
    walk(s, 17, 7);
    s.step(1);
    expect(solved(s)).toBe(false);
    const r = arena({ build: FLOOR, at: { x: 19.5, y: 15.6 } });
    r.step(0.1);
    for (let i = 0; i < 4; i++) {
      r.me.stamina = r.me.maxStamina;
      r.press({ moveY: -1, dodge: true }, 0.55);
    }
    expect(r.me.y).toBeLessThan(9);
    expect(solved(r)).toBe(false);
  });
});

describe('any of them', () => {
  const player = (more: Partial<PlayerInput>): PlayerInput => ({ ...NO_INPUT, ...more });

  it('survive being hammered at by two people at random', () => {
    for (const [i, build] of [LAMPS, PLATES, BELLS, FLOOR].entries()) {
      const s = arena({ build, seed: 7 + i, at: { x: 17, y: 17 } });
      const other = s.sim.addPlayer('p2', 'mage');
      Object.assign(other, { x: 19, y: 17 });
      let turn = 11 + i;
      const random = () => (turn = (turn * 48271) % 2147483647) / 2147483647;
      const held = [player({}), player({})];
      for (let t = 0; t < 60 * 40; t++) {
        if (t % 20 === 0) for (const h of held) Object.assign(h, { moveX: random() * 2 - 1, moveY: random() * 2 - 1, aim: random() * 6.3, attack: random() < 0.5, dodge: random() < 0.2, use: random() < 0.2, choose: random() < 0.2 ? 0 : -1 });
        for (const p of s.sim.state.players) p.hp = Math.max(p.hp, 50);
        const events = s.sim.step({ p1: held[0], p2: held[1] });
        expect(broken(s.sim, events)).toBeNull();
      }
    }
  });
});
