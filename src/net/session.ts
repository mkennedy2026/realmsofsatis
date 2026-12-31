/**
 * The seam multiplayer plugs into. The client only ever talks to a Session: it
 * hands over its player's input and draws whatever state comes back. LocalSession
 * runs the simulation in the browser; an online session would send the same
 * input to a server running the same Simulation and receive snapshots from it.
 */
import type { CollisionMap } from '../sim/collision';
import type { DifficultyId } from '../sim/data/difficulty';
import { LEVELS, deeperThan } from '../sim/dungeon/levels';
import type { Dungeon } from '../sim/dungeon/types';
import type { Vec } from '../sim/math';
import type { Actor, Bolt, ClassId, Gear, PlayerId, PlayerInput, SimEvent, WorldState } from '../sim/types';
import { begun } from '../sim/things';
import { Simulation, TICK, type Unlocked } from '../sim/world';

export interface Frame {
  events: SimEvent[];
  /** True once the input has reached the simulation, so one-off clicks can be forgotten. */
  consumed: boolean;
}

export interface Session {
  /** A new one each time a game starts. */
  readonly dungeon: Dungeon;
  readonly localId: PlayerId;
  readonly level: number;
  readonly state: WorldState;
  /** The map as the rules see it, for drawing lines of fire. */
  readonly map: CollisionMap;
  /** Advance by real time, in seconds. What is held stays held throughout; an answer or an order is heard once. */
  update(seconds: number, input: PlayerInput): Frame;
  /** Where to draw an actor right now, smoothed between ticks. */
  positionOf(actor: Actor): Vec;
  positionOfBolt(bolt: Bolt): Vec;
  /** Seconds until the last tick is shown in full: what is drawn is a little behind the rules. */
  readonly late: number;
  /** brought: what they come with, if not the usual for their class. unlocked: what they have earned outside, if not everything. */
  restart(difficulty: DifficultyId, classId: ClassId, brought?: Partial<Gear>, unlocked?: Unlocked): void;
  /** Changes who the local player is, or what they come with. Only possible in the camp, before anyone has gone in. */
  refit(classId: ClassId, brought?: Partial<Gear>, unlocked?: Unlocked): boolean;
}

export class LocalSession implements Session {
  readonly localId: PlayerId = 'local';
  /** The level as it was built, before it is furnished for a difficulty. */
  private built!: Dungeon;
  private sim!: Simulation;
  private behind = 0;
  /** Whether anyone has set foot in this dungeon yet. */
  private trodden = true;
  private readonly previous = new Map<number, Vec>();

  constructor(
    public level = 1,
    classId: ClassId = 'knight',
    brought?: Partial<Gear>,
    unlocked?: Unlocked,
  ) {
    this.restart('knight', classId, brought, unlocked);
  }

  get map(): CollisionMap {
    return this.sim.map;
  }

  get dungeon(): Dungeon {
    return this.sim.dungeon;
  }

  get state(): WorldState {
    return this.sim.state;
  }

  /** On from a level that has been won to the one below it, as the same hero. */
  descend(): boolean {
    const next = deeperThan(this.level);
    if (!next || this.state.phase !== 'victory') return false;
    const old = this.state.players[0];
    const { difficulty, stones } = this.state;
    this.level = next;
    this.trodden = true;
    this.restart(difficulty, old.classId);
    this.sim.carryOver(old);
    this.state.stones = stones;
    return true;
  }

  restart(difficulty: DifficultyId, classId: ClassId, brought?: Partial<Gear>, unlocked?: Unlocked): void {
    const { build, name } = LEVELS[this.level - 1];
    if (!build) throw new Error(`${name} has not been built yet`);
    const seed = () => (Math.random() * 0x7fffffff) | 0;
    // One that has only been seen from outside will still do.
    if (this.trodden) this.built = build(seed());
    this.trodden = false;
    this.sim = new Simulation(this.built, seed(), difficulty, this.level);
    this.sim.addPlayer(this.localId, classId, brought, unlocked);
    this.previous.clear();
    this.behind = 0;
  }

  refit(classId: ClassId, brought?: Partial<Gear>, unlocked?: Unlocked): boolean {
    if (begun(this.state)) return false;
    this.sim.replacePlayer(this.localId, classId, brought, unlocked);
    return true;
  }

  update(seconds: number, input: PlayerInput): Frame {
    const events: SimEvent[] = [];
    let consumed = false;
    // After a stall (a hidden tab, say) the game resumes; it does not fast-forward.
    this.behind = Math.min(this.behind + seconds, 0.1);
    while (this.behind >= TICK) {
      for (const a of [...this.state.players, ...this.state.enemies, ...this.state.servants]) this.previous.set(a.id, { x: a.x, y: a.y });
      events.push(...this.sim.step({ [this.localId]: input }));
      input = { ...input, choose: -1, order: null };
      this.behind -= TICK;
      this.trodden = true;
      consumed = true;
    }
    return { events, consumed };
  }

  get late(): number {
    return TICK - this.behind;
  }

  positionOfBolt(bolt: Bolt): Vec {
    const { late } = this;
    return { x: bolt.x - bolt.vx * late, y: bolt.y - bolt.vy * late };
  }

  positionOf(actor: Actor): Vec {
    const from = this.previous.get(actor.id);
    if (!from) return { x: actor.x, y: actor.y };
    const t = this.behind / TICK;
    return { x: from.x + (actor.x - from.x) * t, y: from.y + (actor.y - from.y) * t };
  }
}
