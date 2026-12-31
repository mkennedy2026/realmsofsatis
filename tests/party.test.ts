import { describe, expect, it } from 'vitest';
import { OnlineSession } from '../src/net/online';
import type { ToHost, ToPlayer } from '../src/net/protocol';
import { Room, type Book, type Send } from '../src/net/room';
import { BOON_IDS } from '../src/sim/data/boons';
import { kitOf } from '../src/sim/items';
import { begun } from '../src/sim/things';
import { TICK } from '../src/sim/world';
import type { ClassId, PlayerInput } from '../src/sim/types';
import { characterOf, cleanCharacters, teach, xpOf, type Character } from '../src/meta/characters';
import { count } from '../src/meta/profile';

const idle: PlayerInput = { moveX: 0, moveY: 0, aim: 0, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: -1, order: null };

/** A room and those playing in it, joined by lines that hold everything back a set number of ticks, and speak only JSON. */
class Table {
  readonly room: Room;
  constructor(book?: Book) {
    this.room = new Room('v', 'key', () => 12345, 1, book);
  }
  private now = 0;
  private readonly post: { at: number; deliver: () => void }[] = [];

  seat(name: string, delay = 0, host = false, classId: ClassId = 'knight') {
    const send: Send = (m) => {
      const text = JSON.stringify(m);
      this.post.push({ at: this.now + delay, deliver: () => open && session.receive(JSON.parse(text) as ToPlayer) });
    };
    let open = true;
    const say = (m: ToHost) => {
      const text = JSON.stringify(m);
      this.post.push({ at: this.now + delay, deliver: () => open && this.room.receive(send, JSON.parse(text) as ToHost) });
    };
    const session = new OnlineSession({ send: say });
    say({ t: 'hello', version: 'v', token: name, hostKey: host ? 'key' : undefined, classId });
    const seat = { session, input: idle, events: [] as string[], told: [] as Character[], drop: () => ((open = false), this.room.leave(send)) };
    session.onRecord = (all) => (seat.told = all);
    this.seats.push(seat);
    return seat;
  }

  private readonly seats: { session: OnlineSession; input: PlayerInput; events: string[] }[] = [];

  run(ticks: number): void {
    for (let i = 0; i < ticks; i++) {
      this.now++;
      for (const due of this.post.filter((p) => p.at <= this.now)) {
        this.post.splice(this.post.indexOf(due), 1);
        due.deliver();
      }
      for (const s of this.seats) if (s.session.ready) s.events.push(...s.session.update(TICK, s.input).events.map((e) => e.type));
      this.room.tick();
    }
  }
}

const of = (s: OnlineSession, id: string) => s.state.players.find((p) => p.playerId === id)!;
const mine = (s: OnlineSession) => of(s, s.localId);
const told = (t: Table, id: string) => t.room.state.players.find((p) => p.playerId === id)!;

function party(delay = 5) {
  const t = new Table();
  const host = t.seat('Ann', 0, true);
  const guest = t.seat('Bo', delay);
  t.run(30);
  host.session.restart('knight');
  t.run(30);
  return { t, host, guest };
}

