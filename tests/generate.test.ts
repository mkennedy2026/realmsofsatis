/** The dungeon that is put together afresh for every game: whatever the seed, it has to be large, whole and playable. */
import { describe, expect, it } from 'vitest';
import { CollisionMap } from '../src/sim/collision';
import { ENEMIES } from '../src/sim/data/enemies';
import { NOTES } from '../src/sim/data/notes';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { regionsOf } from '../src/sim/dungeon/regions';
import { isFloorTile, tileAt, type Dungeon } from '../src/sim/dungeon/types';
import { Nav } from '../src/sim/nav';
import { FRAGMENTS } from '../src/sim/loot';
import { Simulation } from '../src/sim/world';
import { makeBot } from './bot';
import { broken } from './invariants';
import { GIRTH } from '../src/sim/things';
import { buildKeep } from './keep';

const SEEDS = Number(process.env.DUNGEONS ?? 24);
const all = Array.from({ length: SEEDS }, (_, i) => buildDutchesDungeon(i * 7919 + 1));
const floorOf = (d: Dungeon) => d.tiles.filter(isFloorTile).length;
/** Checks something of every dungeon, and says which it was untrue of. */
const each = (check: (d: Dungeon) => void) => {
  for (const d of all) {
    try {
      check(d);
    } catch (error) {
      throw new Error(`seed ${d.seed}: ${(error as Error).message}`, { cause: error });
    }
  }
};
const bossy = (d: Dungeon, roomId: number) => d.enemySpawns.filter((e) => e.roomId === roomId && ENEMIES[e.type].boss);
const named = (d: Dungeon, name: string) => d.rooms.find((r) => r.name === name)!;

