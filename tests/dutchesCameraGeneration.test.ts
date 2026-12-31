import { expect, it } from 'vitest';
import { CollisionMap } from '../src/sim/collision';
import { ENEMIES } from '../src/sim/data/enemies';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { isFloorTile, tileAt, Tile } from '../src/sim/dungeon/types';
import { Nav } from '../src/sim/nav';
import { Simulation } from '../src/sim/world';

const SEEDS = Number(process.env.DUTCHES_SEEDS ?? 24);

it('starts all five players inside a walled stone court with its camp trades', () => {
  const d = buildDutchesDungeon(1);
  const court = d.rooms[0];
  expect(court.name).toBe('The Castle Gate Court');
  for (const y of [court.y0 - 1, court.y1 + 1]) {
    const open = Array.from({ length: court.x1 - court.x0 + 1 }, (_, i) => isFloorTile(tileAt(d, court.x0 + i, y))).filter(Boolean);
    expect(open.length).toBe(y < court.y0 ? 4 : 0);
  }
  for (const x of [court.x0 - 1, court.x1 + 1]) for (let y = court.y0; y <= court.y1; y++) {
    expect(isFloorTile(tileAt(d, x, y))).toBe(false);
  }
  const map = new CollisionMap(d);
  const from = d.playerSpawns[0];
  const steps = new Nav(map).steps(from.x, from.y);
  expect(d.playerSpawns).toHaveLength(5);
  for (const p of d.playerSpawns) {
    expect(tileAt(d, Math.floor(p.x), Math.floor(p.y))).toBe(Tile.Flagstone);
    expect(map.isFree(p.x, p.y, 0.4)).toBe(true);
    expect(steps(p.x, p.y)).toBeGreaterThanOrEqual(0);
  }
  const stations = d.things.filter(t => t.kind === 'station');
  expect(stations.map(t => t.mark)).toEqual([0, 1, 2, 3]);
  expect(d.props.filter(p => p.kind === 'keeper').map(p => p.variant)).toEqual([0, 1, 2, 3]);
  for (const t of stations) expect(steps(t.x, t.y)).toBeGreaterThanOrEqual(0);
});

it(`generates a furnished, reachable 32–34 × 22–23 Captain's Hall across ${SEEDS} seeds`, { timeout: Math.max(20_000, SEEDS * 180) }, () => {
  for (let i = 0; i < SEEDS; i++) {
    const seed = 1 + i * 7919;
    const d = buildDutchesDungeon(seed);
    const hall = d.rooms.find(r => r.role === 'hall')!;
    const w = hall.x1 - hall.x0 + 1, h = hall.y1 - hall.y0 + 1;
    expect(w, `seed ${seed}`).toBeGreaterThanOrEqual(32);
    expect(w, `seed ${seed}`).toBeLessThanOrEqual(34);
    expect(h, `seed ${seed}`).toBeGreaterThanOrEqual(22);
    expect(h, `seed ${seed}`).toBeLessThanOrEqual(23);
    const map = new CollisionMap(d);
    const spawn = d.playerSpawns[0];
    const steps = new Nav(map).steps(spawn.x, spawn.y);
    const foes = d.enemySpawns.filter(e => e.roomId === hall.id);
    expect(foes.filter(e => e.type === 'dutchman'), `seed ${seed}`).toHaveLength(1);
    expect(foes.filter(e => e.type === 'sailor'), `seed ${seed}`).toHaveLength(4);
    for (const e of d.enemySpawns) {
      if (steps(e.x, e.y) < 0 || !map.isFree(e.x, e.y, ENEMIES[e.type].radius)) throw new Error(`seed ${seed}: inaccessible ${e.type} in ${d.rooms[e.roomId].name}`);
    }
    const exit = d.exit;
    if (!exit) throw new Error(`seed ${seed}: no exit`);
    for (const target of [...d.notes, ...d.chestSpots.map(c => ({ x: c.x, y: c.y + 0.95 })), exit]) {
      if (steps(target.x, target.y) < 0) throw new Error(`seed ${seed}: unreachable objective at ${target.x},${target.y}`);
    }
    // Mandatory fragments must be attainable without opening the captain's gate or any optional room.
    const closed: number[] = [];
    for (const b of d.barriers.filter(b => b.kind === 'gate' || b.kind === 'cracked' || d.rooms[b.roomId!].role === 'vault')) {
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.push(y * d.width + x);
    }
    for (const r of d.rooms.filter(r => r.role === 'puzzle')) {
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) closed.push(y * d.width + x);
    }
    map.setOpenings(closed, []);
    const withGateShut = new Nav(map).steps(spawn.x, spawn.y);
    expect(withGateShut(exit.x, exit.y), `seed ${seed}: captain's gate can be bypassed`).toBe(-1);
    const fragments = new Simulation(d, seed).state.chests.filter(c => c.kind === 'fragment');
    expect(fragments, `seed ${seed}`).toHaveLength(3);
    for (const c of fragments) {
      if (withGateShut(c.x, c.y + 0.95) < 0) throw new Error(`seed ${seed}: optional or locked room blocks fragment in ${d.rooms[c.roomId].name}`);
    }
  }
});

it('the Dutchman targets players at the far corners of the enlarged hall with his broadside', () => {
  const sim = new Simulation(buildDutchesDungeon(1), 1);
  const boss = sim.state.enemies.find(e => e.type === 'dutchman')!;
  const hall = sim.dungeon.rooms[boss.roomId];
  const p = sim.addPlayer('local');
  const x = hall.x0 + 0.65, y = hall.y1 - 4;
  expect(sim.map.isFree(x, y, p.radius)).toBe(true);
  Object.assign(p, { x, y });
  sim.state.rooms[boss.roomId].introduced = true;
  Object.assign(boss, { targetId: p.id, mode: 'hunt', enraged: true, guns: 0 });
  expect(sim.step({}).some(e => e.type === 'broadside')).toBe(true);
  expect(sim.state.shells[0]).toMatchObject({ x, y, total: 1.15 });
});
