import { expect, it } from 'vitest';
import { OnlineSession } from '../src/net/online';
import { Room, type Send } from '../src/net/room';
import { playableRealm } from '../src/sim/dungeon/levels';

it.each([2, 3, 4, 5])('restores a disconnected guest during the king’s reveal in a party of %i', (size) => {
  const room = new Room('v', 'key', () => 12345, playableRealm('2'));
  function join(index: number) {
    const session: OnlineSession = new OnlineSession({ send: message => room.receive(send, message) });
    const send: Send = message => session.receive(JSON.parse(JSON.stringify(message)));
    room.receive(send, { t: 'hello', version: 'v', token: `guest${index}`, hostKey: index === 0 ? 'key' : undefined, classId: 'knight' });
    return { send, session };
  }
  const party = Array.from({ length: size }, (_, i) => join(i));
  party[0].session.restart('knight');
  for (const { session } of party) expect(session.dungeon.realm).toBe('depths');
  const king = room.state.enemies.find(e => e.type === 'kingdong')!;
  room.state.players.forEach((p, i) => Object.assign(p, { x: king.homeX - 2 + i, y: king.homeY + 6 }));
  for (let i = 0; i < 60; i++) room.tick();
  expect(king.action).toBe('intro');
  const remaining = king.intro;
  const guest = room.state.players[1];
  guest.hp -= 7;
  const { hp, x, y } = guest;
  room.leave(party[1].send);
  for (let i = 0; i < 12; i++) room.tick();
  const { session } = join(1);
  expect(session.dungeon.seed).toBe(party[0].session.dungeon.seed);
  expect(session.state.players).toHaveLength(size);
  expect(session.state.players.find(p => p.playerId === session.localId)).toMatchObject({ hp, x, y });
  expect(king.intro).toBeLessThan(remaining);
  expect(session.state.enemies.find(e => e.type === 'kingdong')).toMatchObject({ action: 'intro', intro: king.intro });
}, 15000);