describe('a new dungeon', () => {
  it('is at least three times the size of the old one, in rooms and in floor', () => {
    const old = buildKeep();
    each((d) => {
      expect(floorOf(d)).toBeGreaterThanOrEqual(floorOf(old) * 2.95);
      expect(d.enemySpawns.length).toBeGreaterThan(old.enemySpawns.length * 2.6);
      expect(d.rooms.length).toBe(23);
    });
  });

  it('is unlike the last, and the same again from the same seed', () => {
    expect(new Set(all.map((d) => d.tiles.join(''))).size).toBe(SEEDS);
    expect(new Set(all.map((d) => d.rooms.map((r) => r.name).sort().join())).size).toBeGreaterThan(Math.min(SEEDS / 2, 80));
    for (const d of all.slice(0, 4)) expect(buildDutchesDungeon(d.seed)).toEqual(d);
  });

  it('has rooms larger than they were, of more shapes than one', () => {
    each((d) => {
      const rooms = d.rooms.filter((r) => !d.secretRooms.includes(r.id) && r.id !== 0);
      const filled = rooms.map((r) => {
        let floor = 0;
        for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (isFloorTile(tileAt(d, x, y))) floor++;
        expect(floor, r.name).toBeGreaterThanOrEqual(r.role === 'vault' ? 60 : r.role === 'shrine' ? 75 : r.role ? 110 : 120);
        return floor / ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1));
      });
      expect(filled.filter((f) => f < 0.97).length, 'rooms that are not plain rectangles').toBeGreaterThanOrEqual(6);
    });
  });

  it('starts in the castle gate court, goes by way of the gatehouse, and ends in the hall furthest from it', () => {
    each((d) => {
      expect(d.rooms.slice(0, 2).map((r) => r.name)).toEqual(['The Castle Gate Court', 'The Flooded Gatehouse']);
      const steps = new Nav(new CollisionMap(d)).steps(d.playerSpawns[0].x, d.playerSpawns[0].y);
      const gate = d.barriers.find((b) => b.kind === 'gate')!;
      const far = steps((gate.x0 + gate.x1) / 2, gate.y1 + 1.5);
      expect(far, 'steps to the last door').toBeGreaterThan(45);
      expect(gate.y0).toBeGreaterThan(named(d, "The Captain's Hall").y1);
    });
  });

  it('lets you walk to everything in it, and leaves nobody and nothing stuck in the furniture', () => {
    each((d) => {
      const map = new CollisionMap(d);
      const steps = new Nav(map).steps(d.playerSpawns[0].x, d.playerSpawns[0].y);
      for (const e of d.enemySpawns) {
        expect(steps(e.x, e.y), `${e.type} in ${d.rooms[e.roomId].name}`).toBeGreaterThanOrEqual(0);
        expect(map.isFree(e.x, e.y, ENEMIES[e.type].radius), `${e.type} at ${e.x},${e.y}`).toBe(true);
      }
      for (const c of d.chestSpots) {
        expect(steps(c.x, c.y + 0.95), `the chest in ${d.rooms[c.roomId].name}`).toBeGreaterThanOrEqual(0);
        expect(map.isFree(c.x, c.y + 0.95, 0.34), `room to stand at the chest in ${d.rooms[c.roomId].name}`).toBe(true);
      }
      for (const n of d.notes) expect(steps(n.x, n.y), n.id).toBeGreaterThanOrEqual(0);
      expect(new Set(d.notes.map((n) => n.id)).size).toBe(Object.keys(NOTES).length);
    });
  });

  it('can be won whichever chests turn out to be mimics: the key is in three rooms, all to be had without the secret one', () => {
    each((d) => {
      for (const seed of [1, 2, 3]) {
        const { chests } = new Simulation(d, seed).state;
        const pieces = chests.filter((c) => c.kind === 'fragment');
        expect(new Set(pieces.map((c) => c.roomId)).size).toBe(FRAGMENTS);
        expect(pieces.some((c) => d.secretRooms.includes(c.roomId))).toBe(false);
        for (const c of chests.filter((o) => d.secretRooms.includes(o.roomId))) expect(c.kind).not.toBe('mimic');
        // A reason to look into every room: there is something in all of them.
        for (const r of d.rooms) if (r.id !== 0 && r.role !== 'hall' && r.role !== 'merchant' && r.role !== 'shrine') expect(chests.some((c) => c.roomId === r.id), r.name).toBe(true);
      }
    });
  });

  it('has four rooms that lock besides the hall, with bars across every way out and enough inside to be worth it', () => {
    each((d) => {
      const locks = [...new Set(d.barriers.filter((b) => b.kind === 'bars').map((b) => b.roomId!))].filter((id) => d.rooms[id].role !== 'vault');
      expect(locks.length).toBe(5);
      expect(locks).toContain(named(d, "The Captain's Hall").id);
      for (const id of locks) {
        // With all its bars down nothing gets from the room to the road.
        const map = new CollisionMap(d);
        const closed: number[] = [];
        for (const b of d.barriers) {
          if (b.kind !== 'bars' || b.roomId !== id) continue;
          for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.push(y * d.width + x);
        }
        map.setOpenings(closed, []);
        const [e] = d.enemySpawns.filter((o) => o.roomId === id);
        expect(new Nav(map).steps(d.playerSpawns[0].x, d.playerSpawns[0].y)(e.x, e.y), d.rooms[id].name).toBe(-1);
        if (d.rooms[id].role !== 'lair') expect(d.enemySpawns.filter((o) => o.roomId === id).length, d.rooms[id].name).toBeGreaterThanOrEqual(4);
      }
    });
  });

  it('has one lesser boss in a den of its own, some way in', () => {
    const met = new Set<string>();
    each((d) => {
      const dens = d.rooms.filter((r) => r.role === 'lair');
      expect(dens.length).toBe(1);
      const hosts = bossy(d, dens[0].id);
      expect(hosts.length).toBe(hosts[0].type === 'twin' ? 2 : 1);
      expect(d.enemySpawns.filter((e) => e.roomId === dens[0].id).length).toBe(hosts.length);
      met.add(hosts[0].type);
      const map = new CollisionMap(d);
      for (const e of hosts) expect(map.isFree(e.x, e.y, ENEMIES[e.type].radius)).toBe(true);
      for (const r of d.rooms) if (r.role !== 'lair' && r.role !== 'hall') expect(bossy(d, r.id), r.name).toEqual([]);
    });
    expect([...met].sort()).toEqual(['bonecaller', 'twin', 'warlord']);
  });

  it('has pieces of the key in the den and in two other fighting rooms', () => {
    each((d) => {
      const roles = d.chestSpots.filter((c) => c.use === 'key').map((c) => d.rooms[c.roomId].role ?? 'fight');
      expect(roles.sort()).toEqual(['fight', 'fight', 'lair']);
    });
  });

  it('has four things to work out, one trader, two vaults and one shrine, each with a single way in', () => {
    const shrines = new Set<string>();
    const kinds = new Set<string>();
    each((d) => {
      const of = (role: string) => d.rooms.filter((r) => r.role === role);
      expect(['puzzle', 'merchant', 'vault', 'shrine'].map((r) => of(r).length)).toEqual([4, 1, 2, 1]);
      expect(d.forks).toEqual([of('vault').map((r) => r.id)]);
      shrines.add(of('shrine')[0].name);
      expect(d.puzzles.map((p) => p.roomId).sort()).toEqual(of('puzzle').map((r) => r.id).sort());
      expect(new Set(d.puzzles.map((p) => p.kind)).size).toBe(4);
      for (const p of d.puzzles) kinds.add(p.kind);
      expect(d.things.filter((t) => t.kind === 'ware').map((t) => t.mark)).toEqual([0, 1, 2, 3]);
      const { of: region } = regionsOf(d);
      for (const r of d.rooms.filter((o) => ['puzzle', 'merchant', 'vault', 'shrine'].includes(o.role ?? ''))) {
        const ways = new Set<number>();
        for (let y = r.y0; y <= r.y1; y++) for (const x of [r.x0 - 1, r.x1 + 1]) if (isFloorTile(tileAt(d, x, y))) ways.add(region[y * d.width + x]);
        for (let x = r.x0; x <= r.x1; x++) for (const y of [r.y0 - 1, r.y1 + 1]) if (isFloorTile(tileAt(d, x, y))) ways.add(region[y * d.width + x]);
        expect(ways.size, r.name).toBe(1);
      }
    });
    expect([shrines.size, kinds.size]).toEqual([3, 16]);
  });

  it('puts every thing where it can be reached and nothing is in the way of it', () => {
    each((plan) => {
      const { state, map, dungeon: d } = new Simulation(plan, 1);
      const steps = new Nav(map).steps(d.playerSpawns[0].x, d.playerSpawns[0].y);
      for (const t of state.things) {
        const g = GIRTH[t.kind] ?? 0;
        const stands = t.kind === 'plate' ? [[0, 0]] : t.kind === 'block' ? [[0, 1], [0, -1], [1, 0], [-1, 0]] : [[0, g + 0.5], [0, -g - 0.5], [g + 0.5, 0], [-g - 0.5, 0]];
        const good = stands.filter(([dx, dy]) => map.isFree(t.x + dx, t.y + dy, 0.33) && steps(t.x + dx, t.y + dy) >= 0);
        expect(good.length, `${t.kind} at ${t.x},${t.y} in ${d.rooms[t.roomId].name}`).toBeGreaterThanOrEqual(t.kind === 'block' ? 2 : 1);
        if (t.kind === 'ware' || t.kind === 'tablet') expect(map.isFree(t.x, t.y + g + 0.5, 0.33), `room before the ${t.kind}`).toBe(true);
      }
      for (const p of d.puzzles) {
        // Something may stand in the very middle, but there is floor to be had beside it.
        expect([[0, 0], [0, 1.2], [0, -1.2], [1.2, 0]].some(([dx, dy]) => steps(p.x + dx, p.y + dy) >= 0), `the middle of the ${p.kind}`).toBe(true);
        if (p.kind === 'bells') {
          const tablet = d.things.find((t) => t.kind === 'tablet')!;
          expect(d.puzzles[tablet.mark]).toBe(p);
          expect(tablet.roomId).not.toBe(p.roomId);
          expect([...p.order].sort()).toEqual([0, 1, 2, 3]); // a Knight's four
        }
        if (p.kind === 'floor') {
          const { x0, x1, y0, y1, path } = p.grid!;
          expect([x0, x1]).toEqual([d.rooms[p.roomId].x0, d.rooms[p.roomId].x1]);
          expect([path[0].y, path.at(-1)!.y]).toEqual([y1, y0]);
          path.slice(1).forEach((t, i) => expect(Math.abs(t.x - path[i].x) + Math.abs(t.y - path[i].y)).toBe(1));
          expect(path.length).toBeGreaterThanOrEqual(8);
          expect(d.barriers.some((b) => b.y1 < y0 && b.x0 >= x0 && b.x1 <= x1 && b.y0 > y0 - 8), 'a way round').toBe(false);
        }
      }
    });
  });

  it('knows how far in every room lies', () => {
    each((d) => {
      expect([d.rooms[0].depth, d.rooms.find((r) => r.role === 'hall')!.depth]).toEqual([0, 1]);
      for (const r of d.rooms.slice(1)) expect(r.depth, r.name).toBeGreaterThan(0);
      for (const r of d.rooms) expect(r.depth, r.name).toBeLessThanOrEqual(1);
      expect(d.rooms[1].depth).toBe(Math.min(...d.rooms.slice(1).map((r) => r.depth!)));
    });
  });

  it('has two foes a cut above the rest, out in the open, and something about a few of the rooms', () => {
    let odd = 0;
    each((d) => {
      const best = d.enemySpawns.filter((e) => e.elite);
      expect(best.length).toBe(2);
      expect(new Set(best.map((e) => e.roomId)).size).toBe(2);
      const locks = d.barriers.filter((b) => b.kind === 'bars').map((b) => b.roomId);
      for (const e of best) expect(locks).not.toContain(e.roomId);
      for (const r of d.rooms) if (r.mod) expect([r.role, r.id > 1]).toEqual([undefined, true]);
      odd += d.rooms.filter((r) => r.mod).length;
    });
    expect(odd / SEEDS).toBeGreaterThan(2);
    expect(odd / SEEDS).toBeLessThan(5);
  });

  it('lets everyone find their feet: in the first rooms nothing locks, nobody stands out and there are only a few of them', () => {
    each((d) => {
      const near = d.rooms.filter((r) => r.id > 0 && r.depth! < d.rooms[1].depth! * 2.5);
      const locks = new Set(d.barriers.filter((b) => b.kind === 'bars' && d.rooms[b.roomId!].role !== 'vault').map((b) => b.roomId));
      for (const r of near) {
        const foes = d.enemySpawns.filter((e) => e.roomId === r.id);
        expect([locks.has(r.id), r.mod, foes.some((e) => e.elite || ENEMIES[e.type].boss)], r.name).toEqual([false, undefined, false]);
        expect(foes.length, r.name).toBeLessThan(5);
      }
    });
  });

  it('hides its secret until the wall comes down', () => {
    each((d) => {
      expect(d.secretRooms.length).toBe(1);
      const { x0, y0, x1, y1 } = d.rooms[d.secretRooms[0]];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (isFloorTile(d.veiled![y * d.width + x])) throw new Error(`floor at ${x},${y}`);
    });
  });

  it('divides into rooms and passages that the map can show one at a time', () => {
    each((d) => {
      const { of, count } = regionsOf(d);
      expect(count).toBeGreaterThan(d.rooms.length + 10);
      expect(d.tiles.findIndex((t, i) => of[i] >= 0 !== isFloorTile(t))).toBe(-1);
    });
  });
});

