/**
 * The host's side of a game: one Simulation, and whoever is connected to it. It knows nothing
 * of sockets, so that it can be run and tested anywhere.
 */
import { DIFFICULTIES, type DifficultyId } from '../sim/data/difficulty';
import { CLASS_IDS } from '../sim/data/classes';
import { LEVELS } from '../sim/dungeon/levels';
import type { Dungeon } from '../sim/dungeon/types';
import { cleanInput } from '../sim/input';
import { begun } from '../sim/things';
import type { PlayerId, PlayerInput, PlayerState, SimEvent, WorldState } from '../sim/types';
import { Simulation } from '../sim/world';
import { EVERY, PARTY, type Loadout, type Patch, type ToHost, type ToPlayer } from './protocol';

export type Send = (message: ToPlayer) => void;

/** With nothing heard for this many ticks, a player stands still: a hidden tab must not leave its hero walking. */
const SILENT = 15;
/** Inputs that may wait their turn before the oldest are folded together. */
const BACKLOG = 4;

interface Seat {
  send: Send;
  id: PlayerId;
  token: string;
  host: boolean;
  loadout: Loadout;
  /** Has pressed the way in, so who they are is settled for this run. */
  entered: boolean;
  queue: { seq: number; input: PlayerInput }[];
  last: PlayerInput | null;
  silent: number;
  ack: number;
}

const still = (i: PlayerInput): PlayerInput => ({ moveX: 0, moveY: 0, aim: i.aim, attack: false, block: false, dodge: false, drink: false, use: false, choose: -1, order: null });

/** Two inputs as one, so that a tap is not lost when the line bunches them up. */
const folded = (a: PlayerInput, b: PlayerInput): PlayerInput => ({
  ...b,
  attack: a.attack || b.attack,
  dodge: a.dodge || b.dodge,
  drink: a.drink || b.drink,
  use: a.use || b.use,
  choose: b.choose >= 0 ? b.choose : a.choose,
  order: b.order ?? a.order,
});

function cleanLoadout(raw: Loadout): Loadout {
  const known = raw.unlocked?.known;
  const perks = raw.unlocked?.perks;
  return {
    classId: CLASS_IDS.includes(raw.classId) ? raw.classId : 'knight',
    brought: typeof raw.brought === 'object' && raw.brought ? raw.brought : undefined,
    unlocked: { known: Array.isArray(known) ? known : undefined, perks: Array.isArray(perks) ? perks : undefined },
  };
}

/** Numbers to the nearest thousandth: nobody can see finer, and it is a third of what would be sent. */
const rounded = (_: string, v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);

/** What the others have been told of each actor in a list, so only news is sent. */
class Told {
  private ids = '';
  private readonly fields = new Map<number, Record<string, string>>();

  clear(): void {
    this.ids = '';
    this.fields.clear();
  }

  patch(list: readonly { id: number }[]): Patch {
    const ids = list.map((a) => a.id);
    const patch: Patch = { each: [] };
    if (ids.join() !== this.ids) {
      this.ids = ids.join();
      patch.ids = ids;
    }
    for (const actor of list) {
      let had = this.fields.get(actor.id);
      if (!had) this.fields.set(actor.id, (had = {}));
      const news: { id: number } & Record<string, unknown> = { id: actor.id };
      let any = false;
      for (const [key, value] of Object.entries(actor)) {
        const now = JSON.stringify(value ?? null, rounded);
        if (had[key] === now) continue;
        had[key] = now;
        news[key] = JSON.parse(now);
        any = true;
      }
      if (any) patch.each.push(news);
    }
    return patch;
  }
}

export class Room {
  private readonly seats = new Map<Send, Seat>();
  /** Those who dropped out of this run, as they were when they did. */
  private readonly gone = new Map<string, PlayerState>();
  private built!: Dungeon;
  private sim!: Simulation;
  private difficulty: DifficultyId = 'knight';
  private started = false;
  private pending: SimEvent[] = [];
  private sent: Record<string, string> = {};
  /** The same for each actor, field by field. */
  private readonly told = { players: new Told(), enemies: new Told() };
  private ticks = 0;
  private joined = 0;

