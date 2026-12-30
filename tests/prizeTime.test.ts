/** A puzzle that guards a prize must be done in a minute. One that holds a piece of the key need not. */
import { describe, expect, it } from 'vitest';
import type { DungeonBuilder } from '../src/sim/dungeon/builder';
import { heldShut } from '../src/sim/loot';
import { PRIZE_TIME } from '../src/sim/puzzles';
import { arena, count } from './arena';

const LAMPS = (b: DungeonBuilder, room: number) => {
  b.puzzle('lamps', room, 18, 12, { seconds: 6 });
  for (const [i, [x, y]] of [[10, 8], [26, 8], [18, 18]].entries()) b.thing('lamp', x, y, room, i);
  b.chest(18, 6.2, room, 'prize');
};
const BELLS = (b: DungeonBuilder, room: number) => {
  b.puzzle('bells', room, 18, 12, { order: [2, 0, 1] });
  for (const [i, x] of [12, 18, 24].entries()) b.thing('bell', x, 8, room, i);
  b.chest(18, 6.2, room, 'prize');
};

describe('a puzzle with a prize', () => {
  it('gives a minute from when someone comes in, then seals for good', () => {
    const s = arena({ build: LAMPS, at: { x: 18, y: 16 } });
    const [now, chest] = [s.sim.state.puzzles[0], s.sim.state.chests[0]];
    expect(count(s.step(0.1), 'timed')).toBe(1);
    s.step(PRIZE_TIME - 1);
    expect([now.failed, heldShut(s.sim.state, s.d, chest)]).toEqual([undefined, 'sealed']);
    expect(count(s.step(1.5), 'expired')).toBe(1);
    expect(heldShut(s.sim.state, s.d, chest)).toBe('late');
    // Nothing more comes of it, however often it is struck.
    Object.assign(s.me, { x: 18, y: 16.9 });
    expect(count(s.press({ aim: Math.PI / 2, attack: true }, 0.6), 'lit')).toBe(0);
  });

  it('runs on when they walk out', () => {
    const s = arena({ build: LAMPS, at: { x: 18, y: 16 } });
    s.step(1);
    Object.assign(s.me, { x: 18, y: 31 });
    s.step(PRIZE_TIME);
    expect(s.sim.state.puzzles[0].failed).toBe(true);
  });

  it('has no limit when a piece of the key is in it', () => {
    const s = arena({ build: LAMPS, at: { x: 18, y: 16 } });
    s.sim.state.chests[0].kind = 'fragment';
    s.step(PRIZE_TIME + 5);
    expect([s.sim.state.puzzles[0].limit, s.sim.state.puzzles[0].failed]).toEqual([undefined, undefined]);
  });

  it('waits until the room is quiet, and for bells until their order is known', () => {
    const s = arena({ build: BELLS, at: { x: 18, y: 16 } });
    s.step(2);
    expect(s.sim.state.puzzles[0].limit).toBeUndefined();
    s.sim.state.puzzles[0].known = true;
    s.step(1);
    expect(s.sim.state.puzzles[0].limit).toBeLessThan(PRIZE_TIME);
  });

  it('is won by doing it in time, and the clock stops', () => {
    const s = arena({ build: LAMPS, at: { x: 18, y: 16 } });
    s.step(1);
    s.sim.state.puzzles[0].solved = true;
    s.step(PRIZE_TIME + 1);
    expect([s.sim.state.puzzles[0].failed, heldShut(s.sim.state, s.d, s.sim.state.chests[0])]).toEqual([undefined, null]);
  });
});

describe('Hallowed Ground', () => {
  const smite = (foe: boolean) => {
    const s = arena({ classId: 'paladin', still: true, boons: ['hallow'], foes: foe ? [['armored', 19.2, 13], ['armored', 19.4, 13.6]] : [] });
    const laid = new Set<number>();
    s.step(2.5, (t) => ({ aim: 0, attack: t < 1.1 }), () => {
      for (const p of s.sim.state.patches) if (p.kind === 'holy') laid.add(p.id);
    });
    return laid.size;
  };
  it('comes only of a smite that meets a foe', () => {
    expect(smite(false)).toBe(0);
    expect(smite(true)).toBe(1);
  });
});
