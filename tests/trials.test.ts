/** Every kind of puzzle, on every difficulty, solved in a real dungeon by the computer player with nothing but a person's buttons. */
import { describe, expect, it } from 'vitest';
import { strikesNeeded } from '../src/sim/dungeon/puzzles';
import type { PuzzleSpot } from '../src/sim/dungeon/types';
import type { PuzzleContext } from '../src/sim/puzzles/common';
import { PEEK, mindPairs, turnSlab } from '../src/sim/puzzles/finds';
import type { SimEvent, Thing } from '../src/sim/types';
import { strikeThings } from '../src/sim/loot';
import { Simulation, TICK } from '../src/sim/world';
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

describe('the paired stones', () => {
  it('all turn back over at one wrong stone, those already paired too', () => {
    const things = [0, 0, 1, 2].map((mark, k) => ({ id: k + 1, kind: 'slab', of: 0, mark, on: false, x: k, y: 0, roomId: 0 }));
    const ctx = { state: { things }, events: [], dt: PEEK } as unknown as PuzzleContext;
    const spot = { id: 0 } as PuzzleSpot;
    const now = { solved: false, step: 0, left: 0, rest: 0, known: false, round: 0 };
    const up = () => things.map((t) => t.on);
    for (const t of things) turnSlab(spot, now, t as unknown as Thing, ctx);
    expect(up()).toEqual([true, true, true, true]);
    mindPairs(spot, now, ctx);
    expect(up()).toEqual([false, false, false, false]);
  });
});

describe('barrels and boxes', () => {
  it('break when struck, stand in the way no longer, and now and then hold coins or a flask', () => {
    const found = { coins: 0, flask: 0, none: 0 };
    let broken = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new Simulation(dungeonOf(seed), seed, 'knight', 1);
      sim.addPlayer('p', 'knight');
      const me = sim.state.players[0];
      for (const prop of sim.map.dungeon.props) {
        if (prop.kind !== 'barrel' && prop.kind !== 'crate') continue;
        const events: SimEvent[] = [];
        const [flasks, lying] = [me.flasks, sim.state.phials.length];
        Object.assign(me, { x: prop.x - 0.8, y: prop.y, facing: 0 });
        strikeThings(me, 1, 1, { state: sim.state, map: sim.map, events, wake: () => {} });
        for (const e of events) {
          if (e.type !== 'smashed') continue;
          broken++;
          found[e.found ?? 'none']++;
        }
        const coins = events.filter((e) => e.type === 'coins');
        for (const c of coins) expect((c as { amount: number }).amount).toBeGreaterThanOrEqual(5);
        for (const c of coins) expect((c as { amount: number }).amount).toBeLessThanOrEqual(10);
        expect(me.flasks, 'into nobody\'s hand').toBe(flasks);
        expect(sim.state.phials.length - lying).toBe(events.filter((e) => e.type === 'smashed' && e.found === 'flask').length);
        expect((sim.map.propsAt(Math.floor(prop.x), Math.floor(prop.y)) ?? []).some((c) => c.x === prop.x && c.y === prop.y)).toBe(false);
      }
    }
    const share = (found.coins + found.flask) / broken;
    expect(broken).toBeGreaterThan(100);
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.3);
    expect(Math.min(found.coins, found.flask)).toBeGreaterThan(0);
  });
});

describe('a held blow', () => {
  it('drains stamina while it is held, and the arm gives out in the end', () => {
    const sim = new Simulation(dungeonOf(1), 1, 'knight', 1);
    sim.addPlayer('p', 'knight');
    const me = () => sim.state.players[0];
    const hold = { moveX: 0, moveY: 0, aim: 0, attack: true, block: false, dodge: false, drink: false, ability: false, use: false, choose: -1, order: null };
    const seen: number[] = [];
    let ticks = 0;
    do {
      sim.step({ p: hold });
      if (me().action === 'charge') seen.push(me().stamina);
      ticks++;
    } while (ticks < 60 * 30 && !(seen.length && me().action !== 'charge'));
    expect(me().action).toBe('idle');
    expect(seen[seen.length - 1]).toBeLessThan(seen[0] - 30);
    expect(ticks * TICK).toBeGreaterThan(3);
    expect(ticks * TICK).toBeLessThan(15);
  });
});
