import { expect, it } from 'vitest';
import { buildDongsDepths, type DepthsMachine } from '../src/sim/dungeon/dongs';
import { Nav } from '../src/sim/nav';
import { cartAt, machineAt } from '../src/sim/traps';
import { NO_INPUT } from '../src/sim/types';
import { Simulation, TICK_RATE } from '../src/sim/world';
import { arena, only } from './arena';

it.each(['x', 'y'] as const)('a cart runs in both directions on %s, sparing the sidings, with separate hits that survive a snapshot', axis => {
  const { d } = arena();
  const m: DepthsMachine = { kind: 'orecart', id: 0, axis, x0: 11, y0: 9, x1: axis === 'x' ? 17 : 11, y1: axis === 'y' ? 15 : 9,
    roomId: null, period: 7, warn: 1.2, active: 1.8, phase: 0 };
  const plan = { ...d, machinery: [m] };
  const sim = new Simulation(plan);
  const start = Object.assign(sim.addPlayer('first'), { x: 11.5, y: 9.5 });
  const end = Object.assign(sim.addPlayer('last'), { x: m.x1 + 0.5, y: m.y1 + 0.5 });
  const side = Object.assign(sim.addPlayer('side'), centre(m));
  side[axis === 'x' ? 'y' : 'x']++;
  sim.state.tick = ticks(m.warn) - 1;
  const hits = (s: Simulation) => only(s.step({}), 'hit').map(e => e.targetId);
  expect(hits(sim)).toEqual([start.id]);
  const twin = new Simulation(plan);
  twin.restore(sim.snapshot());
  const remaining: number[] = [];
  for (let i = 1; i < ticks(m.active); i++) {
    const now = hits(sim);
    expect(hits(twin)).toEqual(now);
    remaining.push(...now);
  }
  expect(remaining).toEqual([end.id]);
  expect(twin.state).toEqual(sim.state);
  sim.state.tick = ticks(m.warn + m.period) - 1;
  expect(hits(sim)).toEqual([end.id]);
  expect(side.hp).toBe(side.maxHp);
});

const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);

it.each(['x', 'y'] as const)('a cart on %s carries an idle body, but not through its side escape, and a timed roll avoids damage', axis => {
  const d = buildDongsDepths(43), m = d.machinery.find(m => m.kind === 'orecart' && m.axis === axis)!;
  const sim = new Simulation(d);
  sim.state.enemies = [];
  const me = sim.addPlayer('miner'), across = axis === 'x' ? 'y' : 'x';
  const start = ticks(2 * m.period + m.warn - m.phase);
  const cart = () => cartAt(m, machineAt(m, sim.state.tick));
  sim.state.tick = start - 1;
  Object.assign(me, { x: cart().x, y: cart().y });
  me[axis] += 1;
  const hits = [];
  for (let i = 0; i < 48; i++) {
    hits.push(...only(sim.step({}), 'hit'));
    expect(me[axis] - cart()[axis]).toBeGreaterThanOrEqual(0.5 + me.radius - 1e-6);
  }
  expect(hits.map(h => h.targetId)).toEqual([me.id]);
  for (let i = 0; i < 18; i++) sim.step({ miner: { ...NO_INPUT, moveX: axis === 'y' ? 1 : 0, moveY: axis === 'x' ? 1 : 0 } });
  expect(me[across] - cart()[across]).toBeGreaterThan(0.85);
  sim.state.tick = start + ticks(2 * m.period) - 1;
  Object.assign(me, { x: cart().x, y: cart().y, vx: 0, vy: 0, action: 'roll', actionTime: 0.12, rollDir: axis === 'x' ? Math.PI : -Math.PI / 2 });
  me[axis] += 0.9;
  for (let i = 0; i < 40; i++) {
    expect(only(sim.step({}), 'hit')).toEqual([]);
    expect(me[axis] - cart()[axis]).toBeGreaterThanOrEqual(0.5 + me.radius - 1e-6);
  }
});

const press: DepthsMachine = { kind: 'crusher', id: 0, axis: 'x', x0: 17, y0: 12, x1: 18, y1: 13, roomId: 1,
  period: 4.2, warn: 0.9, active: 0.3, phase: 0.9 };
const slam = ticks(0.1);

it('routes pursuit along sidings and through the centre of open claws, never into their backs', () => {
  const d = buildDongsDepths(42);
  const sim = new Simulation(d);
  const nav = new Nav(sim.map);
  for (const m of d.machinery.filter(m => m.kind === 'orecart' || m.kind === 'crusher')) {
    const at = centre(m);
    const start = { x: m.x0 + 0.5, y: m.y0 + 0.5 };
    start[m.axis]--;
    const end = { ...start };
    end[m.axis] = (m.axis === 'x' ? m.x1 : m.y1) + 1.5;
    const cross = m.axis === 'x' ? 'y' : 'x';
    const steps = nav.steps(end.x, end.y);
    expect(steps(start.x, start.y)).toBeGreaterThan(0);
    const edge = { ...at, [cross]: start[cross] };
    expect(steps(edge.x, edge.y)).toBe(-1);
    edge[cross]++;
    expect(steps(edge.x, edge.y)).toBeGreaterThan(0);
  }
});

