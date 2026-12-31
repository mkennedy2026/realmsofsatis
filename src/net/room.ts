/**
 * The host's side of a game: one Simulation, and whoever is connected to it. It knows nothing
 * of sockets, so that it can be run and tested anywhere.
 */
import { characterOf, cleanCharacters, forget, keyOf, mark, runWear, train, wear, wornOf, xpOf, type Character, type RunWear } from '../meta/characters';
import { boonsOf, count, fitted, fresh, gearFor, perksOf, type Profile } from '../meta/profile';
import { DIFFICULTIES, type DifficultyId } from '../sim/data/difficulty';
import { CLASS_IDS } from '../sim/data/classes';
import { standing } from '../sim/data/xp';
import { LEVELS, deeperThan } from '../sim/dungeon/levels';
import type { Dungeon } from '../sim/dungeon/types';
import { cleanInput } from '../sim/input';
import { begun } from '../sim/things';
import type { PlayerId, PlayerInput, PlayerState, SimEvent, WorldState } from '../sim/types';
import { Simulation, type Unlocked } from '../sim/world';
import { EVERY, PARTY, type Loadout, type Patch, type ToHost, type ToPlayer } from './protocol';

export type Send = (message: ToPlayer) => void;

/** Where what everyone has learned is kept, by whoever runs the room. What a browser says of it counts for nothing. */
export interface Book {
  of(token: string): Character[];
  /** Puts down more experience for a hero. */
  teach(token: string, who: string, xp: number, worn?: RunWear): void;
  profile?(token: string): Profile | undefined;
  /** Keeps these in place of what there was. */
  set(token: string, characters: unknown): void;
}

/** With nothing to write in, nothing is remembered. */
const NO_BOOK: Book = { of: () => [], teach: () => {}, set: () => {} };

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
  /** The hero who stands in the dungeon, and is paid for what is done there. */
  who: string;
  worn?: RunWear;
  /** Came down from the level above, so what they are is not to be rebuilt from their record. */
  carried?: boolean;
  /** Has pressed the way in, so who they are is settled for this run. */
  entered: boolean;
  /** How much experience the run had given when they went in, and when they were last paid. */
  since: number;
  counted: number;
  queue: { seq: number; input: PlayerInput }[];
  last: PlayerInput | null;
  silent: number;
  ack: number;
}

const still = (i: PlayerInput): PlayerInput => ({ moveX: 0, moveY: 0, aim: i.aim, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: -1, order: null });

/** Two inputs as one, so that a tap is not lost when the line bunches them up. */
const folded = (a: PlayerInput, b: PlayerInput): PlayerInput => ({
  ...b,
  attack: a.attack || b.attack,
  dodge: a.dodge || b.dodge,
  drink: a.drink || b.drink,
  ability: a.ability || b.ability,
  use: a.use || b.use,
  choose: b.choose >= 0 ? b.choose : a.choose,
  order: b.order ?? a.order,
});