describe('a party on a host', () => {
  it('seats the host and four guests, each on their own spot, and no sixth', () => {
    const t = new Table();
    const all = ['Ann', 'Bo', 'Cy', 'Di', 'Ed'].map((name, i) => t.seat(name, i, i === 0));
    t.run(10);
    const extra = t.seat('Flo');
    let refused = '';
    extra.session.onRefused = (why) => (refused = why);
    t.run(10);
    expect(all.map((s) => s.session.host)).toEqual([true, false, false, false, false]);
    expect(refused).toBe('full');
    expect(all[4].session.members.map((m) => m.name)).toEqual(['Ann', 'Bo', 'Cy', 'Di', 'Ed']);
    const { players } = t.room.state;
    expect(players).toHaveLength(5);
    for (const a of players) for (const b of players) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius);
  });

  it('keeps a seat for the host when guests arrive first', () => {
    const t = new Table();
    for (const name of ['Bo', 'Cy', 'Di', 'Ed']) t.seat(name);
    const fifth = t.seat('Flo');
    let refused = '';
    fifth.session.onRefused = (why) => (refused = why);
    const host = t.seat('Ann', 0, true);
    t.run(10);
    expect(refused).toBe('full');
    expect(host.session.host).toBe(true);
    expect(t.room.state.players).toHaveLength(5);
  });

  it('plays a full party over slow lines without anyone drifting apart', () => {
    const t = new Table();
    const all = ['Ann', 'Bo', 'Cy', 'Di', 'Ed'].map((name, i) => t.seat(name, i * 3, i === 0));
    t.run(30);
    all[0].session.restart('knight');
    t.run(40);
    const ways = [[1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]];
    all.forEach((s, i) => (s.input = { ...idle, moveX: ways[i][0], moveY: ways[i][1] }));
    t.run(90);
    for (const s of all) s.input = idle;
    t.run(150);
    for (const seen of all) for (const p of t.room.state.players) {
      expect(of(seen.session, p.playerId).x).toBeCloseTo(p.x, 2);
      expect(of(seen.session, p.playerId).y).toBeCloseTo(p.y, 2);
    }
  });

  it('turns away another version', () => {
    const room = new Room('v', 'key');
    const heard: ToPlayer[] = [];
    room.receive((m) => heard.push(m), { t: 'hello', version: 'old', token: 'x', classId: 'knight' });
    expect(heard).toEqual([{ t: 'refused', why: 'version' }]);
  });

  it('lets only the host begin', () => {
    const t = new Table();
    const host = t.seat('Ann', 0, true);
    const guest = t.seat('Bo');
    t.run(5);
    guest.session.restart('knight');
    t.run(5);
    expect(host.session.started).toBe(false);
    host.session.restart('knight');
    t.run(5);
    expect(host.session.started && guest.session.started).toBe(true);
    expect(guest.session.dungeon.seed).toBe(host.session.dungeon.seed);
  });

  it('goes to the level the host picks between runs, and nowhere else', () => {
    const t = new Table();
    const host = t.seat('Ann', 0, true);
    const guest = t.seat('Bo');
    t.run(5);
    guest.session.realm(2);
    host.session.realm(3);
    t.run(5);
    expect([t.room.level, host.session.level]).toEqual([1, 1]);
    host.session.realm(2);
    t.run(5);
    expect([t.room.level, host.session.level, guest.session.level]).toEqual([2, 2, 2]);
    expect(host.session.started).toBe(false);
    host.session.restart('knight');
    t.run(5);
    expect([guest.session.started, guest.session.level]).toEqual([true, 2]);
    expect(guest.session.dungeon.seed).toBe(host.session.dungeon.seed);
    // Not in the middle of a run.
    host.session.realm(1);
    t.run(5);
    expect([t.room.level, host.session.started]).toEqual([2, true]);
  }, 30_000);

  it('shows both the same places once everyone has stopped, over a slow line', () => {
    const { t, host, guest } = party(8);
    guest.input = { ...idle, moveY: -1 };
    host.input = { ...idle, moveX: 1 };
    t.run(40);
    guest.input = host.input = idle;
    t.run(120);
    for (const who of [host.session.localId, guest.session.localId]) {
      for (const s of [host.session, guest.session]) {
        expect(of(s, who).x).toBeCloseTo(told(t, who).x, 2);
        expect(of(s, who).y).toBeCloseTo(told(t, who).y, 2);
      }
    }
    expect(told(t, guest.session.localId).y).toBeLessThan(mine(host.session).y - 0.5);
  });

  it('moves your own hero before the host has answered', () => {
    const { t, guest } = party(20);
    t.run(60);
    const from = mine(guest.session).y;
    guest.input = { ...idle, moveY: -1 };
    t.run(10);
    expect(mine(guest.session).y).toBeLessThan(from - 0.1);
    expect(told(t, guest.session.localId).y).toBeCloseTo(from, 1);
  });

  it('keeps every foe as the host has it', () => {
    // No delay on the line: a charging foe covers more than the tolerance in a slow one's lag.
    const { t, host, guest } = party(0);
    guest.input = host.input = { ...idle, moveY: -1 };
    t.run(400);
    guest.input = host.input = idle;
    t.run(3);
    // Stop the clock, and let the last of the news arrive.
    const want = t.room.state.enemies.map((e) => e.id);
    expect(guest.session.state.enemies.map((e) => e.id)).toEqual(want);
    for (const e of t.room.state.enemies) {
      const seen = guest.session.state.enemies.find((g) => g.id === e.id)!;
      expect(seen.hp).toBe(e.hp);
      expect(Math.hypot(seen.x - e.x, seen.y - e.y)).toBeLessThan(0.6);
    }
  });

  it('brings a guest back as they left, mended of nothing', () => {
    const { t, host, guest } = party();
    told(t, guest.session.localId).hp = 7;
    guest.drop();
    t.run(10);
    expect(host.session.state.players).toHaveLength(1);
    const again = t.seat('Bo', 5);
    t.run(30);
    expect(mine(again.session).hp).toBe(7);
    expect(host.session.state.players.map((p) => p.playerId)).toContain(again.session.localId);
  });

  it('is lost when all who went in have fallen, though someone waits at the door', () => {
    const { t, host, guest } = party();
    guest.drop();
    const late = t.seat('Cy');
    t.run(10);
    told(t, host.session.localId).hp = 0;
    told(t, host.session.localId).action = 'dead';
    t.run(20);
    expect(host.session.state.phase).toBe('defeat');
    expect(late.session.state.phase).toBe('defeat');
  });

  it('stands a silent player still', () => {
    const { t, guest } = party(0);
    guest.input = { ...idle, moveY: -1 };
    t.run(30);
    const id = guest.session.localId;
    // The tab is hidden: nothing more is sent.
    guest.session.update = () => ({ events: [], consumed: false });
    t.run(30);
    const y = told(t, id).y;
    t.run(60);
    expect(told(t, id).y).toBeCloseTo(y, 2);
  });
});

