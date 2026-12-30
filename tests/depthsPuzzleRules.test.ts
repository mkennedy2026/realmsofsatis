import { expect, it } from 'vitest';
import { trace } from '../src/sim/beam';
import { HINTS } from '../src/sim/data/hints';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { heldShut } from '../src/sim/loot';
import { sound } from '../src/sim/puzzles';
import { NO_INPUT, type SimEvent, type Thing } from '../src/sim/types';
import { Simulation } from '../src/sim/world';

const DIFFICULTIES = ['squire', 'knight', 'lord'] as const;
const SEEDS = Number(process.env.DEPTHS_PUZZLE_SEEDS ?? 24);
let gathered: ReturnType<typeof buildDongsDepths>[] | undefined;
const plans = () => gathered ??= Array.from({ length: SEEDS }, (_, i) => buildDongsDepths(i + 1));

it('puts a readable, reachable hint in every Depths puzzle room on each difficulty', () => {
  const kinds = new Set<string>();
  for (const d of plans()) for (const difficulty of DIFFICULTIES) {
    const sim = new Simulation(d, d.seed, difficulty);
    const me = sim.addPlayer('p1');
    for (const spot of sim.dungeon.puzzles) {
      const label = `seed ${d.seed}, ${difficulty}, ${spot.kind}`;
      kinds.add(spot.kind);
      const hints = sim.state.things.filter((t) => t.kind === 'scrap' && t.roomId === spot.roomId && t.of === spot.id);
      expect(hints, label).toHaveLength(1);
      const [hint] = hints;
      expect(HINTS[spot.kind][hint.mark]?.trim(), label).toBeTruthy();
      expect(sim.map.isFree(hint.x, hint.y, me.radius), label).toBe(true);
      Object.assign(me, { x: hint.x, y: hint.y, kx: 0, ky: 0, useHeld: false });
      expect(sim.step({ p1: { ...NO_INPUT, use: true } }), label).toContainEqual({ type: 'scrap', actorId: me.id, puzzle: spot.id, mark: hint.mark });
    }
  }
  expect(kinds.size).toBe(14);
}, 120_000);


/** Enumerate every mirror orientation; find the nearest winning state, not a seeded answer. */
function solve(mirrors: Thing[], others: Thing[]) {
  let best: Thing[] | undefined;
  let shortest = Infinity;
  for (let mask = 0; mask < 2 ** mirrors.length; mask++) {
    const set = mirrors.map((m, i) => ({ ...m, on: Boolean(mask & (1 << i)) }));
    const beam = trace([...others, ...set]);
    if (!beam.hit) continue;
    shortest = Math.min(shortest, beam.points.length - 2);
    const flips = mirrors.filter((m, i) => m.on !== set[i].on);
    if (!best || flips.length < best.length) best = flips;
  }
  return best && { flips: best, shortest };
}

it('makes the Lens Gallery require many turns and corrections, with no irreversible wrong move', () => {
  let galleries = 0;
  for (const d of plans()) for (const [level, difficulty] of DIFFICULTIES.entries()) {
    const sim = new Simulation(d, d.seed, difficulty);
    const spot = sim.dungeon.puzzles.find((q) => q.kind === 'beam');
    if (!spot) continue;
    galleries++;
    const label = `seed ${d.seed}, ${difficulty}`;
    const parts = sim.state.things.filter((t) => t.of === spot.id);
    const mirrors = parts.filter((t) => t.kind === 'mirror');
    const others = parts.filter((t) => t.kind !== 'mirror');
    expect(mirrors.length, label).toBeGreaterThanOrEqual(11);
    const best = solve(mirrors, others);
    expect(best, label).toBeDefined();
    expect(best!.flips.length, label).toBe(5 + level);
    expect(best!.shortest, label).toBe(8);
    expect(mirrors.length - best!.shortest, label).toBe(3 + level);
    const events: SimEvent[] = [];
    const ctx = { state: sim.state, map: sim.map, events, wake() {} };
    const chest = sim.state.chests.find((c) => c.roomId === spot.roomId)!;
    expect(chest.kind).not.toBe('fragment');
    expect(heldShut(sim.state, sim.dungeon, chest)).toBe('sealed');
    const wrong = mirrors.find((m) => !best!.flips.includes(m))!;
    const original = wrong.on;
    sound(wrong, ctx);
    expect(wrong.on).not.toBe(original);
    expect(heldShut(sim.state, sim.dungeon, chest)).toBe('sealed');
    sound(wrong, ctx);
    expect(wrong.on).toBe(original);
    for (const mirror of best!.flips) sound(mirror, ctx);
    expect(events).toContainEqual(expect.objectContaining({ type: 'solved', puzzle: spot.id }));
    expect(heldShut(sim.state, sim.dungeon, chest)).toBeNull();
  }
  expect(galleries).toBeGreaterThan(SEEDS);
}, 120_000);
