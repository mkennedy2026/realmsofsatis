/**
 * A Session played on someone's host program. The host alone decides what happens; this sends it
 * the player's input and draws what comes back. So that your own hero answers at once, their
 * movement is also worked out here, then put right by what the host says.
 */
import type { Character, Training } from '../meta/characters';
import { slideFromKnockback } from '../sim/actor';
import type { CollisionMap } from '../sim/collision';
import type { DifficultyId } from '../sim/data/difficulty';
import { LEVELS } from '../sim/dungeon/levels';
import type { Dungeon } from '../sim/dungeon/types';
import { updateOpenings } from '../sim/loot';
import type { Vec } from '../sim/math';
import { updatePlayer } from '../sim/player';
import { begun } from '../sim/things';
import type { Actor, Bolt, ClassId, Gear, PlayerId, PlayerInput, PlayerState, SimEvent, WorldState } from '../sim/types';
import { Simulation, TICK, type Unlocked } from '../sim/world';
import type { Loadout, Member, Patch, ToHost, ToPlayer } from './protocol';
import type { Frame, Session } from './session';

export interface Line {
  send(message: ToHost): void;
}

/** How far behind the newest news others are drawn, in ticks, so that there is nearly always something to move towards. */
const BEHIND = 7;
/** A correction further than this is jumped to, not slid to. */
const SNAP = 1.5;

/** A list of actors with the news applied. Those it has nothing new about are kept as they are. */
function patched<T extends { id: number }>(list: T[], { ids, each }: Patch): T[] {
  const by = new Map(list.map((a) => [a.id, a]));
  const next = ids ? ids.map((id) => by.get(id) ?? by.set(id, { id } as T).get(id)!) : list;
  for (const news of each) Object.assign(by.get(news.id) ?? {}, structuredClone(news));
  return next;
}

export class OnlineSession implements Session {
  localId: PlayerId = '';
  host = false;
  members: Member[] = [];
  /** Whether the host has begun a run. */
  started = false;
  /** False if this seat was taken back up in a run it had already set out on. */
  fresh = true;
  level = 1;
  /** How many the dungeon was laid out for. */
  private laidFor = 1;
  /** A new dungeon, or the same one seen for the first time. */
  onWorld: (started: boolean, fresh: boolean, deeper?: boolean) => void = () => {};
  onParty: () => void = () => {};
  /** The host has said what you have learned. */
  onRecord: (characters: Character[]) => void = () => {};
  /** How much experience the run had given before you were in it, and how much of it is already in that record. */
  private since = 0;
  private counted = 0;
  onRefused: (why: 'full' | 'version') => void = () => {};

  private sim!: Simulation;
  private seed = 0;
  private events: SimEvent[] = [];
  /** The players as the host last told of them, with none of the guessing done here. */
  private truth: PlayerState[] = [];
  /** Inputs sent and not yet acted on by the host. */
  private pending: { seq: number; input: PlayerInput }[] = [];
  private seq = 0;
  private behind = 0;
  /** Where the others were, at the ticks heard of. */
  private readonly trail: { tick: number; at: Map<number, Vec> }[] = [];
  private shown = 0;
  private previous: Vec = { x: 0, y: 0 };
  /** What is left of the last correction, fading away. */
  private off: Vec = { x: 0, y: 0 };

  constructor(private readonly line: Line) {}

  get ready(): boolean {
    return !!this.sim && !!this.localId;
  }

  get dungeon(): Dungeon {
    return this.sim.dungeon;
  }

  get map(): CollisionMap {
    return this.sim.map;
  }

  get state(): WorldState {
    return this.sim.state;
  }

  private mine(): PlayerState | undefined {
    return this.sim.state.players.find((p) => p.playerId === this.localId);
  }

  receive(message: ToPlayer): void {
    if (message.t === 'welcome') {
      this.localId = message.id;
      this.host = message.host;
    } else if (message.t === 'refused') this.onRefused(message.why);
    else if (message.t === 'record') {
      this.since = message.from;
      this.counted = message.at;
      this.onRecord(message.characters);
    } else if (message.t === 'party') {
      this.members = message.members;
      this.started = message.started;
      this.onParty();
    } else if (message.t === 'world') {
      const { seed, level, party, difficulty, state } = message;
      if (!this.sim || seed !== this.seed || difficulty !== this.sim.state.difficulty || level !== this.level || party !== this.laidFor) {
        const { build } = LEVELS[level - 1];
        this.sim = new Simulation(build!(seed, party), 1, difficulty, level);
        this.laidFor = party;
      }
      this.seed = seed;
      this.fresh = message.fresh;
      this.level = level;
      this.started = message.started;
      this.sim.state = structuredClone(state);
      this.truth = structuredClone(state.players);
      updateOpenings(this.sim.state, this.sim.map);
      this.pending = [];
      this.events = [];
      this.trail.length = 0;
      this.shown = state.tick;
      this.remember();
      const me = this.mine();
      if (me) this.previous = { x: me.x, y: me.y };
      this.off = { x: 0, y: 0 };
      this.onWorld(message.started, message.fresh, message.deeper);
    } else if (message.t === 'state' && this.sim) {
      const was = this.mine();
      Object.assign(this.sim.state, structuredClone(message.change));
      this.truth = patched(this.truth, message.players);
      this.sim.state.players = structuredClone(this.truth);
      this.sim.state.enemies = patched(this.sim.state.enemies, message.enemies);
      const c = message.change;
      if (c.opened || c.things || c.chests || c.smashed || c.rooms) updateOpenings(this.sim.state, this.sim.map);
      this.events.push(...message.events);
      this.remember();
      this.reconcile(was, message.acks[this.localId] ?? 0);
    }
  }