describe('choices made while the fight goes on', () => {
  it('takes a boon picked by a guest over a slow line', () => {
    const { t, guest } = party(8);
    const known = BOON_IDS[0];
    told(t, guest.session.localId).offer = [known];
    t.run(20);
    guest.input = { ...idle, choose: 0 };
    t.run(1);
    guest.input = idle;
    t.run(30);
    expect(told(t, guest.session.localId).boons).toEqual([known]);
    expect(mine(guest.session).boons).toEqual([known]);
  });

  it('lets someone change who they are until anyone has gone in', () => {
    const { t, host, guest } = party();
    guest.session.refit('paladin');
    t.run(30);
    expect(host.session.state.players.map((p) => p.classId)).toContain('paladin');
    expect(mine(guest.session).classId).toBe('paladin');
  });
});

describe('a warlock in a party', () => {
  it('has the dead they raise seen by everyone, moving as they move on the host', () => {
    const t = new Table();
    const host = t.seat('Ann', 0, true);
    const guest = t.seat('Bo', 5, false, 'warlock');
    t.run(30);
    host.session.restart('knight');
    t.run(30);
    expect(mine(guest.session).classId).toBe('warlock');
    guest.input = { ...idle, block: true };
    t.run(6);
    guest.input = idle;
    t.run(90);
    guest.input = { ...idle, moveX: 1 };
    t.run(60);
    guest.input = idle;
    t.run(120);
    const [bound] = t.room.state.servants;
    expect(bound).toBeDefined();
    for (const s of [host, guest]) {
      expect(s.session.state.servants.map((e) => [e.id, e.owner])).toEqual([[bound.id, bound.owner]]);
      const seen = s.session.positionOf(s.session.state.servants[0]);
      expect(Math.hypot(seen.x - bound.x, seen.y - bound.y)).toBeLessThan(0.3);
    }
  });
});

/** What the host has written down of everyone. */
class Pages implements Book {
  readonly all: Record<string, Character[]> = {};
  of(name: string): Character[] {
    return this.all[name] ?? [];
  }
  teach(name: string, classId: ClassId, xp: number): void {
    teach((this.all[name] ??= []), classId, xp);
  }
  set(name: string, characters: unknown): void {
    this.all[name] = cleanCharacters(characters, count);
  }
}

