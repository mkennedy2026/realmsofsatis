import { describe, expect, it } from 'vitest';
import { LocalSession } from '../src/net/session';
import { Room } from '../src/net/room';
import type { ToPlayer } from '../src/net/protocol';
import { cleared, fresh, settle, setOut } from '../src/meta/profile';
import { TRIUMPH } from '../src/sim/data/coins';
import { deeperThan } from '../src/sim/dungeon/levels';

const party = () => {
  let seed = 7;
  const room = new Room('v', 'k', () => seed++);
  const join = (hostKey?: string) => {
    const got: ToPlayer[] = [];
    const send = (m: ToPlayer) => void got.push(m);
    room.receive(send, { t: 'hello', version: 'v', hostKey, classId: 'knight', unlocked: {}, token: hostKey ? 'h' : 'g' });
    return { send, got, world: () => got.filter((m) => m.t === 'world').at(-1) as Extract<ToPlayer, { t: 'world' }> };
  };
  const host = join('k'), guest = join();
  room.receive(host.send, { t: 'start', difficulty: 'knight' });
  return { room, host, guest, join };
};

describe('on from the first dungeon to the second', () => {
  it('only the host may, and only once the level is won', () => {
    const { room, host, guest } = party();
    room.receive(host.send, { t: 'descend' });
    expect(room.level).toBe(1);
    room.state.phase = 'victory';
    room.receive(guest.send, { t: 'descend' });
    expect(room.level).toBe(1);
    room.receive(host.send, { t: 'descend' });
    expect(room.level).toBe(2);
    expect(room.state.phase).toBe('playing');
  });

  it('takes everyone as they are, the fallen on their feet, and nobody is rebuilt from their record', () => {
    const { room, host, guest } = party();
    const [a, b] = room.state.players;
    Object.assign(a, { coins: 77, boons: ['vigor'], maxHp: a.maxHp + 25 });
    Object.assign(b, { coins: 5, action: 'dead', hp: 0 });
    room.state.stones = 2;
    room.state.phase = 'victory';
    room.receive(host.send, { t: 'descend' });
    const [c, d] = room.state.players;
    expect(c).toMatchObject({ coins: 77, boons: ['vigor'], maxHp: a.maxHp, hp: a.maxHp });
    expect(d).toMatchObject({ coins: 5, action: 'idle', hp: b.maxHp });
    expect(room.state.stones).toBe(2);
    expect(guest.world()).toMatchObject({ level: 2, started: true, deeper: true, fresh: false });
    // What the client says of itself on arriving does not undo the run.
    room.receive(host.send, { t: 'loadout', classId: 'mage', unlocked: {} });
    expect(room.state.players[0]).toMatchObject({ classId: 'knight', coins: 77 });
    for (let i = 0; i < 90; i++) room.tick();
    expect(room.state.phase).toBe('playing');
  });

  it('keeps a place for someone who had dropped out', () => {
    const { room, host, guest, join } = party();
    room.state.players[1].coins = 31;
    room.leave(guest.send);
    room.state.phase = 'victory';
    room.receive(host.send, { t: 'descend' });
    const back = join();
    expect(back.world()).toMatchObject({ level: 2, fresh: false });
    expect(room.state.players[1].coins).toBe(31);
  });

  it('starts the next run from the top again', () => {
    const { room, host } = party();
    room.state.phase = 'victory';
    room.receive(host.send, { t: 'descend' });
    room.receive(host.send, { t: 'start', difficulty: 'knight' });
    expect(room.level).toBe(1);
    expect(room.state.players[0].coins).toBe(0);
  });

  it('works for one player alone, and ends at the bottom', () => {
    const session = new LocalSession(1, 'knight');
    expect(session.descend()).toBe(false);
    session.state.players[0].coins = 40;
    session.state.phase = 'victory';
    expect(session.descend()).toBe(true);
    expect([session.level, session.state.phase, session.state.players[0].coins]).toEqual([2, 'playing', 40]);
    expect(deeperThan(2)).toBeUndefined();
  });

  it('pays for the first win once and brings the purse home only at the end', () => {
    const p = fresh();
    setOut(p, false, 'knight');
    expect(cleared(p, 60, 100)).toBe(TRIUMPH);
    expect(p.coins).toBe(TRIUMPH);
    expect(settle(p)).toBe(60);
    expect(p.coins).toBe(TRIUMPH + 60);
  });
});
