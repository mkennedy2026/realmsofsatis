import { expect, it } from 'vitest';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { HINTS } from '../src/sim/data/hints';
import { PUZZLES } from '../src/sim/dungeon/puzzles';
import { NO_INPUT } from '../src/sim/types';
import { Simulation } from '../src/sim/world';

it('leaves an interactable hint off the hazard grid in every Dutches puzzle and keeps fragments out', () => {
  const kinds = new Set<string>();
  for (let seed = 1; seed <= 24; seed++) {
    const d = buildDutchesDungeon(seed);
    for (const difficulty of ['squire', 'knight', 'lord'] as const) {
      const sim = new Simulation(d, d.seed, difficulty);
      const player = sim.addPlayer('p1');
      for (const p of sim.dungeon.puzzles) {
        const label = `${seed}: ${difficulty} ${p.kind}`;
        kinds.add(p.kind);
        const scraps = sim.state.things.filter(t => t.of === p.id && t.kind === 'scrap');
        expect(scraps, label).toHaveLength(1);
        const [hint] = scraps;
        expect(HINTS[p.kind][hint.mark], label).toBeTruthy();
        expect(sim.map.isFree(hint.x, hint.y, player.radius), label).toBe(true);
        const g = p.grid;
        if (g) expect(hint.x >= g.x0 && hint.x < g.x1 + 1 && hint.y >= g.y0 && hint.y < g.y1 + 1, label).toBe(false);
        Object.assign(player, { x: hint.x, y: hint.y, kx: 0, ky: 0, useHeld: false });
        expect(sim.step({ p1: { ...NO_INPUT, use: true } }), label).toContainEqual({ type: 'scrap', actorId: player.id, puzzle: p.id, mark: hint.mark });
      }
      expect(sim.state.chests.some(c => c.kind === 'fragment' && sim.dungeon.rooms[c.roomId]?.role === 'puzzle')).toBe(false);
    }
  }
  expect([...kinds].sort()).toEqual(Object.keys(PUZZLES).sort());
}, 120_000);
