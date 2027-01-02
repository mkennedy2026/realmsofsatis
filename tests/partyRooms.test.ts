import { describe, expect, it } from 'vitest';
import { Room } from '../src/net/room';
import type { ToPlayer } from '../src/net/protocol';
import { LEVELS } from '../src/sim/dungeon/levels';
import type { Dungeon } from '../src/sim/dungeon/types';

const SEEDS = Number(process.env.ROOM_SEEDS ?? 8);
const fighting = (d: Dungeon) => {
  const rooms = new Set(d.enemySpawns.map((e) => e.roomId));
  return [...rooms].reduce((sum, id) => sum + (d.rooms[id].x1 - d.rooms[id].x0 + 1) * (d.rooms[id].y1 - d.rooms[id].y0 + 1), 0) / rooms.size;
};

describe('rooms for a party', () => {
  for (const { number, build } of LEVELS.filter((l) => l.build)) {
    it(`level ${number} is put together for one to five, and grows with them`, { timeout: 900_000 }, () => {
      const mean = [1, 2, 3, 4, 5].map((party) => {
        let sum = 0;
        for (let seed = 1; seed <= SEEDS; seed++) sum += fighting(build!(seed, party));
        return sum / SEEDS;
      });
      process.stdout.write(`level ${number} room area against solo: ${mean.map((m) => (m / mean[0]).toFixed(2)).join(' ')}\n`);
      for (let i = 1; i < 5; i++) expect(mean[i]).toBeGreaterThan(mean[i - 1]);
      expect(mean[2] / mean[0]).toBeGreaterThan(1.4);
      expect(mean[4] / mean[0]).toBeLessThan(2.15);
    });
  }

  it('is laid out for those there at the start, and the guest is told how many', () => {
    let seed = 3;
    const room = new Room('v', 'k', () => seed++);
    const got: ToPlayer[][] = [[], []];
    const sends = got.map((list) => (m: ToPlayer) => void list.push(m));
    sends.forEach((send, i) => room.receive(send, { t: 'hello', version: 'v', hostKey: i ? undefined : 'k', classId: 'knight', unlocked: {}, token: `t${i}` }));
    room.receive(sends[0], { t: 'start', difficulty: 'page' });
    const world = got[1].filter((m) => m.t === 'world').at(-1) as Extract<ToPlayer, { t: 'world' }>;
    expect(world.difficulty).toBe('page');
    expect(world.party).toBe(2);
    const same = LEVELS[0].build!(world.seed, 2);
    for (const e of world.state.enemies) expect(same.enemySpawns.some((s) => s.x === e.homeX && s.y === e.homeY)).toBe(true);
  });
});
