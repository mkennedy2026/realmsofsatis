/** How the computer player works out the puzzles, by itself and with nothing but the buttons a person has. */
import type { PuzzleSpot } from '../src/sim/dungeon/types';
import { dist } from '../src/sim/math';
import { pushPath, type Square } from '../src/sim/push';
import { trace } from '../src/sim/beam';
import { STRIDE } from '../src/sim/dungeon/puzzles';
import { STRUCK, spikeUp } from '../src/sim/puzzles';
import type { PlayerInput, PlayerState, Thing } from '../src/sim/types';
import type { Simulation } from '../src/sim/world';

export interface Hands {
  sim: Simulation;
  me: PlayerState;
  input: PlayerInput;
  travel(x: number, y: number): void;
  go(angle: number): void;
}

type Tile = Square;

/** The pushes that take a block home, each with the tile to push it from, or null if there are none. */
export function pushes(sim: Simulation, spot: PuzzleSpot, block: Thing, plate: Thing, me: Tile) {
  const room = sim.dungeon.rooms[spot.roomId];
  const others = sim.state.things.filter((t) => t.kind === 'block' && t !== block);
  const clear = (t: Tile) => t.x >= room.x0 && t.x <= room.x1 && t.y >= room.y0 && t.y <= room.y1 && (sim.map.isOpen(t.x, t.y) || (Math.floor(block.x) === t.x && Math.floor(block.y) === t.y)) && sim.map.vacant(t.x, t.y) && !others.some((o) => Math.floor(o.x) === t.x && Math.floor(o.y) === t.y);
  const tile = (p: { x: number; y: number }) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
  return pushPath(clear, tile(block), tile(plate), tile(me));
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
  /** The flags of the penance floor, in the order to tread them, and how far along getting to the first. */
  let tread: number[] = [];
  let lead: { x: number; y: number }[] = [];
  let running = false;

  /** Does the next thing towards solving a puzzle. False if it does not know how. */
  return (spot: PuzzleSpot, hands: Hands): boolean => {
    const { sim, me, input, travel, go } = hands;
    const { state } = sim;
    const now = state.puzzles[spot.id];
    const parts = (kind: Thing['kind']) => state.things.filter((t) => t.of === spot.id && t.kind === kind);
    /** Stands by a thing, on the side away from its neighbours, and strikes it. */
    const strike = (t: Thing) => {
      input.aim = Math.atan2(t.y - me.y, t.x - me.x);
      const near = state.things.filter((o) => o !== t && STRUCK.has(o.kind) && dist(o.x, o.y, t.x, t.y) < 3.6).sort((a, b) => dist(a.x, a.y, t.x, t.y) - dist(b.x, b.y, t.x, t.y))[0];
      const away = near ? Math.atan2(t.y - near.y, t.x - near.x) : null;
      const at = away === null ? t : { x: t.x + Math.cos(away) * 1.05, y: t.y + Math.sin(away) * 1.05 };
      const there = away === null || !sim.map.isFree(at.x, at.y, me.radius) ? dist(me.x, me.y, t.x, t.y) <= 1.3 : dist(me.x, me.y, at.x, at.y) < 0.25;
      if (!there) travel(away === null || !sim.map.isFree(at.x, at.y, me.radius) ? t.x : at.x, away === null || !sim.map.isFree(at.x, at.y, me.radius) ? t.y : at.y);
      else if (me.action !== 'attack') input.attack = !me.attackHeld;
    };
    /** Walks onto a thing and uses it. */
    const take = (t: { x: number; y: number }) => {
      input.aim = Math.atan2(t.y - me.y, t.x - me.x);
      if (dist(me.x, me.y, t.x, t.y) > 1.1) travel(t.x, t.y);
      else input.use = !me.useHeld;
    };
    const straight = (to: { x: number; y: number }) => {
      const d = dist(me.x, me.y, to.x, to.y);
      const pace = Math.min(1, d * 5 + 0.2);
      const angle = Math.atan2(to.y - me.y, to.x - me.x);
      input.moveX = Math.cos(angle) * pace;
      input.moveY = Math.sin(angle) * pace;
      return d;
    };

    switch (spot.kind) {
      case 'lamps': {
        const all = parts('lamp');
        if (!all.some((l) => l.on) && (!lamps.length || !all.some((l) => l.id === lamps[0]))) {
          // From whichever end is best, not from whichever is nearest.
          const ways = all.map((first) => [first, ...round(first, all.filter((l) => l !== first))]);
          const long = (w: Thing[]) => w.slice(1).reduce((n, t, i) => n + dist(t.x, t.y, w[i].x, w[i].y), 0);
          lamps = ways.reduce((a, b) => (long(b) < long(a) ? b : a)).map((l) => l.id);
        }
        const next = lamps.map((id) => all.find((l) => l.id === id)!).find((l) => l && !l.on);
        if (next) strike(next);
        return true;
      }
      case 'crossed': {
        const all = parts('lamp').sort((a, b) => a.mark - b.mark);
        const n = all.length;
        const turns = all.map((l) => spot.links[l.mark].reduce((m, j) => m | (1 << j), 1 << l.mark));
        const dark = all.reduce((m, l) => m | (l.on ? 0 : 1 << l.mark), 0);
        let best: number[] | null = null;
        for (let pick = 0; pick < 1 << n; pick++) {
          const chosen = all.map((_, i) => i).filter((i) => pick & (1 << i));
          if (chosen.reduce((m, i) => m ^ turns[i], 0) === dark && (!best || chosen.length < best.length)) best = chosen;
        }
        if (!best?.length) return false;
        strike(all[best[0]]);
        return true;
      }
      case 'ember': {
        const cold = parts('lamp').filter((l) => !l.on).sort((a, b) => dist(me.x, me.y, a.x, a.y) - dist(me.x, me.y, b.x, b.y));
        if (!cold.length) return true;
        strike(now.round === me.id && now.left > 0.5 ? cold[0] : parts('hearth')[0]);
        return true;
      }
      case 'bells': {
        if (!now.known) {
          const slab = state.things.find((t) => t.kind === 'tablet' && sim.dungeon.puzzles[t.mark] === spot);
          if (!slab) return false;
          if (dist(me.x, me.y, slab.x, slab.y) < 1.2) take(slab);
          else travel(slab.x, slab.y + 1);
          return true;
        }
        const next = parts('bell').find((t) => t.mark === spot.order[now.step]);
        if (next) strike(next);
        return true;
      }
      case 'echo': {
        if (!now.round) return travel(spot.x, spot.y), true;
        if (now.left > 0 || me.action === 'attack') return true;
        strike(parts('bell').find((t) => t.mark === spot.order[now.step])!);
        return true;
      }
      case 'count': {
        if (now.step < spot.order[0]) strike(parts('bell')[0]);
        return true;
      }
      case 'floor': {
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
        if (straight(to) < 0.12) along++;
        return true;
      }
      case 'steps': {
        const flags = parts('flag');
        const next = (a: Thing, b: Thing) => dist(a.x, a.y, b.x, b.y) <= STRIDE * 1.2;
        const [x0, x1, y0, y1] = [Math.min(...flags.map((f) => f.x)) - 1.3, Math.max(...flags.map((f) => f.x)) + 1.3, Math.min(...flags.map((f) => f.y)) - 1.3, Math.max(...flags.map((f) => f.y)) + 1.3];
        const r = sim.dungeon.rooms[spot.roomId];
        if (me.x < r.x0 || me.x > r.x1 + 1 || me.y < r.y0 || me.y > r.y1 + 1) {
          lead = [];
          travel(x0, y1);
          return true;
        }
        if (!now.step) {
          const long = (path: Thing[]): Thing[] | null => (path.length === flags.length ? path : flags.filter((f) => !path.includes(f) && next(path.at(-1)!, f)).reduce<Thing[] | null>((got, f) => got ?? long([...path, f]), null));
          if (!lead.length) {
            // Only a flag on the outside can be stepped on to without treading another on the way.
            const outer = flags.filter((f) => f.x < x0 + 1.4 || f.x > x1 - 1.4 || f.y < y0 + 1.4 || f.y > y1 - 1.4);
            const path = outer.map((f) => long([f])).find(Boolean);
            if (!path) return false;
            tread = path.map((f) => f.id);
            const [a] = path;
            const door = a.y > y1 - 1.4 ? { x: a.x, y: y1 } : a.y < y0 + 1.4 ? { x: a.x, y: y0 } : a.x < x0 + 1.4 ? { x: x0, y: a.y } : { x: x1, y: a.y };
            // Round the outside to the point beside it: by the nearest corner of the ring first.
            const corners = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }];
            const from = corners.reduce((p, q) => (dist(me.x, me.y, q.x, q.y) < dist(me.x, me.y, p.x, p.y) ? q : p));
            const shared = door.x === from.x || door.y === from.y;
            lead = [from, ...(shared ? [] : [door.x === x0 || door.x === x1 ? { x: door.x, y: from.y } : { x: from.x, y: door.y }]), door, a];
          }
          // Round the outside to the point beside the first flag, and then on to it.
          if (lead.length > 1 && dist(me.x, me.y, lead[0].x, lead[0].y) < 0.2) lead.shift();
          straight(lead[0]);
          along = 0;
          return true;
        }
        lead = [];
        const at = flags.find((f) => f.id === now.step)!;
        const follow = flags.find((f) => f.id === tread[tread.indexOf(at.id) + 1]);
        if (follow) straight(follow);
        return true;
      }
      case 'waves': {
        const { x0, x1, y0, y1 } = spot.grid!;
        const mid = (x0 + x1 + 1) / 2;
        const lever = parts('lever')[0];
        const on = me.y < y1 + 1 && me.y >= y0;
        if (me.y < y0) return take(lever), true;
        if (!on && !running) {
          if (dist(me.x, me.y, mid, y1 + 1.5) > 0.2) travel(mid, y1 + 1.5);
          // Set off the moment the southmost row has gone down, and follow the wave up.
          running = dist(me.x, me.y, mid, y1 + 1.5) <= 0.2 && !spikeUp(spot, now.left, y1) && spikeUp(spot, now.left - 0.06, y1);
          if (!running) return true;
        }
        straight({ x: mid, y: y0 - 0.8 });
        if (me.y < y0) running = false;
        return true;
      }
      case 'wisp': {
        const [wisp] = parts('wisp');
        if (dist(me.x, me.y, wisp.x, wisp.y) > 0.4) travel(wisp.x, wisp.y);
        return true;
      }
      case 'beam': {
        const mirrors = parts('mirror').sort((a, b) => a.mark - b.mark);
        const others = state.things.filter((t) => t.of === spot.id && t.kind !== 'mirror');
        let best: Thing[] | null = null;
        for (let pick = 0; pick < 1 << mirrors.length; pick++) {
          const set = mirrors.map((m, i) => ({ ...m, on: !!(pick & (1 << i)) }));
          if (!trace([...others, ...set]).hit) continue;
          const wrong = mirrors.filter((m, i) => m.on !== set[i].on);
          if (!best || wrong.length < best.length) best = wrong;
        }
        if (!best?.length) return false;
        strike(best[0]);
        return true;
      }
      case 'impostor': {
        const which = parts('statue').find((t) => t.mark === spot.order[0]);
        if (which) strike(which);
        return true;
      }
      case 'pairs': {
        if (now.rest > 0) return true;
        const slabs = parts('slab');
        const first = slabs.find((s) => s.id === now.step);
        const next = first ? slabs.find((s) => s !== first && !s.on && s.mark === first.mark) : slabs.find((s) => !s.on);
        if (!next) return true;
        if (dist(me.x, me.y, next.x, next.y) > 0.3) travel(next.x, next.y);
        else input.use = !me.useHeld;
        return true;
      }
      case 'skulls': {
        const [skull] = parts('skull').sort((a, b) => dist(me.x, me.y, a.x, a.y) - dist(me.x, me.y, b.x, b.y));
        if (skull) {
          if (dist(me.x, me.y, skull.x, skull.y) > 0.4) travel(skull.x, skull.y);
          else input.use = !me.useHeld;
        } else {
          const box = parts('ossuary')[0];
          if (dist(me.x, me.y, box.x, box.y) > 1.4) travel(box.x, box.y + 1.2);
          else input.use = !me.useHeld;
        }
        return true;
      }
    }
    // Weights: each block home in turn, and then stand on whichever plate is left.
    const [plates, blocks] = [parts('plate'), parts('block')];
    const goal = (i: number) => (spot.kind === 'signs' ? plates.find((p) => p.mark === blocks[i].mark)! : plates[i]);
    const i = blocks.findIndex((b, k) => dist(b.x, b.y, goal(k).x, goal(k).y) > 0.1);
    if (i < 0) {
      const last = plates[blocks.length];
      if (last) travel(last.x, last.y);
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
      const steps = pushes(sim, spot, block, goal(i), me);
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
