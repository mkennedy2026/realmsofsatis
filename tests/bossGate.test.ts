import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Room, type Send } from '../src/net/room';
import { LEVELS } from '../src/sim/dungeon/levels';
import { FRAGMENTS } from '../src/sim/loot';
import { NO_INPUT } from '../src/sim/types';

it('does not expose a boss-only trial through the production party launcher', () => {
  const entry = readFileSync(new URL('../server/host.ts', import.meta.url), 'utf8');
  expect(entry).not.toContain('SATIS_BOSS');
});

it.each([2, 5])('keeps the way in to the king open for a party of %i until all of them have walked in', (size) => {
  const room = new Room('v', 'key', () => 4242, 2);
  const sends: Send[] = Array.from({ length: size }, () => () => {});
  sends.forEach((send, i) => room.receive(send, { t: 'hello', version: 'v', token: `g${i}`, hostKey: i ? undefined : 'key', classId: 'knight' }));
  room.receive(sends[0], { t: 'start', difficulty: 'knight' });
  const s = room.state;
  const gate = LEVELS[1].build!(4242, size).barriers.find(b => b.kind === 'gate')!;
  const hallId = s.enemies.find(e => e.type === 'kingdong')!.roomId;
  s.fragments = FRAGMENTS;
  Object.assign(s.players[0], { x: (gate.x0 + gate.x1 + 1) / 2, y: gate.y1 + 1.2 });
  room.receive(sends[0], { t: 'input', seq: 0, input: { ...NO_INPUT, use: true } });
  room.tick();
  expect(s.opened).toContain(gate.id);
  s.players.forEach((p, at) => Object.assign(p, { x: (gate.x0 + gate.x1 + 1) / 2 + (at % 2 ? 0.45 : -0.45), y: gate.y1 + 1.6 + Math.floor(at / 2) * 0.9, facing: -Math.PI / 2 }));
  const walk = (who: Send[], until: () => boolean) => {
    for (let i = 0; i < 60 * 8 && !until(); i++) {
      for (const p of s.players) p.hp = p.maxHp;
      for (const send of who) room.receive(send, { t: 'input', seq: seq++, input: { ...NO_INPUT, moveY: -1 } });
      room.tick();
    }
  };
  let seq = 1;
  const hall = s.rooms[hallId];
  walk(sends.slice(0, 1), () => hall.locked);
  expect(hall.admitting).toBe(true);
  room.receive(sends[0], { t: 'input', seq: seq++, input: NO_INPUT });
  walk(sends.slice(1), () => !hall.admitting);
  expect([hall.admitting, hall.locked]).toEqual([false, true]);
}, 30000);
