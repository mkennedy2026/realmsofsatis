/** Co-op fighting rooms begin when every living hero holds the stone in the middle together; alone, the bars fall as ever. */
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/sim/dungeon/levels';
import { CollisionMap } from '../src/sim/collision';
import { distanceTo } from '../src/sim/loot';
import { GATHER_REACH, GATHER_TIME, gatherStone, ordinaryGate } from '../src/sim/gather';
import { inRoom } from '../src/sim/senses';
import { NO_INPUT, type PlayerInput, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena, count, only, type Foe } from './arena';

const room = (foes: Foe[] = [['bandit', 24, 9, { wave: 1 }]], still = true) => {
  const s = arena({ locks: true, foes, still, build: (b, id) => b.barrier('bars', 6, 11, 6, 14, id) });
  const p2 = Object.assign(s.sim.addPlayer('p2'), { x: 17, y: 15 });
  s.sim.setParty(2);
  return { ...s, p2 };
};
const both = (s: ReturnType<typeof room>, seconds: number, a: Partial<PlayerInput>, b: Partial<PlayerInput>) => {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...s.sim.step({ p1: { ...NO_INPUT, ...a }, p2: { ...NO_INPUT, ...b } }));
  return events;
};
const hold = { use: true };

describe('a fighting room in a party', () => {
  it('does not lock behind whoever walks in, and has a stone in the middle instead', () => {
    const s = room();
    const stone = gatherStone(s.sim.state, s.room)!;
    expect(stone).toBeDefined();
    expect(Math.hypot(stone.x - 18, stone.y - 13)).toBeLessThan(2.5);
    Object.assign(s.me, { x: 12, y: 8 });
    Object.assign(s.p2, { x: 24, y: 17 });
    const events = both(s, 1, {}, {});
    expect(count(events, 'locked')).toBe(0);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: false, admitting: false });
    expect(s.sim.map.isOpen(17, 21)).toBe(true);
    expect(s.sim.map.isOpen(6, 13)).toBe(true);
  });

  it('is not the revival stone: holding it spends nothing and takes nothing', () => {
    const s = room();
    const stone = gatherStone(s.sim.state, s.room)!;
    Object.assign(s.me, { x: stone.x + 0.5, y: stone.y });
    both(s, 0.5, hold, {});
    expect(s.sim.state.stones).toBe(0);
    expect(gatherStone(s.sim.state, s.room)).toBeDefined();
    expect(s.sim.state.things.filter((t) => t.kind === 'revival')).toHaveLength(0);
  });

  it('waits for every living hero to hold it at once, then drops all the bars together', () => {
    const s = room();
    const stone = gatherStone(s.sim.state, s.room)!;
    Object.assign(s.me, { x: stone.x - 0.6, y: stone.y });
    Object.assign(s.p2, { x: stone.x + 0.6, y: stone.y });
    expect(count(both(s, GATHER_TIME + 0.5, hold, {}), 'locked')).toBe(0);
    // Taking turns is not holding together.
    expect(count(both(s, GATHER_TIME + 0.5, {}, hold), 'locked')).toBe(0);
    expect(s.sim.state.rooms[s.room].gather ?? 0).toBeLessThan(GATHER_TIME);
    const events = both(s, GATHER_TIME + 0.1, hold, hold);
    expect(only(events, 'locked')).toEqual([{ type: 'locked', roomId: s.room }]);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: true, admitting: false, entranceDoor: null });
    expect(s.sim.map.isOpen(17, 21)).toBe(false);
    expect(s.sim.map.isOpen(6, 13)).toBe(false);
  });

  it('is not held up by someone too far from the stone', () => {
    const s = room();
    const stone = gatherStone(s.sim.state, s.room)!;
    Object.assign(s.me, { x: stone.x, y: stone.y + 0.5 });
    Object.assign(s.p2, { x: stone.x + GATHER_REACH + 1.5, y: stone.y });
    expect(count(both(s, GATHER_TIME + 0.3, hold, hold), 'locked')).toBe(0);
  });

  it('is not blocked by the fallen or by someone who has left', () => {
    const dead = room();
    const stone = gatherStone(dead.sim.state, dead.room)!;
    Object.assign(dead.me, { x: stone.x, y: stone.y + 0.5 });
    Object.assign(dead.p2, { x: 18, y: 30, hp: 0, action: 'dead' });
    expect(count(both(dead, GATHER_TIME + 0.2, hold, {}), 'locked')).toBe(1);

    const gone = room();
    Object.assign(gone.me, { x: stone.x, y: stone.y + 0.5 });
    gone.sim.removePlayer('p2');
    expect(count(gone.step(GATHER_TIME + 0.2, hold), 'locked')).toBe(1);
  });

  it('lets awake foes chase out through the open doors before it begins', () => {
    const s = room([['bandit', 18, 17]], false);
    Object.assign(s.me, { x: 18, y: 25 });
    Object.assign(s.p2, { x: 17, y: 31 });
    const [foe] = s.foes;
    Object.assign(foe, { mode: 'chase', targetId: s.me.id });
    let out = false;
    for (let i = 0; i < 60 * 4 && !out; i++) {
      s.me.hp = s.me.maxHp;
      s.sim.step({});
      out = !inRoom(s.sim.dungeon.rooms[s.room], foe.x, foe.y);
    }
    expect(out).toBe(true);
    expect(s.sim.state.rooms[s.room].locked).toBe(false);
  });

  it('does not seal the party away from a living room enemy that chased out', () => {
    const s = room([['bandit', 16, 10], ['bandit', 17, 11]]);
    const stone = gatherStone(s.sim.state, s.room)!;
    Object.assign(s.me, { x: stone.x - 0.6, y: stone.y });
    Object.assign(s.p2, { x: stone.x + 0.6, y: stone.y });
    Object.assign(s.foes[0], { x: 17.5, y: 24.5 });
    expect(count(both(s, GATHER_TIME + 0.1, hold, hold), 'locked')).toBe(0);
    expect(s.sim.map.isOpen(17, 21)).toBe(true);
    Object.assign(s.foes[0], { x: 16, y: 10 });
    expect(count(both(s, GATHER_TIME + 0.1, hold, hold), 'locked')).toBe(1);
  });

  it('wakes the sleeping waves only once it has begun, and is gone when the room is cleared', () => {
    const s = room();
    const stone = gatherStone(s.sim.state, s.room)!;
    const [foe] = s.foes;
    Object.assign(s.me, { x: stone.x - 0.6, y: stone.y });
    Object.assign(s.p2, { x: stone.x + 0.6, y: stone.y });
    both(s, 1, {}, {});
    expect(foe.action).toBe('sunk');
    both(s, GATHER_TIME + 0.1, hold, hold);
    both(s, 1.5, {}, {});
    expect(foe.action).not.toBe('sunk');
    Object.assign(foe, { hp: 0, action: 'dead' });
    both(s, 0.1, {}, {});
    expect(s.sim.state.rooms[s.room]).toMatchObject({ cleared: true, locked: false, sprung: true });
    expect(gatherStone(s.sim.state, s.room)).toBeUndefined();
  });

  it('puts the stone back if the party falls inside, so they can try again', () => {
    const s = room();
    const stone = gatherStone(s.sim.state, s.room)!;
    Object.assign(s.me, { x: stone.x - 0.6, y: stone.y });
    Object.assign(s.p2, { x: stone.x + 0.6, y: stone.y });
    both(s, GATHER_TIME + 0.1, hold, hold);
    expect(s.sim.state.rooms[s.room].locked).toBe(true);
    // One stays up outside the fight's reach: the room lets go of a fight nobody living is in.
    Object.assign(s.me, { hp: 0, action: 'dead' });
    Object.assign(s.p2, { x: 18, y: 31 });
    both(s, 0.1, {}, {});
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: false, sprung: false });
    expect(gatherStone(s.sim.state, s.room)).toBeDefined();
  });
});

