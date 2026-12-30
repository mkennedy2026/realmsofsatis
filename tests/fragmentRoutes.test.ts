import { expect, it } from 'vitest';
import { CollisionMap } from '../src/sim/collision';
import { LEVELS } from '../src/sim/dungeon/levels';
import { FRAGMENTS, placeChests } from '../src/sim/loot';
import { Nav } from '../src/sim/nav';

const SEEDS = Number(process.env.FRAGMENT_SEEDS ?? 256);

it('ignores a puzzle chest marked for the key and fills the quota from ordinary rooms', () => {
  const d = LEVELS[0].build!(1);
  const roomId = d.puzzles[0].roomId;
  const prize = d.chestSpots.find((c) => c.roomId === roomId)!;
  for (const c of d.chestSpots) if (c.use === 'key') c.use = 'any';
  prize.use = 'key';
  const chests = placeChests(d, { rng: 1 });
  expect(chests.find((c) => c.roomId === roomId)?.kind).toBe('loot');
  expect(chests.filter((c) => c.kind === 'fragment')).toHaveLength(FRAGMENTS);
});

for (const { name, build } of LEVELS) {
  if (!build) continue;
  it(`${name}: all fragments are reachable without ever entering a puzzle room`, () => {
    for (let i = 0; i < SEEDS; i++) {
      const seed = i * 7919 + 1;
      const d = build(seed);
      const chests = placeChests(d, { rng: seed });
      const fragments = chests.filter((c) => c.kind === 'fragment');
      const forbidden = new Set([...d.puzzles.map((p) => p.roomId), ...d.rooms.filter((r) => r.role === 'puzzle').map((r) => r.id)]);
      const label = `${name}, seed ${seed}`;
      expect(new Set(fragments.map((c) => c.roomId)).size, label).toBe(FRAGMENTS);
      expect(d.chestSpots.filter((c) => c.use === 'key' && forbidden.has(c.roomId)), label).toEqual([]);
      const closed: number[] = [];
      // Combat bars can be opened by fighting; the final gate, secret walls and puzzle rooms stay closed.
      for (const r of [...d.rooms.filter((r) => forbidden.has(r.id)), ...d.barriers.filter((b) => b.kind !== 'bars' || d.forks.some((f) => f.includes(b.roomId!)))]) {
        for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) closed.push(y * d.width + x);
      }
      const map = new CollisionMap(d);
      map.setOpenings(closed, chests.map((c) => ({ x: c.x, y: c.y, r: 0.42 })));
      const spawn = d.playerSpawns[0];
      const steps = new Nav(map).steps(spawn.x, spawn.y);
      for (const c of fragments) {
        expect(forbidden.has(c.roomId), label).toBe(false);
        expect(steps(c.x, c.y + 0.95), `${label}, ${d.rooms[c.roomId].name}`).toBeGreaterThanOrEqual(0);
      }
    }
  }, Math.max(120_000, SEEDS * 1000));
}
