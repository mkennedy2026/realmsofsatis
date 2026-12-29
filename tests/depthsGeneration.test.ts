/** Dongs Depths: whatever the seed, it has to be whole, reachable and in order. `DEPTHS_SEEDS=1000` for the long sweep. */
import { describe, expect, it } from 'vitest';
import { CollisionMap } from '../src/sim/collision';
import { ENEMIES } from '../src/sim/data/enemies';
import { ELITE_SIZE } from '../src/sim/data/hazards';
import { buildDongsDepths, type DepthsDungeon } from '../src/sim/dungeon/dongs';
import { isFloorTile, tileAt, type Barrier } from '../src/sim/dungeon/types';
import { FRAGMENTS, placeChests } from '../src/sim/loot';
import { Nav } from '../src/sim/nav';
import { furnish } from '../src/sim/dungeon/furnish';
import { Simulation } from '../src/sim/world';
import { broken } from './invariants';
import { GIRTH } from '../src/sim/things';

const SEEDS = Number(process.env.DEPTHS_SEEDS ?? 24);
const seedOf = (i: number) => i * 7919 + 1;
const FOES = ['deepminer', 'magmahound', 'crystalcrawler', 'furnaceguard', 'sentinelstone'];
const BOSSES = ['minerboss', 'kingdong'];
const NAUTICAL = ['mast', 'ribs', 'ropecoil', 'anchor', 'cannon', 'wreckage', 'helm', 'pine', 'deadtree'];
const LEVELS = [0, 1, 2] as const;

/** Steps from the first spawn, with the chosen barriers standing and every chest in the way. */
function walk(d: DepthsDungeon, shut: (b: Barrier) => boolean = () => false) {
  const map = new CollisionMap(d);
  const closed: number[] = [];
  for (const b of d.barriers.filter(shut)) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.push(y * d.width + x);
  map.setOpenings(closed, d.chestSpots.map((c) => ({ x: c.x, y: c.y, r: 0.42 })));
  const steps = new Nav(map).steps(d.playerSpawns[0].x, d.playerSpawns[0].y);
  return { map, reach: (x: number, y: number) => steps(x, y) >= 0 };
}

const inRect = (m: { x0: number; y0: number; x1: number; y1: number }, p: { x: number; y: number }) => p.x >= m.x0 && p.x < m.x1 + 1 && p.y >= m.y0 && p.y < m.y1 + 1;