  constructor(
    private readonly version: string,
    private readonly hostKey: string,
    private readonly seed: () => number = () => (Math.random() * 0x7fffffff) | 0,
    readonly level = 1,
  ) {
    this.build(false);
  }

  get size(): number {
    return this.seats.size;
  }

  get state(): WorldState {
    return this.sim.state;
  }

  /** A new dungeon, with everyone connected standing at the start of it. */
  private build(started: boolean): void {
    const { build, name } = LEVELS[this.level - 1];
    if (!build) throw new Error(`${name} has not been built yet`);
    // One that has only been seen from outside will still do.
    if (!this.built || this.started) this.built = build(this.seed());
    this.started = started;
    this.sim = new Simulation(this.built, this.seed(), this.difficulty, this.level);
    this.gone.clear();
    for (const seat of this.seats.values()) {
      this.sim.addPlayer(seat.id, seat.loadout.classId, seat.loadout.brought, seat.loadout.unlocked);
      seat.entered = started;
      seat.queue.length = 0;
      seat.last = null;
    }
    this.pending = [];
    this.forget();
    this.count();
    for (const seat of this.seats.values()) this.world(seat, true);
  }

  private world(seat: Seat, fresh: boolean): void {
    seat.send({ t: 'world', seed: this.built.seed, level: this.level, difficulty: this.difficulty, started: this.started, fresh, state: this.sim.state });
  }

  private party(): void {
    const members = [...this.seats.values()].map((s) => ({ id: s.id, name: s.token, classId: s.loadout.classId, host: s.host }));
    for (const seat of this.seats.values()) seat.send({ t: 'party', members, started: this.started });
  }

  receive(from: Send, message: ToHost): void {
    const seat = this.seats.get(from);
    if (message.t === 'hello') {
      if (!seat) this.join(from, message);
      return;
    }
    if (!seat) return;
    if (message.t === 'input') {
      if (!Number.isSafeInteger(message.seq)) return;
      const me = this.sim.state.players.find((p) => p.playerId === seat.id);
      seat.queue.push({ seq: message.seq, input: cleanInput(message.input, me?.facing ?? 0) });
      while (seat.queue.length > BACKLOG) {
        const old = seat.queue.shift()!;
        seat.queue[0].input = folded(old.input, seat.queue[0].input);
      }
    } else if (message.t === 'loadout') {
      seat.loadout = cleanLoadout(message);
      // Who someone is can be changed until they have gone in.
      if ((seat.entered && begun(this.sim.state)) || !this.sim.state.players.some((p) => p.playerId === seat.id)) return;
      this.sim.replacePlayer(seat.id, seat.loadout.classId, seat.loadout.brought, seat.loadout.unlocked);
      this.party();
    } else if (message.t === 'enter') {
      seat.entered = true;
    } else if (message.t === 'start') {
      if (!seat.host || !Object.hasOwn(DIFFICULTIES, message.difficulty)) return;
      this.difficulty = message.difficulty;
      this.build(true);
      this.party();
    } else if (message.t === 'stop') {
      if (!seat.host || !this.started) return;
      this.build(false);
      this.party();
    }
  }

