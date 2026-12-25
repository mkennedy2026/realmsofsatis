/** How the computer player works out the puzzles, by itself and with nothing but the buttons a person has. */
import type { PuzzleSpot } from '../src/sim/dungeon/types';
import { dist } from '../src/sim/math';
import type { PlayerInput, PlayerState, Thing } from '../src/sim/types';
import type { Simulation } from '../src/sim/world';

export interface Hands {
  sim: Simulation;
  me: PlayerState;
  input: PlayerInput;
  travel(x: number, y: number): void;
  go(angle: number): void;
}

interface Tile {
  x: number;
  y: number;
}

const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** The pushes that take a block home, each with the tile to push it from, or null if there are none. */
export function pushes(sim: Simulation, spot: PuzzleSpot, block: Thing, plate: Thing, me: Tile): { from: Tile; to: Tile }[] | null {
  const room = sim.dungeon.rooms[spot.roomId];
  const others = sim.state.things.filter((t) => t.kind === 'block' && t !== block);
  const key = (t: Tile) => t.y * 4096 + t.x;
  const clear = (t: Tile) => t.x >= room.x0 && t.x <= room.x1 && t.y >= room.y0 && t.y <= room.y1 && (sim.map.isOpen(t.x, t.y) || (Math.floor(block.x) === t.x && Math.floor(block.y) === t.y)) && sim.map.vacant(t.x, t.y) && !others.some((o) => Math.floor(o.x) === t.x && Math.floor(o.y) === t.y);
  const reach = (from: Tile, stone: Tile) => {
    const seen = new Set([key(from)]);
    const queue = [from];
    for (const at of queue) {
      for (const [dx, dy] of WAYS) {
        const next = { x: at.x + dx, y: at.y + dy };
        if (seen.has(key(next)) || key(next) === key(stone) || !clear(next)) continue;
        seen.add(key(next));
        queue.push(next);
      }
    }
    return seen;
  };
  interface Step {
    stone: Tile;
    who: Tile;
    back: Step | null;
  }
  const start: Step = { stone: { x: Math.floor(block.x), y: Math.floor(block.y) }, who: { x: Math.floor(me.x), y: Math.floor(me.y) }, back: null };
  const goal = { x: Math.floor(plate.x), y: Math.floor(plate.y) };
  const seen = new Set<string>();
  const queue = [start];
  for (const at of queue) {
    if (key(at.stone) === key(goal)) {
      const out: { from: Tile; to: Tile }[] = [];
      for (let s: Step = at; s.back; s = s.back) out.unshift({ from: { x: 2 * s.back.stone.x - s.stone.x, y: 2 * s.back.stone.y - s.stone.y }, to: s.stone });
      return out;
    }
    const able = reach(at.who, at.stone);
    for (const [dx, dy] of WAYS) {
      const next = { x: at.stone.x + dx, y: at.stone.y + dy };
      const from = { x: at.stone.x - dx, y: at.stone.y - dy };
      const id = `${key(next)}:${dx}${dy}`;
      if (seen.has(id) || !clear(next) || !able.has(key(from))) continue;
      seen.add(id);
      queue.push({ stone: next, who: at.stone, back: at });
    }
  }
  return null;
}

/** The order that makes the shortest round of these. */
function round(from: { x: number; y: number }, spots: Thing[]): Thing[] {
  const walk = (at: { x: number; y: number }, left: Thing[]): { long: number; way: Thing[] } =>
    left.length ? left.map((n) => ((r) => ({ long: r.long + dist(at.x, at.y, n.x, n.y), way: [n, ...r.way] }))(walk(n, left.filter((o) => o !== n)))).reduce((a, b) => (b.long < a.long ? b : a)) : { long: 0, way: [] };
  return walk(from, spots).way;
}