function cleanLoadout(raw: Loadout): Loadout {
  const known = raw.unlocked?.known;
  const perks = raw.unlocked?.perks;
  return {
    classId: CLASS_IDS.includes(raw.classId) ? raw.classId : 'knight',
    hero: typeof raw.hero === 'string' ? raw.hero.slice(0, 16) : undefined,
    unlocked: { known: Array.isArray(known) ? known : undefined, perks: Array.isArray(perks) ? perks.filter((p) => p !== 'strongbox' && p !== 'satchel') : undefined },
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
  private readonly gone = new Map<string, { player: PlayerState; who: string; worn?: RunWear; since: number; counted: number }>();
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
  /** How many the dungeon standing now was laid out for. */
  private laidFor = 1;
  /** The level the run set out from, which is where the next one begins. */
  private first = 1;

  constructor(
    private readonly version: string,
    private readonly hostKey: string,
    private readonly seed: () => number = () => (Math.random() * 0x7fffffff) | 0,
    public level = 1,
    private readonly book: Book = NO_BOOK,
  ) {
    this.first = level;
    this.build(false);
  }

  get size(): number {
    return this.seats.size;
  }

  get state(): WorldState {
    return this.sim.state;
  }

  /** A new dungeon, with everyone connected standing at the start of it. */
  private build(started: boolean, elsewhere = false): void {
    if (this.sim) this.pay();
    const { build, name } = LEVELS[this.level - 1];
    if (!build) throw new Error(`${name} has not been built yet`);
    // One that has only been seen from outside will still do.
    const party = started ? this.seats.size : 1;
    if (!this.built || this.started || elsewhere || party !== this.laidFor) this.built = build(this.seed(), (this.laidFor = party));
    this.started = started;
    this.sim = new Simulation(this.built, this.seed(), this.difficulty, this.level);
    this.gone.clear();
    for (const seat of this.seats.values()) {
      const { brought, unlocked } = this.kit(seat);
      this.sim.addPlayer(seat.id, seat.loadout.classId, brought, unlocked);
      seat.entered = started;
      seat.carried = false;
      seat.since = seat.counted = 0;
      seat.queue.length = 0;
      seat.last = null;
    }
    this.pending = [];
    this.forget();
    this.count();
    for (const seat of this.seats.values()) {
      this.world(seat, true);
      this.record(seat);
    }
  }

  /** Always build gear, use credit, skills and appearance from the host's record, never from the loadout message. */
  private kit(seat: Seat): { brought: ReturnType<typeof gearFor>; unlocked: Unlocked } {
    const all = this.book.of(seat.token);
    // A hero's class is for good, whatever the browser says of it.
    const hero = all.find((c) => keyOf(c) === seat.loadout.hero);
    if (hero) seat.loadout.classId = hero.classId;
    seat.who = hero ? keyOf(hero) : seat.loadout.classId;
    const account = this.book.profile?.(seat.token);
    const profile = account ?? fresh();
    const c = fitted(profile, characterOf(all, seat.who));
    const { xp, learned, ability } = c;
    seat.worn = runWear(c);
    const unlocks = account ? { known: boonsOf(account), perks: perksOf(account) } : seat.loadout.unlocked;
    return { brought: gearFor(profile, c.classId, c.arms!), unlocked: { ...unlocks, xp, skills: { learned, ability }, worn: wornOf(c), look: c.look } };
  }

  private playerOf(seat: Seat): PlayerState | undefined {
    return this.sim.state.players.find((p) => p.playerId === seat.id);
  }

  private record(seat: Seat): void {
    seat.send({ t: 'record', characters: this.book.of(seat.token), from: seat.since, at: seat.counted });
  }

  /**
   * Puts down what the run has taught since the last time, for one or for all who have gone in.
   * Only ever what is new, so that it can be called as often as anyone likes, and nobody is paid twice.
   */
  private pay(only?: Seat): void {
    if (!this.started) return;
    const { xp } = this.sim.state;
    let paid = false;
    for (const seat of only ? [only] : this.seats.values()) {
      const me = this.playerOf(seat);
      if (!seat.entered || !me || xp <= seat.counted) continue;
      this.book.teach(seat.token, seat.who, xp - seat.counted, seat.worn);
      seat.counted = xp;
      this.record(seat);
      paid = true;
    }
    if (paid && !only) this.party();
  }

  /** The program is about to stop: nothing learned is to be lost by it. */
  close(): void {
    this.pay();
  }

  /** Who someone is can be changed until they have gone in. */
  private settled(seat: Seat): boolean {
    return seat.entered && (!!seat.carried || begun(this.sim.state) || this.sim.state.xp > seat.since);
  }

  /** What they have learned can be changed then as well, and once the run is over, for the next one. */
  private mayTrain(seat: Seat): boolean {
    return !this.settled(seat) || this.sim.state.phase !== 'playing';
  }

  private refit(seat: Seat): void {
    if (this.settled(seat) || !this.playerOf(seat)) return;
    const { brought, unlocked } = this.kit(seat);
    this.sim.replacePlayer(seat.id, seat.loadout.classId, brought, unlocked);
  }

  /** Down to the next level with everyone as they are, those who have dropped out included. */
  private descend(level: number): void {
    this.pay();
    const { players, stones } = this.sim.state;
    const old = new Map(players.map((p) => [p.playerId, p]));
    const inside = new Set([...this.seats.values()].filter((s) => s.entered).map((s) => s.id));
    const away = [...this.gone];
    this.level = level;
    // Not build(): its opening payment is of the level being left, which has been made.
    this.built = LEVELS[level - 1].build!(this.seed(), (this.laidFor = this.seats.size + away.length));
    this.sim = new Simulation(this.built, this.seed(), this.difficulty, level);
    this.gone.clear();
    for (const [token, left] of away) {
      this.sim.addPlayer(left.player.playerId, left.player.classId);
      this.gone.set(token, { ...left, player: this.sim.carryOver(left.player), since: -(left.counted - left.since), counted: 0 });
      this.sim.removePlayer(left.player.playerId);
    }
    for (const seat of this.seats.values()) {
      const before = inside.has(seat.id) ? old.get(seat.id) : undefined;
      const { brought, unlocked } = this.kit(seat);
      this.sim.addPlayer(seat.id, before?.classId ?? seat.loadout.classId, brought, unlocked);
      if (before) this.sim.carryOver(before);
      seat.entered = true;
      seat.carried = !!before;
      seat.since = seat.counted = 0;
      seat.queue.length = 0;
      seat.last = null;
    }
    this.sim.state.stones = stones;
    this.pending = [];
    this.forget();
    this.count();
    for (const seat of this.seats.values()) {
      this.world(seat, !seat.carried, seat.carried);
      this.record(seat);
    }
  }

  private world(seat: Seat, fresh: boolean, deeper?: boolean): void {
    seat.send({ t: 'world', seed: this.built.seed, level: this.level, party: this.laidFor, difficulty: this.difficulty, started: this.started, fresh, deeper, state: this.sim.state });
  }

  private party(): void {
    const members = [...this.seats.values()].map((s) => {
      const classId = this.playerOf(s)?.classId ?? s.loadout.classId;
      return { id: s.id, name: s.token, classId, host: s.host, level: standing(xpOf(this.book.of(s.token), s.who)).level };
    });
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
      this.refit(seat);
      this.party();
    } else if (message.t === 'train') {
      const all = structuredClone(this.book.of(seat.token));
      if (this.mayTrain(seat) && message.order && train(all, message.hero ?? message.classId, message.order)) {
        this.book.set(seat.token, all);
        this.refit(seat);
      }
      this.record(seat);
    } else if (message.t === 'gear') {
      if (this.mayTrain(seat)) {
        const characters = structuredClone(this.book.of(seat.token));
        const profile = { ...(this.book.profile?.(seat.token) ?? fresh()), characters };
        const who = message.hero ?? seat.who;
        const changedWear = message.wear !== undefined && wear(profile, who, message.wear);
        const choice = message.mark;
        const changedMark = choice && mark(characters, who, choice.id, choice.rank, choice.pick);
        if (changedWear || changedMark) {
          this.book.set(seat.token, characters);
          this.refit(seat);
        }
      }
      this.record(seat);
    } else if (message.t === 'dismiss') {
      const all = structuredClone(this.book.of(seat.token));
      if (this.mayTrain(seat) && forget(all, message.hero)) {
        this.book.set(seat.token, all);
        this.refit(seat);
        this.party();
      }
      this.record(seat);
    } else if (message.t === 'restore') {
      if (this.mayTrain(seat)) {
        // An explicit code can restore old XP and skills. Gear mastery is still only earned here.
        const before = this.book.of(seat.token);
        const profile = this.book.profile?.(seat.token) ?? fresh();
        const next = cleanCharacters(message.characters, count).map((c): Character => {
          const saved = before.find((old) => keyOf(old) === keyOf(c) && old.classId === c.classId);
          const { arms, suit, raise, mastery } = saved ?? {};
          const use = Math.max(0, ...Object.values(mastery ?? {}).map((m) => m.use));
          return { ...c, xp: Math.max(c.xp, use), arms: arms ?? (c.arms ? fitted(profile, c).arms : undefined), suit, raise, mastery };
        });
        this.book.set(seat.token, next);
        this.refit(seat);
        this.party();
      }
      this.record(seat);
    } else if (message.t === 'enter') {
      if (seat.entered) return;
      // What the others learned before is theirs.
      seat.entered = true;
      seat.since = seat.counted = this.sim.state.xp;
      this.record(seat);
    } else if (message.t === 'start') {
      if (!seat.host || !Object.hasOwn(DIFFICULTIES, message.difficulty)) return;
      this.difficulty = message.difficulty;
      const elsewhere = this.level !== this.first;
      this.level = this.first;
      this.build(true, elsewhere);
      this.party();
    } else if (message.t === 'realm') {
      if (!seat.host || this.started || message.level === this.level || !LEVELS.some((l) => l.build && l.number === message.level)) return;
      this.level = this.first = message.level;
      this.build(false, true);
      this.party();
    } else if (message.t === 'descend') {
      const next = deeperThan(this.level);
      if (!seat.host || !this.started || !next || this.sim.state.phase !== 'victory') return;
      this.descend(next);
      this.party();
    } else if (message.t === 'stop') {
      if (!seat.host || !this.started) return;
      const elsewhere = this.level !== this.first;
      this.level = this.first;
      this.build(false, elsewhere);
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
    const seat: Seat = { send, token, id: `p${++this.joined}`, host, loadout: cleanLoadout(hello), who: '', entered: false, since: this.sim.state.xp, counted: this.sim.state.xp, queue: [], last: null, silent: 0, ack: 0 };
    this.seats.set(send, seat);
    const before = this.gone.get(token);
    if (before) {
      // Back again, as they were: nobody is mended, or raised, by leaving and returning.
      this.gone.delete(token);
      this.sim.state.players.push({ ...before.player, playerId: seat.id });
      seat.who = before.who;
      seat.worn = before.worn;
      // Preserve what this seat learned before leaving, excluding what happened while absent.
      seat.since = before.since + seat.counted - before.counted;
      seat.entered = true;
    } else {
      const { brought, unlocked } = this.kit(seat);
      this.sim.addPlayer(seat.id, seat.loadout.classId, brought, unlocked);
    }
    send({ t: 'welcome', id: seat.id, host });
    this.world(seat, !before);
    this.record(seat);
    // Everyone is told everything afresh, so that all are reckoning from the same place.
    this.forget();
    this.party();
  }

  leave(from: Send): void {
    const seat = this.seats.get(from);
    if (!seat) return;
    this.pay(seat);
    this.seats.delete(from);
    const me = this.sim.state.players.find((p) => p.playerId === seat.id);
    if (me && this.started && seat.entered) this.gone.set(seat.token, { player: me, who: seat.who, worn: seat.worn, since: seat.since, counted: seat.counted });
    this.sim.removePlayer(seat.id);
    // With nobody left, the next to arrive finds it as new.
    if (!this.seats.size) {
      const elsewhere = this.level !== this.first;
      this.level = this.first;
      this.build(false, elsewhere);
    }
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
    const events = this.sim.step(inputs);
    this.pending.push(...events);
    // Checkpoint every XP award so a host crash cannot lose an incomplete room's mastery.
    this.pay();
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