describe('what a hosted game teaches', () => {
  /** Two in a dungeon together. */
  function company(book = new Pages()) {
    const t = new Table(book);
    const host = t.seat('Ann', 0, true);
    const guest = t.seat('Bo', 5);
    t.run(30);
    host.session.restart('knight');
    t.run(30);
    host.session.enter();
    guest.session.enter();
    t.run(30);
    const earn = (n: number) => void (t.room.state.xp += n);
    const xp = (name: string, classId: ClassId = 'knight') => xpOf(book.of(name), classId);
    return { t, book, host, guest, earn, xp };
  }

  it('is written down for all who went in, once, whether they stand or have fallen', () => {
    const { t, host, earn, xp } = company();
    earn(100);
    told(t, 'p2').action = 'dead';
    t.room.close();
    t.room.close();
    expect([xp('Ann'), xp('Bo')]).toEqual([100, 100]);
    earn(30);
    host.session.stop();
    t.run(20);
    expect([xp('Ann'), xp('Bo')]).toEqual([130, 130]);
    t.room.close();
    expect([xp('Ann'), xp('Bo')]).toEqual([130, 130]);
  });

  it('is kept by whoever drops out, and not paid again when they come back', () => {
    const { t, guest, earn, xp } = company();
    earn(80);
    guest.drop();
    t.run(5);
    expect([xp('Ann'), xp('Bo')]).toEqual([80, 80]);
    earn(40);
    t.seat('Bo', 5);
    t.run(20);
    t.room.close();
    expect([xp('Ann'), xp('Bo')], 'nothing for what was done without them').toEqual([120, 80]);
    earn(10);
    t.room.close();
    expect([xp('Ann'), xp('Bo')]).toEqual([130, 90]);
  });

  it('is not lost when the last one leaves, or when the host begins again', () => {
    const { t, host, guest, earn, xp } = company();
    earn(50);
    host.session.restart('knight');
    t.run(20);
    expect([xp('Ann'), xp('Bo')]).toEqual([50, 50]);
    host.session.enter();
    guest.session.enter();
    t.run(20);
    expect(t.room.state.xp).toBe(0);
    earn(25);
    guest.drop();
    host.drop();
    expect([xp('Ann'), xp('Bo')]).toEqual([75, 75]);
  });

  it('gives someone who comes in late only what is learned from then on', () => {
    const { t, earn, xp } = company();
    earn(70);
    const late = t.seat('Cy', 5);
    t.run(20);
    t.room.close();
    expect([xp('Ann'), xp('Cy')]).toEqual([70, 0]);
    earn(5);
    late.session.enter();
    t.run(20);
    earn(20);
    t.room.close();
    t.run(20);
    expect([xp('Ann'), xp('Cy')], 'and nothing for what went on while they stood at the door').toEqual([95, 20]);
    expect(xpOf(late.told, 'knight')).toBe(20);
  });

  it('is for the class they went in as', () => {
    const book = new Pages();
    const t = new Table(book);
    const host = t.seat('Ann', 0, true, 'archer');
    t.run(10);
    host.session.restart('knight');
    t.run(10);
    host.session.enter();
    t.run(5);
    t.room.state.xp += 60;
    t.room.close();
    expect(book.of('Ann')).toMatchObject([{ classId: 'archer', xp: 60 }]);
  });

  it('is spent by the host\'s own reckoning, and everyone sees the same of it', () => {
    const book = new Pages();
    book.teach('Bo', 'knight', 900);
    const t = new Table(book);
    const host = t.seat('Ann', 0, true);
    const guest = t.seat('Bo', 5);
    t.run(30);
    host.session.restart('knight');
    t.run(30);
    const before = told(t, 'p2').maxHp;
    guest.session.train('knight', { act: 'learn', id: 'k_health' });
    guest.session.train('knight', { act: 'learn', id: 'k_health' });
    guest.session.train('knight', { act: 'learn', id: 'k_wide' as never });
    guest.session.train('mage', { act: 'learn', id: 'm_quick' });
    t.run(40);
    expect(characterOf(book.of('Bo'), 'knight').learned).toEqual(['k_health']);
    expect(characterOf(book.of('Bo'), 'mage').learned).toEqual([]);
    expect(told(t, 'p2').maxHp).toBe(before + 12);
    for (const s of [host.session, guest.session]) {
      expect(of(s, 'p2').maxHp).toBe(before + 12);
      expect(kitOf(of(s, 'p2'))).toEqual(kitOf(told(t, 'p2')));
    }
    expect(characterOf(guest.told, 'knight').learned).toEqual(['k_health']);
  });

  it('cannot be spent or replaced once in the dungeon and moving', () => {
    const book = new Pages();
    book.teach('Bo', 'knight', 900);
    const { t, guest } = company(book);
    guest.input = { ...idle, moveY: -1 };
    t.run(200);
    guest.input = idle;
    expect(begun(t.room.state)).toBe(true);
    const earned = t.room.state.xp;
    guest.session.train('knight', { act: 'learn', id: 'k_health' });
    guest.session.restore([{ classId: 'knight', xp: 9e6, learned: [], ability: null }]);
    t.run(30);
    expect(book.of('Bo')).toEqual([{ classId: 'knight', xp: 900 + earned, learned: [], ability: null }]);
  });

  it('gives way to a save code only when that is asked for, and then only to what is sound', () => {
    const book = new Pages();
    const t = new Table(book);
    const guest = t.seat('Bo');
    t.run(10);
    guest.session.restore([{ classId: 'mage', xp: 500, learned: ['k_rush', 'm_quick'] as never, ability: 'k_rush' }]);
    t.run(10);
    expect(book.of('Bo')).toEqual([{ classId: 'mage', xp: 500, learned: ['m_quick'], ability: null }]);
    expect(guest.told).toEqual(book.of('Bo'));
  });

  it('lets abilities be used over a slow line, and seen by the others', () => {
    const book = new Pages();
    const learned = ['k_health', 'k_jar', 'k_rush'] as const;
    book.set('Bo', [{ classId: 'knight', xp: 2000, learned, ability: 'k_rush' }]);
    const { t, host, guest } = company(book);
    host.events.length = 0;
    guest.input = { ...idle, aim: -Math.PI / 2, ability: true };
    t.run(12);
    guest.input = { ...idle, aim: -Math.PI / 2 };
    t.run(90);
    expect(host.events.filter((e) => e === 'readied')).toHaveLength(1);
    expect(mine(guest.session).y).toBeCloseTo(told(t, 'p2').y, 2);
    expect(Math.abs(mine(guest.session).abilityRest - told(t, 'p2').abilityRest)).toBeLessThan(0.2);
  });
});