  private remember(): void {
    const { tick, players, enemies, servants } = this.sim.state;
    this.trail.push({ tick, at: new Map([...players, ...enemies, ...servants].map((a) => [a.id, { x: a.x, y: a.y }])) });
    while (this.trail.length > 30) this.trail.shift();
  }

  /** Takes the host's word for where you are, then plays again what it has not yet heard. */
  private reconcile(was: PlayerState | undefined, ack: number): void {
    this.pending = this.pending.filter((p) => p.seq > ack);
    const now = this.mine();
    if (!now) return;
    for (const { input } of this.pending) this.predict(now, input);
    if (!was || was.id !== now.id) {
      this.previous = { x: now.x, y: now.y };
      return;
    }
    const dx = was.x - now.x;
    const dy = was.y - now.y;
    const far = Math.hypot(dx, dy) > SNAP;
    this.off = far ? { x: 0, y: 0 } : { x: this.off.x + dx, y: this.off.y + dy };
    this.previous = far ? { x: now.x, y: now.y } : { x: this.previous.x - dx, y: this.previous.y - dy };
  }

  private predict(me: PlayerState, input: PlayerInput): void {
    if (this.sim.state.phase !== 'playing') return;
    updatePlayer(me, input, this.sim.map, TICK, []);
    slideFromKnockback(me, this.sim.map, TICK);
  }

  update(seconds: number, input: PlayerInput): Frame {
    let consumed = false;
    this.behind = Math.min(this.behind + seconds, 0.1);
    while (this.behind >= TICK) {
      const me = this.mine();
      const sent = { seq: ++this.seq, input };
      this.line.send({ t: 'input', ...sent });
      this.pending.push(sent);
      if (this.pending.length > 120) this.pending.shift();
      if (me) {
        this.previous = { x: me.x, y: me.y };
        this.predict(me, input);
      }
      input = { ...input, choose: -1, order: null };
      this.behind -= TICK;
      consumed = true;
    }
    const fade = Math.exp(-seconds * 12);
    this.off = { x: this.off.x * fade, y: this.off.y * fade };
    // The others move on at the pace of the game, kept near the mark just behind the newest news.
    const newest = this.sim.state.tick;
    this.shown += seconds / TICK;
    this.shown += (newest - BEHIND - this.shown) * Math.min(1, seconds * 3);
    this.shown = Math.max(newest - 20, Math.min(newest, this.shown));
    const events = this.events;
    this.events = [];
    return { events, consumed };
  }

  get late(): number {
    return TICK - this.behind;
  }

  positionOf(actor: Actor): Vec {
    if (actor.id === this.mine()?.id) {
      const t = this.behind / TICK;
      return { x: this.previous.x + (actor.x - this.previous.x) * t + this.off.x, y: this.previous.y + (actor.y - this.previous.y) * t + this.off.y };
    }
    let from: { tick: number; at: Vec } | null = null;
    for (const s of this.trail) {
      const at = s.at.get(actor.id);
      if (!at) continue;
      if (s.tick >= this.shown) {
        if (!from) return at;
        const t = (this.shown - from.tick) / (s.tick - from.tick || 1);
        return { x: from.at.x + (at.x - from.at.x) * t, y: from.at.y + (at.y - from.at.y) * t };
      }
      from = { tick: s.tick, at };
    }
    return from?.at ?? { x: actor.x, y: actor.y };
  }

  positionOfBolt(bolt: Bolt): Vec {
    const late = (this.sim.state.tick - this.shown) * TICK;
    return { x: bolt.x - bolt.vx * late, y: bolt.y - bolt.vy * late };
  }

  /** The host begins a run; the word comes back as a new world. */
  restart(difficulty: DifficultyId): void {
    this.line.send({ t: 'start', difficulty });
  }

  refit(classId: ClassId, brought?: Partial<Gear>, unlocked?: Unlocked, hero?: string): boolean {
    if (this.started && begun(this.state)) return false;
    this.loadout({ classId, brought, unlocked, hero });
    return true;
  }

  loadout(loadout: Loadout): void {
    this.line.send({ t: 'loadout', ...loadout });
  }

  /** What this run has taught that the record does not have yet. */
  get learning(): number {
    return this.started ? Math.max(0, this.state.xp - this.counted) : 0;
  }

  /** All that this run has taught. */
  get learned(): number {
    return this.started ? Math.max(this.state.xp, this.counted) - this.since : 0;
  }

  train(classId: ClassId, order: Training, hero?: string): void {
    this.line.send({ t: 'train', classId, hero, order });
  }

  gear(choice: Omit<Extract<ToHost, { t: 'gear' }>, 't'>): void {
    this.line.send({ t: 'gear', ...choice });
  }

  dismiss(hero: string): void {
    this.line.send({ t: 'dismiss', hero });
  }

  restore(characters: unknown): void {
    this.line.send({ t: 'restore', characters });
  }

  enter(): void {
    this.line.send({ t: 'enter' });
  }

  stop(): void {
    this.line.send({ t: 'stop' });
  }

  /** The host leads the party on from a level it has won. */
  descend(): void {
    this.line.send({ t: 'descend' });
  }

  /** The host takes the party to another level; the word comes back as a new world. */
  realm(level: number): void {
    this.line.send({ t: 'realm', level });
  }
}
