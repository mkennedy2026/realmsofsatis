/**
 * The seam multiplayer plugs into. The client only ever talks to a Session: it
 * hands over its player's input and draws whatever state comes back. LocalSession
 * runs the simulation in the browser; an online session would send the same
 * input to a server running the same Simulation and receive snapshots from it.
 */
import type { CollisionMap } from '../sim/collision';
import type { DifficultyId } from '../sim/data/difficulty';
import { LEVELS } from '../sim/dungeon/levels';
import type { Dungeon } from '../sim/dungeon/types';
import type { Vec } from '../sim/math';
import { NO_INPUT, type Actor, type Bolt, type ClassId, type Gear, type PlayerId, type PlayerInput, type SimEvent, type WorldState } from '../sim/types';
import { Simulation, TICK } from '../sim/world';

export interface Frame {
  events: SimEvent[];
  /** True once the input has reached the simulation, so one-off clicks can be forgotten. */
  consumed: boolean;
}

export interface Session {
  /** A new one each time a game starts. */
  readonly dungeon: Dungeon;
  readonly localId: PlayerId;
  readonly state: WorldState;
  /** Advance by real time, in seconds. */
  update(seconds: number, input: PlayerInput): Frame;
  /** Where to draw an actor right now, smoothed between ticks. */
  positionOf(actor: Actor): Vec;
  positionOfBolt(bolt: Bolt): Vec;
  /** brought: what they come with, if not the usual for their class. */
  restart(difficulty: DifficultyId, classId: ClassId, brought?: Partial<Gear>): void;
}

export class LocalSession implements Session {
  readonly localId: PlayerId = 'local';
  dungeon!: Dungeon;
  private sim!: Simulation;
  private behind = 0;
  /** Whether anyone has set foot in this dungeon yet. */
  private trodden = true;
  private readonly previous = new Map<number, Vec>();

  constructor(
    readonly level = 1,
    classId: ClassId = 'knight',
    brought?: Partial<Gear>,
  ) {
    this.restart('knight', classId, brought);
  }

  /** The map as the rules see it, for drawing lines of fire. */
  get map(): CollisionMap {
    return this.sim.map;
  }

  get state(): WorldState {
    return this.sim.state;
  }

  restart(difficulty: DifficultyId, classId: ClassId, brought?: Partial<Gear>): void {
    const { build, name } = LEVELS[this.level - 1];
    if (!build) throw new Error(`${name} has not been built yet`);
    const seed = () => (Math.random() * 0x7fffffff) | 0;
    // One that has only been seen from outside will still do.
    if (this.trodden) this.dungeon = build(seed());
    this.trodden = false;
    this.sim = new Simulation(this.dungeon, seed(), difficulty, this.level);
    this.sim.addPlayer(this.localId, classId, brought);
    this.previous.clear();
    this.behind = 0;
  }

  update(seconds: number, input: PlayerInput): Frame {
    const events: SimEvent[] = [];
    let consumed = false;
    // After a stall (a hidden tab, say) the game resumes; it does not fast-forward.
    this.behind = Math.min(this.behind + seconds, 0.1);
    while (this.behind >= TICK) {
      for (const a of [...this.state.players, ...this.state.enemies]) this.previous.set(a.id, { x: a.x, y: a.y });
      events.push(...this.sim.step({ [this.localId]: input ?? NO_INPUT }));
      this.behind -= TICK;
      this.trodden = true;
      consumed = true;
    }
    return { events, consumed };
  }

  positionOfBolt(bolt: Bolt): Vec {
    const late = TICK - this.behind;
    return { x: bolt.x - bolt.vx * late, y: bolt.y - bolt.vy * late };
  }

  positionOf(actor: Actor): Vec {
    const from = this.previous.get(actor.id);
    if (!from) return { x: actor.x, y: actor.y };
    const t = this.behind / TICK;
    return { x: from.x + (actor.x - from.x) * t, y: from.y + (actor.y - from.y) * t };
  }
}
