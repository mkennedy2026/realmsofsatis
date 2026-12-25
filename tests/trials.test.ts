/** Every kind of puzzle, on every difficulty, solved in a real dungeon by the computer player with nothing but a person's buttons. */
import { describe, expect, it } from 'vitest';
import { strikesNeeded } from '../src/sim/dungeon/puzzles';
import { dungeonOf, trial } from './trial';

/** Between them these dungeons have all sixteen. */
const SEEDS = [1, 2, 11, 21, 29];
const LEVELS = ['squire', 'knight', 'lord'] as const;

describe('every puzzle can be worked out', () => {
  it('and there are sixteen kinds', () => {
    expect(new Set(SEEDS.flatMap((s) => dungeonOf(s).puzzles.map((p) => p.kind))).size).toBe(16);
  });

  for (const seed of SEEDS) {
    it(`in dungeon ${seed}, on every difficulty`, { timeout: 90_000 }, () => {
      for (const { kind } of dungeonOf(seed).puzzles) {
        for (const difficulty of LEVELS) expect(trial(seed, kind, difficulty), `${kind} on ${difficulty}`).toMatchObject({ solved: true, problem: null });
      }
    });
  }
});

describe('a harder difficulty asks more', () => {
  const all = SEEDS.flatMap((s) => dungeonOf(s).puzzles);
  const of = (kind: string) => all.find((p) => p.kind === kind)!.ways!;

  it('with more to do, and less time or room to do it in', () => {
    const many = (kind: string, thing: string) => of(kind).map((w) => w.things.filter((t) => t.kind === thing).length);
    expect(many('lamps', 'lamp')).toEqual([3, 4, 5]);
    expect(many('crossed', 'lamp')).toEqual([4, 5, 6]);
    expect(of('crossed').map((w) => strikesNeeded(w.params.links!))).toEqual([2, 3, 4]);
    expect(many('ember', 'lamp')).toEqual([2, 3, 4]);
    expect(many('plates', 'plate')).toEqual([2, 3, 4]);
    expect(many('plates', 'block')).toEqual([1, 2, 3]);
    expect(many('signs', 'block')).toEqual([2, 3, 4]);
    expect(many('bells', 'bell')).toEqual([3, 4, 5]);
    expect(of('echo').map((w) => w.params.order!.length)).toEqual([3, 5, 6]);
    const counts = of('count').map((w) => w.params.order![0]);
    expect(counts[2]).toBeGreaterThanOrEqual(counts[0]);
    expect(of('floor').map((w) => w.params.seconds)).toEqual([4, 2.6, 1.7]);
    expect(many('steps', 'flag')).toEqual([9, 14, 21]);
    expect(of('wisp').map((w) => w.params.reach)).toEqual([1.5, 1.25, 1.05]);
    expect(many('beam', 'mirror')).toEqual([2, 4, 6]);
    expect(many('impostor', 'statue')).toEqual([4, 6, 8]);
    expect(many('pairs', 'slab')).toEqual([6, 8, 12]);
    expect(many('skulls', 'skull')).toEqual([2, 3, 3]);
  });

  it('and says less: at most one scrap of paper to a room, and sometimes none', () => {
    for (const p of all) for (const w of p.ways!) expect(w.things.filter((t) => t.kind === 'scrap').length).toBeLessThanOrEqual(1);
    const scraps = [0, 1, 2].map((i) => all.filter((p) => p.ways![i].things.some((t) => t.kind === 'scrap')).length);
    expect(scraps[2]).toBeLessThan(all.length);
  });
});