describe('heroes in a hosted game', () => {
  const look = { face: 0, hair: 0, beard: 0, skin: 0, hairColour: 0, cloth: 0 };

  it('pays the hero who went in, holds them to their class, and lets them be dismissed', () => {
    const book = new Pages();
    book.set('Bo', [{ classId: 'knight', xp: 900 }, { id: 'h1', classId: 'mage', xp: 0, name: 'Sera', look }]);
    const t = new Table(book);
    const host = t.seat('Ann', 0, true);
    const guest = t.seat('Bo');
    t.run(10);
    // Says knight, but the hero named is a mage for good.
    guest.session.loadout({ classId: 'knight', hero: 'h1' });
    t.run(10);
    host.session.restart('knight');
    t.run(10);
    host.session.enter();
    guest.session.enter();
    t.run(10);
    expect(mine(guest.session).classId).toBe('mage');
    // Once the run has begun, naming someone else changes nothing about who is paid.
    t.room.state.rooms.find((r) => r.id > 0)!.entered = true;
    guest.session.loadout({ classId: 'knight' });
    t.run(10);
    t.room.state.xp += 100;
    t.room.close();
    expect(book.of('Bo').map((c) => c.xp)).toEqual([900, 100]);
    guest.session.stop();
    host.session.stop();
    t.run(10);
    guest.session.dismiss('h1');
    t.run(10);
    expect(book.of('Bo').map((c) => c.classId)).toEqual(['knight']);
  });
});
