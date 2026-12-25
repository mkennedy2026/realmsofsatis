/** One puzzle room of a real dungeon, with nobody else about, and the computer player left to work it out. */
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import type { Dungeon, PuzzleKind } from '../src/sim/dungeon/types';
import type { DifficultyId } from '../src/sim/data/difficulty';
import { Nav } from '../src/sim/nav';
import { NO_INPUT, type ClassId, type PlayerInput } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { broken } from './invariants';
import { makeSolver } from './solver';

const built = new Map<number, Dungeon>();
export const dungeonOf = (seed: number): Dungeon => built.get(seed) ?? built.set(seed, buildDutchesDungeon(seed)).get(seed)!;

export interface Trial {
  solved: boolean;
  seconds: number;
  problem: string | null;
}

export function trial(seed: number, kind: PuzzleKind, difficulty: DifficultyId, classId: ClassId = 'knight', limit = 150): Trial {
  const sim = new Simulation(dungeonOf(seed), seed, difficulty);
  const me = sim.addPlayer('p1', classId);
  const spot = sim.dungeon.puzzles.find((p) => p.kind === kind)!;
  const room = sim.dungeon.rooms[spot.roomId];
  const nav = new Nav(sim.map);
  // Just inside the way in, which is wherever a walk from the road first gets to the room.
  const steps = nav.steps(sim.dungeon.playerSpawns[0].x, sim.dungeon.playerSpawns[0].y);
  let door = { x: spot.x, y: spot.y, far: Infinity };
  for (let y = room.y0; y <= room.y1; y++) {
    for (let x = room.x0; x <= room.x1; x++) {
      const far = steps(x + 0.5, y + 0.5);
      if (far >= 0 && far < door.far) door = { x: x + 0.5, y: y + 0.5, far };
    }
  }
  Object.assign(me, { x: door.x, y: door.y });
  const solve = makeSolver();
  for (let tick = 0; tick < limit * 60; tick++) {
    // Nothing else is under test here.
    sim.state.enemies = [];
    me.hp = me.maxHp;
    me.stamina = me.maxStamina;
    const input: PlayerInput = { ...NO_INPUT, aim: me.facing };
    const go = (angle: number) => {
      input.moveX = Math.cos(angle);
      input.moveY = Math.sin(angle);
    };
    const travel = (x: number, y: number) => {
      const to = nav.clearPath(me.x, me.y, x, y, me.radius) ? { x, y } : (nav.waypoint(me.x, me.y, x, y) ?? { x, y });
      go(Math.atan2(to.y - me.y, to.x - me.x));
    };
    solve(spot, { sim, me, input, travel, go });
    const events = sim.step({ p1: input });
    const problem = broken(sim, events);
    if (problem) return { solved: false, seconds: tick / 60, problem };
    if (sim.state.puzzles[spot.id].solved) return { solved: true, seconds: tick / 60, problem: null };
  }
  return { solved: false, seconds: limit, problem: null };
}
