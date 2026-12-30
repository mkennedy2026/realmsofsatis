/** Dongs Depths played through: by one, from the camp to the way down, and by a party in the king's hall and over a network. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OnlineSession } from '../src/net/online';
import type { ToHost, ToPlayer } from '../src/net/protocol';
import { Room, type Send } from '../src/net/room';
import { ENEMIES } from '../src/sim/data/enemies';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { LEVELS } from '../src/sim/dungeon/levels';
import { NO_INPUT, type EnemyTypeId, type PlayerInput } from '../src/sim/types';
import { Simulation, TICK } from '../src/sim/world';
import { makeDepthsBot } from './depthsBot';
import { broken } from './invariants';

describe('Dongs Depths', () => {
  it('can be finished alone, meeting each boss once', { timeout: 120_000 }, () => {
    const told: string[] = [];
    let won = 0;
    for (let seed = 1; seed <= 5 && !won; seed++) {
      const sim = new Simulation(buildDongsDepths(seed), seed, 'knight', 2);
      // A mage cleared 3 of the first 10 seeds with the current loot economy (archer 0 of 10).
      sim.addPlayer('p1', 'mage');
      const bot = makeDepthsBot(sim, 'p1');
      const met: EnemyTypeId[] = [];
      const stages: number[] = [];
      for (let i = 0; i < 60 * 1200 && sim.state.phase === 'playing'; i++) {
        const events = sim.step({ p1: bot() });
        expect(broken(sim, events)).toBeNull();
        for (const e of events) {
          if (e.type === 'bossIntro') met.push(sim.state.enemies.find((o) => o.id === e.actorId)!.type);
          if (e.type === 'stage') stages.push(e.stage);
        }
      }
      told.push(`${seed}: ${sim.state.phase}, met ${met}`);
      expect(new Set(met).size, told.join()).toBe(met.length);
      if (sim.state.phase !== 'victory') continue;
      won++;
      expect(met.sort()).toEqual(['kingdong', 'minerboss']);
      expect(stages).toEqual([2, 3]);
    }
    expect(won, told.join('; ')).toBe(1);
  });

  it.each([['minerboss', 2], ['kingdong', 3]] as const)('has a %s that a party of %i can beat', { timeout: 120_000 }, (type, party) => {
    let won = 0;
    for (let seed = 1; seed <= 8 && !won; seed++) {
      const sim = new Simulation(buildDongsDepths(seed), seed, 'knight', 2);
      const boss = sim.state.enemies.find((e) => e.type === type)!;
      sim.state.enemies = sim.state.enemies.filter((e) => e.roomId === boss.roomId);
      const bots = Array.from({ length: party }, (_, i) => {
        const p = sim.addPlayer(`p${i}`, i === 1 ? 'archer' : 'knight');
        const spots = [5, 6, 4].flatMap((r) => [0, 1, 2, 3, 4, 5].map((k) => ({ x: boss.x + Math.cos(k * 0.6) * r, y: boss.y + Math.sin(k * 0.6) * r })));
        Object.assign(p, spots.filter((at) => sim.map.isFree(at.x, at.y, 0.5) && sim.map.lineOfSight(at.x, at.y, boss.x, boss.y))[i]);
        return makeDepthsBot(sim, `p${i}`);
      });
      sim.setParty(party);
      for (let i = 0; i < 60 * 300 && boss.action !== 'dead' && sim.state.phase === 'playing'; i++) {
        const events = sim.step(Object.fromEntries(bots.map((bot, k) => [`p${k}`, bot()])));
        expect(broken(sim, events)).toBeNull();
      }
      if (boss.action === 'dead') won++;
    }
    expect(won).toBe(1);
  });
});

describe('over a network', () => {
  const { build } = LEVELS[1];
  beforeAll(() => void (LEVELS[1].build ??= buildDongsDepths));
  afterAll(() => void (LEVELS[1].build = build));

  function table() {
    const room = new Room('v', 'key', () => 12345, 2);
    const seats: { session: OnlineSession; input: PlayerInput; seen: string[] }[] = [];
    const seat = (name: string) => {
      const session: OnlineSession = new OnlineSession({ send: (m) => say(m) });
      const send: Send = (m) => session.receive(JSON.parse(JSON.stringify(m)) as ToPlayer);
      const say = (m: ToHost) => room.receive(send, JSON.parse(JSON.stringify(m)) as ToHost);
      const at = { session, input: { ...NO_INPUT }, seen: [] as string[] };
      say({ t: 'hello', version: 'v', token: name, hostKey: name === 'Ann' ? 'key' : undefined, classId: 'knight' });
      seats.push(at);
      return at;
    };
    const run = (ticks: number, watch: () => void = () => {}) => {
      for (let i = 0; i < ticks; i++) {
        for (const s of seats) if (s.session.ready) s.seen.push(...s.session.update(TICK, s.input).events.map((e) => e.type));
        room.tick();
        watch();
      }
    };
    return { room, seat, run };
  }

  it('everyone sees the same entrance, one who comes late sees what is left of it, and then the same fight', () => {
    const t = table();
    const ann = t.seat('Ann');
    const bo = t.seat('Bo');
    ann.session.restart('knight');
    t.run(5);
    const king = () => t.room.state.enemies.find((e) => e.type === 'kingdong')!;
    const place = () => t.room.state.players.forEach((p, i) => Object.assign(p, { x: king().homeX - 2 + i * 2, y: king().homeY + 6, hp: p.maxHp }));
    place();
    t.run(60);
    expect(king().action).toBe('intro');
    const cy = t.seat('Cy');
    t.run(12);
    for (const { session } of [ann, bo, cy]) {
      const theirs = session.state.enemies.find((e) => e.type === 'kingdong')!;
      expect(theirs.action).toBe('intro');
      expect(Math.abs(theirs.intro - king().intro)).toBeLessThan(0.1);
      expect(theirs.intro).toBeLessThan(ENEMIES.kingdong.intro! - 1);
    }
    expect([ann, bo].map((s) => s.seen.filter((e) => e === 'bossIntro').length)).toEqual([1, 1]);

    let hazards = 0;
    let molten = 0;
    t.run(60 * 25, () => {
      place();
      if (t.room.state.tick % 300 === 0) king().hp = Math.min(king().hp, Math.round(king().maxHp * (king().stage === 1 ? 0.6 : 0.3)));
      hazards = Math.max(hazards, bo.session.state.hazards.length);
      if (bo.session.state.enemies.find((e) => e.type === 'kingdong')!.molten) molten++;
    });
    expect(hazards).toBeGreaterThan(0);
    expect(molten).toBeGreaterThan(0);
    for (const { session } of [ann, bo, cy]) expect(session.state.enemies.find((e) => e.type === 'kingdong')!.stage).toBe(king().stage);
    expect(ann.seen).toEqual(expect.arrayContaining(['ground', 'erupted', 'stage']));
  });
});