it.each(['x', 'y'] as const)('claws on %s eject a caught body down the passage, never into a wall, then let it cross', axis => {
  const d = buildDongsDepths(42);
  const m = d.machinery.find(m => m.kind === 'crusher' && m.axis === axis)!;
  const sim = new Simulation(d);
  sim.state.enemies = [];
  const me = sim.addPlayer('miner'), cross = axis === 'x' ? 'y' : 'x';
  // Recover even if a snapshot starts inside a closing ram next to a wall.
  Object.assign(me, { x: m.x0 + 0.5, y: m.y0 + 0.5 });
  me[axis] = centre(m)[axis] - 0.1;
  sim.state.tick = ticks(2 * m.period + m.warn - m.phase) - 1;
  const hits = Array.from({ length: slam + 1 }, () => only(sim.step({}), 'hit')).flat();
  expect(hits.map(h => h.targetId)).toEqual([me.id]);
  expect(me[axis]).toBeCloseTo(centre(m)[axis] - 1 - me.radius);
  expect(sim.map.isFree(me.x, me.y, me.radius)).toBe(true);
  const head = (way: 'x' | 'y') => ({ miner: { ...NO_INPUT, moveX: way === 'x' ? 1 : 0, moveY: way === 'y' ? 1 : 0 } });
  for (let i = slam + 1; i < ticks(m.active); i++) {
    expect(only(sim.step(head(me[cross] < centre(m)[cross] ? cross : axis)), 'hit')).toEqual([]);
    expect(me[axis]).toBeLessThan(centre(m)[axis] - 1);
  }
  for (let i = 0; i < 75; i++) sim.step(head(axis));
  expect(me[axis]).toBeGreaterThan(centre(m)[axis] + 1 + me.radius);
  expect(sim.map.isFree(me.x, me.y, me.radius)).toBe(true);
});

it('a boss reveal protects both sides through the current stroke, not just the players', () => {
  const { d } = arena({ foes: [['warlord', 17.4, 13]], role: 'lair' });
  const plan = { ...d, machinery: [press] };
  const sim = new Simulation(plan);
  const me = Object.assign(sim.addPlayer('watching'), { x: 18.6, y: 13 });
  const events = sim.step({});
  const boss = sim.state.enemies.find(e => e.type === 'warlord')!;
  expect(only(events, 'bossIntro')).toHaveLength(1);
  expect(only(events, 'hit')).toEqual([]);
  for (let i = 1; i <= slam; i++) expect(only(sim.step({}), 'hit')).toEqual([]);
  boss.intro = 0.001;
  expect(only(sim.step({}), 'hit')).toEqual([]);
  Object.assign(me, { x: 18.6, y: 13 });
  Object.assign(boss, { x: 17.4, y: 13 });
  sim.state.tick = ticks(press.period) - 1;
  const hits = Array.from({ length: slam + 1 }, () => only(sim.step({}), 'hit')).flat();
  expect(hits.map(h => h.targetId).sort()).toEqual([boss.id, me.id].sort());
});

it('a timed roll avoids a descending press for that stroke; walking in unprotected still hurts', () => {
  const { d } = arena();
  const plan = { ...d, machinery: [press] };
  const sim = new Simulation(plan);
  const me = Object.assign(sim.addPlayer('rolling'), { x: 18, y: 13 });
  me.action = 'roll';
  me.actionTime = 0.12;
  for (let i = 0; i <= slam; i++) expect(only(sim.step({}), 'hit')).toEqual([]);
  me.action = 'idle';
  // Re-entering a closed jaw doesn't spend the protected actor's stroke twice.
  Object.assign(me, { x: 18.6, y: 13 });
  const late = Object.assign(sim.addPlayer('late'), { x: 17.2, y: 13 });
  expect(only(sim.step({}), 'hit').map(e => e.targetId)).toEqual([late.id]);
});

const centre = (m: DepthsMachine) => ({ x: (m.x0 + m.x1 + 1) / 2, y: (m.y0 + m.y1 + 1) / 2 });

it.each(['steamvent', 'crusher', 'lavaflow'] as const)('%s warns, hits lightly once through the full exposure and rearms on the next beat', kind => {
  const d = buildDongsDepths(42);
  const m = d.machinery.find(m => m.kind === kind)!;
  const sim = new Simulation(d);
  const player = Object.assign(sim.addPlayer('miner'), centre(m));
  sim.state.enemies = [];
  sim.state.tick = ticks(m.period - m.phase);
  const wait = (n: number) => Array.from({ length: n }, () => only(sim.step({}), 'hit')).flat();
  expect(wait(ticks(m.warn) - 1)).toEqual([]);
  const strike = kind === 'crusher' ? slam + 1 : 1;
  const hit = wait(strike);
  expect(hit).toHaveLength(1);
  expect(hit[0].damage).toBeGreaterThan(0);
  expect(hit[0].damage).toBeLessThanOrEqual(12);
  expect(wait(ticks(m.period) - strike)).toEqual([]);
  Object.assign(player, centre(m));
  expect(wait(strike)).toHaveLength(1);
  expect(player.hp).toBe(player.maxHp - 2 * hit[0].damage);
});