export function makeSolver() {
  /** Pushes still to do, for the block being moved. */
  let plan: { block: number; steps: { from: Tile; to: Tile }[] } | null = null;
  let lamps: number[] = [];
  let ready = false;
  let along = 0;

  /** Does the next thing towards solving a puzzle. False if it does not know how. */
  return (spot: PuzzleSpot, hands: Hands): boolean => {
    const { sim, me, input, travel, go } = hands;
    const { state } = sim;
    const now = state.puzzles[spot.id];
    const parts = (kind: Thing['kind']) => state.things.filter((t) => t.roomId === spot.roomId && t.kind === kind);
    const strike = (t: Thing) => {
      input.aim = Math.atan2(t.y - me.y, t.x - me.x);
      if (dist(me.x, me.y, t.x, t.y) > 1.25) travel(t.x, t.y);
      else if (me.action !== 'attack') input.attack = !me.attackHeld;
    };

    if (spot.kind === 'lamps') {
      const all = parts('lamp');
      if (!all.some((l) => l.on)) {
        // From whichever end is best, not from whichever is nearest.
        if (!lamps.length || all.length !== lamps.length) {
          const ways = all.map((first) => [first, ...round(first, all.filter((l) => l !== first))]);
          const long = (w: Thing[]) => w.slice(1).reduce((n, t, i) => n + dist(t.x, t.y, w[i].x, w[i].y), 0);
          lamps = ways.reduce((a, b) => (long(b) < long(a) ? b : a)).map((l) => l.id);
        }
      }
      const next = lamps.map((id) => all.find((l) => l.id === id)!).find((l) => l && !l.on);
      if (next) strike(next);
      return true;
    }
    if (spot.kind === 'bells') {
      if (!now.known) {
        const slab = state.things.find((t) => t.kind === 'tablet' && sim.dungeon.puzzles[t.mark] === spot);
        if (!slab) return false;
        input.aim = Math.atan2(slab.y - me.y, slab.x - me.x);
        if (dist(me.x, me.y, slab.x, slab.y) < 1.2) input.use = !me.useHeld;
        else travel(slab.x, slab.y + 1);
        return true;
      }
      const next = parts('bell').find((t) => t.mark === spot.order[now.step]);
      if (next) strike(next);
      return true;
    }
    if (spot.kind === 'floor') {
      const { path, x0, x1, y0, y1 } = spot.grid!;
      const on = me.y < y1 + 1 && me.y >= y0 && me.x >= x0 && me.x < x1 + 1;
      if (!now.step || !ready) {
        along = 0;
        const [x, y] = [path[0].x + 0.5, y1 + 1.6];
        if (on) go(Math.PI / 2);
        else if (dist(me.x, me.y, x, y) > 0.12) travel(x, y);
        ready = now.step === 1 && !on && dist(me.x, me.y, x, y) < 0.2;
        return true;
      }
      const to = along < path.length ? { x: path[along].x + 0.5, y: path[along].y + 0.5 } : { x: path.at(-1)!.x + 0.5, y: y0 - 0.8 };
      if (dist(me.x, me.y, to.x, to.y) < 0.12) along++;
      const pace = Math.min(1, dist(me.x, me.y, to.x, to.y) * 5 + 0.2);
      const angle = Math.atan2(to.y - me.y, to.x - me.x);
      input.moveX = Math.cos(angle) * pace;
      input.moveY = Math.sin(angle) * pace;
      return true;
    }
    // Weights: each block home in turn, and then stand on whichever plate is left.
    const [plates, blocks] = [parts('plate'), parts('block')];
    const home = (b: Thing, i: number) => dist(b.x, b.y, plates[i].x, plates[i].y) < 0.1;
    const i = blocks.findIndex((b, k) => !home(b, k));
    if (i < 0) {
      const last = plates[blocks.length];
      travel(last.x, last.y);
      return true;
    }
    const block = blocks[i];
    const at = { x: Math.floor(block.x), y: Math.floor(block.y) };
    const inside = sim.dungeon.rooms[spot.roomId];
    if (me.x < inside.x0 || me.x > inside.x1 + 1 || me.y < inside.y0 || me.y > inside.y1 + 1) {
      plan = null;
      travel(spot.x, spot.y);
      return true;
    }
    if (plan?.block === block.id && plan.steps.length && plan.steps[0].to.x === at.x && plan.steps[0].to.y === at.y) plan.steps.shift();
    const first = plan?.block === block.id ? plan.steps[0] : undefined;
    if (!first || Math.abs(first.to.x - at.x) + Math.abs(first.to.y - at.y) !== 1) {
      const steps = pushes(sim, spot, block, plates[i], me);
      if (!steps) return false;
      plan = { block: block.id, steps };
    }
    const { from, to } = plan!.steps[0] ?? { from: at, to: at };
    const [fx, fy] = [from.x + 0.5, from.y + 0.5];
    const [dx, dy] = [to.x - at.x, to.y - at.y];
    const beside = Math.abs(dx ? me.y - fy : me.x - fx) < 0.3 && (dx ? (at.x - from.x) * (block.x - me.x) : (at.y - from.y) * (block.y - me.y)) > 0 && dist(me.x, me.y, fx, fy) < 0.8;
    if (beside) go(Math.atan2(dy, dx));
    else travel(fx, fy);
    return true;
  };
}