describe('a fighting room alone', () => {
  it('locks behind you as it always has, with no stone', () => {
    const s = arena({ locks: true, foes: [['bandit', 24, 9, { wave: 1 }]], still: true });
    s.sim.setParty(1);
    expect(gatherStone(s.sim.state, s.room)).toBeUndefined();
    Object.assign(s.me, { x: 18, y: 14 });
    expect(count(s.step(0.2), 'locked')).toBe(1);
    expect(s.sim.state.rooms[s.room].locked).toBe(true);
  });

  it('takes the stone away again when the party comes down to one', () => {
    const s = room();
    expect(gatherStone(s.sim.state, s.room)).toBeDefined();
    s.sim.setParty(1);
    expect(gatherStone(s.sim.state, s.room)).toBeUndefined();
  });
});

describe('a boss room in a party', () => {
  it('keeps admitting the party through the first entrance', () => {
    const s = arena({ locks: true, role: 'lair', foes: [['bandit', 24, 10]], still: true, build: (b, id) => b.barrier('bars', 6, 11, 6, 14, id) });
    Object.assign(s.sim.addPlayer('p2'), { x: 18, y: 23 });
    s.sim.setParty(2);
    expect(gatherStone(s.sim.state, s.room)).toBeUndefined();
    Object.assign(s.me, { x: 18, y: 17 });
    expect(only(s.step(0.1), 'locked')).toEqual([{ type: 'locked', roomId: s.room, barrierIds: [s.d.barriers[1].id], admitting: true }]);
  });
});

describe('where the stone is put', () => {
  it('on open floor in the middle of every ordinary fighting room, clear of props, chests and doors', { timeout: 120_000 }, () => {
    let checked = 0;
    for (const { build } of LEVELS.filter((l) => l.build)) {
      for (let seed = 1; seed <= 20; seed++) {
        for (const party of [2, 4]) {
          const d = build!(seed, party);
          const sim = new Simulation(d, seed);
          sim.setParty(party);
          const map = new CollisionMap(sim.dungeon);
          for (const r of sim.dungeon.rooms) {
            const stone = gatherStone(sim.state, r.id);
            if (!ordinaryGate(sim.dungeon, r.id)) {
              expect(stone, `seed ${seed} room ${r.name}`).toBeUndefined();
              continue;
            }
            expect(stone, `seed ${seed} room ${r.name}`).toBeDefined();
            const at = `seed ${seed} party ${party} ${r.name} at ${stone!.x},${stone!.y}`;
            expect(inRoom(r, stone!.x, stone!.y, 1), at).toBe(true);
            expect(map.isFree(stone!.x, stone!.y, 0.9), at).toBe(true);
            expect(map.inWater(stone!.x, stone!.y), at).toBe(false);
            for (const c of sim.state.chests) expect(Math.hypot(c.x - stone!.x, c.y - stone!.y), at).toBeGreaterThan(1.4);
            for (const t of sim.state.things) if (t !== stone) expect(Math.hypot(t.x - stone!.x, t.y - stone!.y), at).toBeGreaterThan(1.4);
            for (const b of sim.dungeon.barriers) expect(distanceTo(b, stone!.x, stone!.y), at).toBeGreaterThan(2.5);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
  });
});