  private join(send: Send, hello: Extract<ToHost, { t: 'hello' }>): void {
    if (hello.version !== this.version) return send({ t: 'refused', why: 'version' });
    const host = hello.hostKey === this.hostKey;
    // A seat is always kept for the host.
    const taken = [...this.seats.values()].filter((s) => !s.host).length;
    if (host ? this.seats.size >= PARTY : taken >= PARTY - 1) return send({ t: 'refused', why: 'full' });
    const token = typeof hello.token === 'string' && ![...this.seats.values()].some((s) => s.token === hello.token) ? hello.token : `anon-${this.joined}`;
    const seat: Seat = { send, token, id: `p${++this.joined}`, host, loadout: cleanLoadout(hello), entered: false, queue: [], last: null, silent: 0, ack: 0 };
    this.seats.set(send, seat);
    const before = this.gone.get(token);
    if (before) {
      // Back again, as they were: nobody is mended, or raised, by leaving and returning.
      this.gone.delete(token);
      this.sim.state.players.push({ ...before, playerId: seat.id });
      seat.entered = true;
    } else this.sim.addPlayer(seat.id, seat.loadout.classId, seat.loadout.brought, seat.loadout.unlocked);
    send({ t: 'welcome', id: seat.id, host });
    this.world(seat, !before);
    // Everyone is told everything afresh, so that all are reckoning from the same place.
    this.forget();
    this.party();
  }

  leave(from: Send): void {
    const seat = this.seats.get(from);
    if (!seat) return;
    this.seats.delete(from);
    const me = this.sim.state.players.find((p) => p.playerId === seat.id);
    if (me && this.started) this.gone.set(seat.token, me);
    this.sim.removePlayer(seat.id);
    // With nobody left, the next to arrive finds it as new.
    if (!this.seats.size) this.build(false);
    else this.party();
  }

  /** Someone who has not stepped into the run does not hold off its end once all who did have fallen. */
  private waitingAtTheDoor(): void {
    if (!this.started) return;
    const inside = new Set([...this.seats.values()].filter((s) => s.entered).map((s) => s.id));
    const { players } = this.sim.state;
    if (!players.some((p) => inside.has(p.playerId)) || players.some((p) => inside.has(p.playerId) && p.action !== 'dead')) return;
    for (const p of [...players]) if (!inside.has(p.playerId)) this.sim.removePlayer(p.playerId);
  }

  /** The foes are as hardy as the number who have gone in asks. */
  private count(): void {
    if (!this.started) return;
    const inside = new Set([...this.seats.values()].filter((s) => s.entered).map((s) => s.id));
    this.sim.setParty(this.sim.state.players.filter((p) => inside.has(p.playerId)).length);
  }

  /** One tick of the game. */
  tick(): void {
    if (!this.seats.size) return;
    this.waitingAtTheDoor();
    this.count();
    const inputs: Record<PlayerId, PlayerInput> = {};
    for (const seat of this.seats.values()) {
      const next = seat.queue.shift();
      if (next) {
        seat.last = next.input;
        seat.ack = next.seq;
        seat.silent = 0;
        inputs[seat.id] = next.input;
      } else if (seat.last) inputs[seat.id] = ++seat.silent > SILENT ? still(seat.last) : { ...seat.last, choose: -1, order: null };
    }
    this.pending.push(...this.sim.step(inputs));
    if (++this.ticks % EVERY) return;
    const change: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(this.sim.state)) {
      if (key === 'players' || key === 'enemies') continue;
      const now = JSON.stringify(value);
      if (this.sent[key] === now) continue;
      this.sent[key] = now;
      change[key] = value;
    }
    const players = this.told.players.patch(this.sim.state.players);
    const enemies = this.told.enemies.patch(this.sim.state.enemies);
    const acks = this.acks();
    for (const seat of this.seats.values()) seat.send({ t: 'state', change: change as Partial<WorldState>, players, enemies, events: this.pending, acks });
    this.pending = [];
  }

  private acks(): Record<PlayerId, number> {
    return Object.fromEntries([...this.seats.values()].map((s) => [s.id, s.ack]));
  }

  private forget(): void {
    this.sent = {};
    this.told.players.clear();
    this.told.enemies.clear();
  }

  /** Everything at once, for someone who has had to be passed over while their line caught up. */
  whole(events: SimEvent[]): ToPlayer {
    const { players, enemies, ...change } = this.sim.state;
    const all = (list: readonly { id: number }[]) => ({ ids: list.map((a) => a.id), each: list as unknown as ({ id: number } & Record<string, unknown>)[] });
    return { t: 'state', change, players: all(players), enemies: all(enemies), events, acks: this.acks() };
  }
}