function check(d: DepthsDungeon): void {
  const hall = d.rooms.find((r) => r.role === 'hall')!;
  const lairs = d.rooms.filter((r) => r.role === 'lair');
  const foesIn = (id: number) => d.enemySpawns.filter((e) => e.roomId === id);

  expect(d.realm).toBe('depths');
  // Bosses: the Forgotten Miner alone in his lair, King Dong in the hall by the way down.
  expect(lairs.map((r) => r.name)).toEqual(['The Forgotten Shaft']);
  expect(foesIn(lairs[0].id).map((e) => e.type)).toEqual(['minerboss']);
  expect(foesIn(hall.id).filter((e) => BOSSES.includes(e.type)).map((e) => e.type)).toEqual(['kingdong']);
  expect(d.enemySpawns.filter((e) => BOSSES.includes(e.type)).length).toBe(2);
  for (const e of d.enemySpawns) expect([...FOES, ...BOSSES]).toContain(e.type);
  for (const type of FOES) expect(d.enemySpawns.some((e) => e.type === type), type).toBe(true);
  expect(inRect(hall, d.exit!)).toBe(true);
  for (const p of d.props) expect(NAUTICAL).not.toContain(p.kind);

  // Rooms: traders, puzzles with machinery among them, shrines, vaults, secrets.
  const of = (role: string) => d.rooms.filter((r) => r.role === role);
  expect(['puzzle', 'merchant', 'vault', 'shrine'].map((r) => of(r).length)).toEqual([5, 2, 2, 2]);
  expect(d.forks).toEqual([of('vault').map((r) => r.id)]);
  expect(d.puzzles.map((p) => p.roomId).sort()).toEqual(of('puzzle').map((r) => r.id).sort());
  expect(d.puzzles.filter((p) => ['plates', 'beam', 'waves'].includes(p.kind)).length).toBeGreaterThanOrEqual(2);
  expect(d.secretRooms.length).toBe(2);
  expect(d.barriers.filter((b) => b.kind === 'cracked').length).toBe(2);
  for (const id of d.secretRooms) {
    const r = d.rooms[id];
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) expect(isFloorTile(d.veiled![y * d.width + x])).toBe(false);
    expect(d.chestSpots.some((c) => c.roomId === id && c.use === 'secret')).toBe(true);
  }

  // Progression: upper workings, then the works, then the deep.
  const mean = (stage: number) => {
    const rooms = d.rooms.filter((r) => d.stages[r.id] === stage && !r.role);
    expect(rooms.length, `stage ${stage}`).toBeGreaterThanOrEqual(3);
    return rooms.reduce((n, r) => n + r.depth!, 0) / rooms.length;
  };
  expect(mean(1)).toBeLessThan(mean(2));
  expect(mean(2)).toBeLessThan(mean(3));
  expect([d.rooms[0].depth, hall.depth]).toEqual([0, 1]);

  // Reach: everything, with every door open.
  const open = walk(d);
  for (const p of d.playerSpawns) expect(open.reach(p.x, p.y)).toBe(true);
  for (const e of d.enemySpawns) expect([open.reach(e.x, e.y), open.map.isFree(e.x, e.y, ENEMIES[e.type].radius * (e.elite ? ELITE_SIZE : 1))], `${e.type} in ${d.rooms[e.roomId].name}`).toEqual([true, true]);
  for (const c of d.chestSpots) expect(open.reach(c.x, c.y + 0.95), `chest in ${d.rooms[c.roomId].name}`).toBe(true);
  expect(open.reach(d.exit!.x, d.exit!.y)).toBe(true);
  for (const level of LEVELS) {
    for (const t of [...d.things, ...d.puzzles.flatMap((p) => p.ways![level].things)]) {
      const g = (GIRTH[t.kind] ?? 0) + 0.5;
      const stands = t.kind === 'plate' ? [[0, 0]] : t.kind === 'block' ? [[0, 1], [0, -1], [1, 0], [-1, 0]] : [[0, g], [0, -g], [g, 0], [-g, 0]];
      expect(stands.some(([dx, dy]) => open.reach(t.x + dx, t.y + dy)), `${t.kind} in ${d.rooms[t.roomId].name}`).toBe(true);
    }
  }

  // Three fragments open the throne room: all to be had with the gate and the secret walls standing.
  const keys = d.chestSpots.filter((c) => c.use === 'key');
  expect(keys.length).toBe(FRAGMENTS);
  expect(new Set(keys.map((c) => c.roomId)).size).toBe(FRAGMENTS);
  expect(keys.map((c) => d.rooms[c.roomId].role ?? 'fight').sort()).toEqual(['fight', 'lair', 'puzzle']);
  expect(d.barriers.filter((b) => b.kind === 'gate').length).toBe(1);
  const gated = walk(d, (b) => b.kind !== 'bars');
  for (const c of keys) expect(gated.reach(c.x, c.y + 0.95)).toBe(true);
  expect(gated.reach(d.exit!.x, d.exit!.y), 'the hall is shut without the key').toBe(false);
  const pieces = placeChests(d, { rng: d.seed }).filter((c) => c.kind === 'fragment');
  expect(pieces.map((c) => c.roomId).sort()).toEqual(keys.map((c) => c.roomId).sort());

  // Locked rooms have bars across every way in, and are worth locking.
  const locks = [...new Set(d.barriers.filter((b) => b.kind === 'bars').map((b) => b.roomId!))].filter((id) => d.rooms[id].role !== 'vault');
  expect(locks).toContain(hall.id);
  expect(locks).toContain(lairs[0].id);
  expect(locks.length).toBe(5);
  for (const id of locks) {
    const shut = walk(d, (b) => b.kind === 'bars' && b.roomId === id);
    for (const e of foesIn(id)) expect(shut.reach(e.x, e.y), d.rooms[id].name).toBe(false);
    if (!d.rooms[id].role) expect(foesIn(id).length).toBeGreaterThanOrEqual(4);
  }

  // Machinery: on floor, always with a warning and a safe spell, and never over anything that stands still.
  expect(new Set(d.machinery.map((m) => m.kind))).toEqual(new Set(['orecart', 'steamvent', 'crusher', 'lavaflow']));
  expect(d.machinery.map((m) => m.id)).toEqual(d.machinery.map((_, i) => i));
  const still = [...d.playerSpawns, ...d.enemySpawns, ...d.chestSpots, ...d.chestSpots.map((c) => ({ x: c.x, y: c.y + 0.95 })), ...d.things, ...d.puzzles.flatMap((p) => p.ways!.flatMap((w) => w.things))];
  for (const m of d.machinery) {
    for (let y = m.y0; y <= m.y1; y++) for (let x = m.x0; x <= m.x1; x++) expect(isFloorTile(tileAt(d, x, y)), m.kind).toBe(true);
    expect(m.warn).toBeGreaterThanOrEqual(0.8);
    expect(m.period - m.warn - m.active).toBeGreaterThanOrEqual(1.5);
    expect(still.filter((p) => inRect(m, p)), `${m.kind} ${m.id}`).toEqual([]);
    if (m.roomId !== null) expect(d.rooms[m.roomId].role).toBeUndefined();
    expect(d.traps.some((t) => t.x0 <= m.x1 && t.x1 >= m.x0 && t.y0 <= m.y1 && t.y1 >= m.y0)).toBe(false);
  }
}

describe('Dongs Depths', () => {
  it('is the same from the same seed and another from another', () => {
    const a = buildDongsDepths(5);
    expect(buildDongsDepths(5)).toEqual(a);
    expect(buildDongsDepths(6).tiles.join('')).not.toBe(a.tiles.join(''));
    expect(a.seed).toBe(5);
  });

  it('starts a game on every difficulty with nothing out of place', { timeout: 30_000 }, () => {
    for (const seed of [1, 3, 8, 9]) {
      for (const level of ['squire', 'knight', 'lord'] as const) {
        const sim = new Simulation(furnish(buildDongsDepths(seed), level), seed, level);
        sim.addPlayer('p1', 'knight');
        for (let i = 0; i < 30; i++) expect(broken(sim, sim.step({})), `seed ${seed} ${level}`).toBeNull();
      }
    }
  });

  // Once dug its deep workings nearer the surface, on the whole, than the works.
  it('keeps the deep below the works on a seed that once did not', () => check(buildDongsDepths(6715313)));

  it(`is complete and reachable across ${SEEDS} seeds`, { timeout: SEEDS * 2000 + 60_000 }, () => {
    const shapes = new Set<string>();
    const puzzles = new Set<string>();
    for (let i = 0; i < SEEDS; i++) {
      const d = buildDongsDepths(seedOf(i));
      try {
        check(d);
      } catch (error) {
        throw new Error(`seed ${d.seed}: ${(error as Error).message}`, { cause: error });
      }
      shapes.add(d.tiles.join(''));
      for (const p of d.puzzles) puzzles.add(p.kind);
    }
    expect(shapes.size).toBe(SEEDS);
    expect(puzzles.size).toBeGreaterThanOrEqual(10);
  });
});
