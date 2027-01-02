import { expect, it } from 'vitest';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { bladeAt, cartAt, crusherAt, machineAt, spikesAt } from '../src/sim/traps';
import { TICK_RATE } from '../src/sim/world';

const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);

it('the pendulum completes a decisive pass without removing the reversal players can read', () => {
  const builder = new DungeonBuilder(20, 20, 1);
  builder.blade(7, 11, 9);
  const [blade] = builder.build().traps;
  const start = blade.period / 4;
  expect(bladeAt(blade, start).x).toBeCloseTo(11);
  expect(bladeAt(blade, start + 0.1).x).toBeGreaterThan(10.8);
  expect(bladeAt(blade, start + 0.9).x).toBeLessThan(7.05);
});

it('spikes have time to rattle but spend at most half a second above ground', () => {
  const builder = new DungeonBuilder(20, 20, 1);
  builder.spikes(3, 3, 4, 4);
  const [trap] = builder.build().traps;
  const phases = Array.from({ length: ticks(trap.period) }, (_, i) => spikesAt(trap, (i + 0.5) / TICK_RATE).state);
  expect(phases.filter(s => s === 'warn')).toHaveLength(ticks(0.55));
  expect(phases.filter(s => s === 'up').length).toBeLessThanOrEqual(ticks(0.5));
  expect(phases.filter(s => s === 'down').length).toBeGreaterThan(ticks(2));
});

it('generated ore carts cross short and long tracks at credible speeds and park for a full crossing window', () => {
  const generated = [0, 3, 42, 43].flatMap(seed => buildDongsDepths(seed).machinery);
  const carts = generated.filter(m => m.kind === 'orecart');
  const length = (m: (typeof carts)[number]) => m.x1 - m.x0 + m.y1 - m.y0;
  expect(Math.min(...carts.map(length))).toBe(1);
  expect(Math.max(...carts.map(length))).toBeGreaterThanOrEqual(6);
  for (const m of carts) {
    const run = length(m);
    expect(run / m.active, `rail lengths of ${run} tiles`).toBeGreaterThanOrEqual(3);
    expect(run / m.active).toBeLessThanOrEqual(6);
    expect(m.warn).toBeGreaterThanOrEqual(1);
    expect(m.period - m.warn - m.active).toBeGreaterThanOrEqual(2);
    const at = (tick: number) => cartAt(m, machineAt(m, tick))[m.axis];
    const start = ticks(2 * m.period - m.phase);
    const launch = start + ticks(m.warn);
    const dock = launch + ticks(m.active);
    expect(at(launch)).toBe(at(start));
    expect(at(dock) - at(launch)).toBeCloseTo(run);
    expect(at(start + ticks(m.period))).toBe(at(dock));
    expect(at(start + ticks(m.period + m.warn + m.active))).toBe(at(start));
  }
});

it('crusher preloads with an open lane, strikes over several ticks, and quickly releases', () => {
  const m = buildDongsDepths(42).machinery.find(m => m.kind === 'crusher' && m.roomId === null)!;
  const start = ticks(2 * m.period - m.phase);
  const strike = start + ticks(m.warn);
  const release = strike + ticks(m.active);
  const pose = (t: number) => crusherAt(m, machineAt(m, t));
  expect(m.warn).toBeGreaterThanOrEqual(0.8);
  expect(pose(strike - 1).gap).toBeGreaterThan(0.34);
  expect(pose(strike - 1).offset - pose(strike).offset).toBeLessThan(0.06);
  expect(pose(strike + 2).offset).toBeLessThan(pose(strike).offset);
  expect(pose(strike + 2).gap).toBeGreaterThan(0);
  expect(pose(strike + ticks(0.12)).gap).toBe(0);
  expect(m.active).toBeLessThanOrEqual(0.35);
  expect(pose(release + ticks(0.18)).offset).toBeCloseTo(pose(start).offset);
  expect(m.period - m.warn - m.active).toBeGreaterThan(2);
});
