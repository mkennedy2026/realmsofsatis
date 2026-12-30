import { expect, it } from 'vitest';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { Tile } from '../src/sim/dungeon/types';
import { updateOpenings } from '../src/sim/loot';
import { Nav } from '../src/sim/nav';
import { Simulation } from '../src/sim/world';

it('generates a roughly 1.5x throne floor and an open route through the boss gate', { timeout: 60_000 }, () => {
  const floors: number[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const d = buildDongsDepths(seed);
    const hall = d.rooms.find(r => r.role === 'hall')!;
    let floor = 0;
    for (let y = hall.y0; y <= hall.y1; y++) for (let x = hall.x0; x <= hall.x1; x++) {
      if (d.tiles[y * d.width + x] === Tile.Flagstone) floor++;
    }
    // The old 26–28 x 18–19 plan lost 12–40 corner tiles (~477 floor tiles on average).
    expect(floor, `seed ${seed}`).toBeGreaterThanOrEqual(664);
    expect(floor, `seed ${seed}`).toBeLessThan(800);
    floors.push(floor);
    const sim = new Simulation(d, seed, 'knight', 2);
    const me = sim.addPlayer('p1');
    const gate = d.barriers.find(b => b.kind === 'gate')!;
    sim.state.opened.push(gate.id);
    updateOpenings(sim.state, sim.map);
    Object.assign(me, { x: (gate.x0 + gate.x1 + 1) / 2, y: gate.y1 + 1.6 });
    expect(sim.map.isFree(me.x, me.y, me.radius)).toBe(true);
    expect(new Nav(sim.map).reachable(me.x, me.y, d.exit!.x, d.exit!.y)).toBe(true);
  }
  const average = floors.reduce((sum, floor) => sum + floor, 0) / floors.length;
  expect(average / 477).toBeGreaterThan(1.45);
  expect(average / 477).toBeLessThan(1.56);
});
