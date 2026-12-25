/** One bare room to try things out in, 24 by 16, with a smaller one below it that is never empty, so that the game goes on. */
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import type { BoonId } from '../src/sim/data/boons';
import type { EliteId, ModId } from '../src/sim/data/hazards';
import type { Dungeon, Room } from '../src/sim/dungeon/types';
import { NO_INPUT, type ClassId, type EnemyTypeId, type PlayerInput, type SimEvent } from '../src/sim/types';
import { Simulation, type Unlocked } from '../src/sim/world';
import { broken } from './invariants';

export type Foe = [type: EnemyTypeId, x: number, y: number, more?: { elite?: EliteId; wave?: number }];

export interface Setting extends Unlocked {
  classId?: ClassId;
  foes?: Foe[];
  boons?: BoonId[];
  mod?: ModId;
  role?: Room['role'];
  depth?: number;
  locks?: boolean;
  at?: { x: number; y: number };
  /** Foes stand still and do nothing. */
  still?: boolean;
  build?: (b: DungeonBuilder, room: number) => void;
  seed?: number;
}

/** The big room's corners: x 6 to 29, y 5 to 20. */
export const ROOM = { x0: 6, y0: 5, x1: 29, y1: 20 };

export function arena({ classId = 'knight', foes = [], boons = [], mod, role, depth, locks, at = { x: 18, y: 13 }, still = false, build, seed = 3, ...unlocked }: Setting = {}) {
  const b = new DungeonBuilder(40, 44);
  const below = b.room('Below', 10, 28, 25, 34);
  const room = b.room('Room', ROOM.x0, ROOM.y0, ROOM.x1, ROOM.y1, undefined, undefined, { ...(mod ? { mod } : {}), ...(role ? { role } : {}), ...(depth ? { depth } : {}) });
  b.carve(16, 21, 19, 27);
  if (locks) b.barrier('bars', 16, 21, 19, 21, room);
  for (let i = 0; i < 4; i++) b.playerSpawn(16 + i, 31);
  for (const [type, x, y, more] of foes) b.enemy(type, x, y, room, Math.PI / 2, more);
  b.enemy('skeleton', 11, 33, below, 0);
  build?.(b, room);
  const d: Dungeon = b.build();
  const sim = new Simulation(d, seed);
  const me = sim.addPlayer('p1', classId, {}, unlocked);
  Object.assign(me, at);
  me.boons.push(...boons);
  const hosts = sim.state.enemies.filter((e) => e.roomId === room);
  const calm = () => {
    if (still) for (const e of sim.state.enemies) Object.assign(e, { cooldown: 9, think: 9, trick: 9, targetId: null, moving: false });
  };
  const step = (seconds: number, input: Partial<PlayerInput> | ((t: number) => Partial<PlayerInput>) = {}, watch: () => void = () => {}) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      const homes = still ? sim.state.enemies.map((e) => ({ e, x: e.x, y: e.y })) : [];
      calm();
      const now = sim.step({ p1: { ...NO_INPUT, aim: me.facing, ...(typeof input === 'function' ? input(i / 60) : input) } });
      for (const { e, x, y } of homes) if (e.action !== 'dead') Object.assign(e, { x, y, kx: 0, ky: 0 });
      const problem = broken(sim, now);
      if (problem) throw new Error(problem);
      events.push(...now);
      watch();
    }
    return events;
  };
  /** Presses something for a moment, and then lets go and waits. */
  const press = (input: Partial<PlayerInput>, wait = 0.6) => [...step(1 / 60, input), ...step(wait, input.aim === undefined ? {} : { aim: input.aim })];
  return { sim, me, d, room, foes: hosts, step, press };
}

export const count = (events: readonly SimEvent[], type: SimEvent['type']): number => events.filter((e) => e.type === type).length;
export const only = <T extends SimEvent['type']>(events: readonly SimEvent[], type: T) => events.filter((e): e is SimEvent & { type: T } => e.type === type);
