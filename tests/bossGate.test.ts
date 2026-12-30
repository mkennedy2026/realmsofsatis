/** The way of trying out a boss alone, which the host program can be started in. */
import { expect, it } from 'vitest';
import { Room, type Send } from '../src/net/room';
import { NO_INPUT } from '../src/sim/types';

it.each([[1, 1], [2, 1], [2, 2], [2, 5]])('level %i with a party of %i begins at the open gate, with powers to choose', (level, size) => {
  const room = new Room('v', 'key', () => 4242, level, undefined, true);
  const sends: Send[] = Array.from({ length: size }, () => () => {});
  sends.forEach((send, i) => room.receive(send, { t: 'hello', version: 'v', token: `g${i}`, hostKey: i ? undefined : 'key', classId: 'knight' }));
  room.receive(sends[0], { t: 'start', difficulty: 'knight' });
  const s = room.state;
  // What each browser says on the way in must not take the choices away.
  for (const send of sends) room.receive(send, { t: 'loadout', classId: 'knight' });
  expect(s.players.every((p) => p.offer?.length === 3 && p.owed?.length === 5)).toBe(true);
  expect(new Set(s.enemies.map((e) => e.roomId)).size).toBe(1);
  for (let i = 0; i < 60; i++) room.tick();
  expect(s.rooms.some((r) => r.introduced)).toBe(false);
  let seq = 0;
  for (let i = 0; i < 60 * 8 && !s.rooms.some((r) => r.introduced); i++) {
    for (const send of sends) room.receive(send, { t: 'input', seq: seq++, input: { ...NO_INPUT, moveY: -1, choose: i % 20 ? -1 : 0 } });
    room.tick();
  }
  expect(s.enemies.some((e) => e.action === 'intro')).toBe(true);
}, 30000);

it.each([2, 5])('keeps the way in to the king open for a party of %i until all of them have walked in', (size) => {
  const room = new Room('v', 'key', () => 4242, 2, undefined, true);
  const sends: Send[] = Array.from({ length: size }, () => () => {});
  sends.forEach((send, i) => room.receive(send, { t: 'hello', version: 'v', token: `g${i}`, hostKey: i ? undefined : 'key', classId: 'knight' }));
  room.receive(sends[0], { t: 'start', difficulty: 'knight' });
  const s = room.state;
  const walk = (who: Send[], until: () => boolean) => {
    for (let i = 0; i < 60 * 8 && !until(); i++) {
      // Only the way in is on trial here, not the fight.
      for (const p of s.players) p.hp = p.maxHp;
      for (const send of who) room.receive(send, { t: 'input', seq: seq++, input: { ...NO_INPUT, moveY: -1 } });
      room.tick();
    }
  };
  let seq = 0;
  walk(sends.slice(0, 1), () => s.rooms.some((r) => r.locked));
  const hall = s.rooms.find((r) => r.locked)!;
  expect(hall.admitting).toBe(true);
  room.receive(sends[0], { t: 'input', seq: seq++, input: NO_INPUT });
  walk(sends.slice(1), () => !hall.admitting);
  expect([hall.admitting, hall.locked]).toEqual([false, true]);
}, 30000);