describe('a game in a new dungeon', () => {
  const play = (seed: number, classId: 'knight' | 'archer', explore: boolean) => {
    const d = buildDutchesDungeon(seed);
    const sim = new Simulation(d, seed, 'squire');
    const p = sim.addPlayer('p1', classId);
    const bot = makeBot(sim, 'p1', { explore });
    let ticks = 0;
    for (; sim.state.phase === 'playing' && ticks < 60 * 900; ticks++) {
      p.hp = Math.max(p.hp, 50); // this is about the level, not about how well a computer fights
      const events = sim.step({ p1: bot() });
      const problem = broken(sim, events);
      if (problem) throw new Error(`seed ${seed}: ${problem}`);
    }
    return { state: sim.state, seconds: ticks / 60, d };
  };

  it.each([[101, 'knight'], [202, 'archer'], [303, 'knight']] as const)('can be finished (seed %i, %s), and takes about three times as long as it did', { timeout: 60_000 }, (seed, classId) => {
    const { state, seconds } = play(seed, classId, false);
    expect(state.phase).toBe('victory');
    expect(seconds).toBeGreaterThan(240);
    expect(seconds).toBeLessThan(720);
  });

  it('can be seen from one end to the other', { timeout: 60_000 }, () => {
    const { state, d } = play(404, 'knight', true);
    expect(state.phase).toBe('victory');
    for (const r of state.rooms) if (!d.secretRooms.includes(r.id) && !r.shut) expect(r.entered, d.rooms[r.id].name).toBe(true);
  });
});
