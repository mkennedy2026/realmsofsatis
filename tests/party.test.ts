import { describe, expect, it } from 'vitest';
import { OnlineSession } from '../src/net/online';
import type { ToHost, ToPlayer } from '../src/net/protocol';
import { Room, type Send } from '../src/net/room';
import { BOON_IDS } from '../src/sim/data/boons';
import { TICK } from '../src/sim/world';
import type { ClassId, PlayerInput } from '../src/sim/types';

const idle: PlayerInput = { moveX: 0, moveY: 0, aim: 0, attack: false, block: false, dodge: false, drink: false, use: false, choose: -1, order: null };

/** A room and those playing in it, joined by lines that hold everything back a set number of ticks, and speak only JSON. */
class Table {
  readonly room = new Room('v', 'key', () => 12345);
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
    const seat = { session, input: idle, events: [] as string[], drop: () => ((open = false), this.room.leave(send)) };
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
    const { t, host, guest } = party();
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
