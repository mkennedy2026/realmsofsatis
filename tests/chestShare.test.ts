/** What one opened chest gives a party: the same things to each, a choice of their own, and the shared things once. */
import { describe, expect, it } from 'vitest';
import type { ToPlayer } from '../src/net/protocol';
import { Room } from '../src/net/room';
import { CHEST_COINS, CURSED_COINS } from '../src/sim/data/coins';
import { BAG, enter } from '../src/sim/gear';
import { plain } from '../src/sim/items';
import { inReach } from '../src/sim/loot';
import { NO_INPUT, type Chest, type PlayerInput, type PlayerState, type SimEvent } from '../src/sim/types';
import type { Simulation } from '../src/sim/world';
import { arena, only } from './arena';
import { broken } from './invariants';

function table(kind: Chest['kind'], party = 2) {
  const world = arena({ at: { x: 18, y: 13 } });
  const { sim, me, room } = world;
  const all = [me];
  for (let i = 2; i <= party; i++) all.push(Object.assign(sim.addPlayer(`p${i}`, 'knight'), { x: 18 + (i - 1) * 2, y: 16 }));
  const chest = (id: number, x = 18): Chest => ({ id, x, y: 12, roomId: room, kind, open: false, curse: kind === 'cursed' ? 'thirst' : null });
  sim.state.chests = [chest(0)];
  const step = (inputs: Record<string, Partial<PlayerInput>> = {}) => {
    const events = sim.step(Object.fromEntries(all.map((p) => [p.playerId, { ...NO_INPUT, aim: p.facing, ...inputs[p.playerId] }])));
    expect(broken(sim, events)).toBeNull();
    return events;
  };
  /** One player presses a thing for a tick and lets go. */
  const press = (p: PlayerState, input: Partial<PlayerInput> = { use: true }) => [...step({ [p.playerId]: input }), ...step()];
  return { sim, all, chest, step, press };
}

const looks = ({ id: _, ...rest }: PlayerState['bag'][number]) => rest;
const full = (sim: Simulation, p: PlayerState) => (p.bag = Array.from({ length: BAG }, () => enter(sim.state, plain('armingsword'))));
const downed = (p: PlayerState) => Object.assign(p, { action: 'dead', hp: 0 });

describe('a chest of arms', () => {
  it('still tips its things on the floor for someone alone', () => {
    const { sim, all: [me], press } = table('cursed', 1);
    const events = press(me);
    expect(sim.state.drops.length).toBeGreaterThan(0);
    expect(sim.state.drops.every((d) => d.for === undefined)).toBe(true);
    expect(me.bag).toEqual([]);
    expect(only(events, 'taken')).toEqual([]);
  });

  it('puts the same rolls in every bag, each with its own number, and tells each of theirs', () => {
    const { sim, all, press } = table('cursed', 3);
    const [a, b, c] = all;
    const events = press(a);
    expect(a.bag.length).toBeGreaterThan(0);
    expect(b.bag.map(looks)).toEqual(a.bag.map(looks));
    expect(c.bag.map(looks)).toEqual(a.bag.map(looks));
    const ids = all.flatMap((p) => p.bag.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(sim.state.drops).toEqual([]);
    for (const p of all) expect(only(events, 'taken').filter((e) => e.actorId === p.id).map((e) => e.item)).toEqual(p.bag);
    expect(only(events, 'spoils')).toEqual([]);
    expect(only(events, 'chestOpened')).toHaveLength(1);
  });

  it('gives it once, though others press at the same time or afterwards', () => {
    const { sim, all, step, press } = table('cursed');
    const [a, b] = all;
    Object.assign(b, { x: 18.3, y: 13 });
    const events = [...step({ p1: { use: true }, p2: { use: true } }), ...step(), ...press(b)];
    expect(only(events, 'chestOpened')).toHaveLength(1);
    expect(a.bag).toHaveLength(1);
    expect(b.bag).toHaveLength(1);
    expect(sim.state.drops).toEqual([]);
  });

  it('keeps a share for one whose bag is full, which nobody else can see or take', () => {
    const { sim, all, press } = table('cursed');
    const [a, b] = all;
    full(sim, b);
    const events = press(a);
    expect(b.bag).toHaveLength(BAG);
    const [kept] = sim.state.drops;
    expect(sim.state.drops).toHaveLength(1);
    expect(kept.for).toBe(b.id);
    expect(looks(kept.item)).toEqual(looks(a.bag[0]));
    expect(kept.item.id).not.toBe(a.bag[0].id);
    expect(only(events, 'denied')).toEqual([{ type: 'denied', actorId: b.id, why: 'bag' }]);

    Object.assign(a, { x: kept.x, y: kept.y });
    const near = inReach(sim.state, sim.dungeon, a);
    expect(near && 'drop' in near).toBeFalsy();
    b.bag.pop();
    Object.assign(a, { x: 10, y: 10 });
    Object.assign(b, { x: kept.x, y: kept.y });
    press(b);
    expect(b.bag.at(-1)).toEqual(kept.item);
    expect(sim.state.drops).toEqual([]);
  });

  it('counts the fallen in', () => {
    const { all, press } = table('cursed');
    const [a, b] = all;
    downed(b);
    press(a);
    expect(b.bag.map(looks)).toEqual(a.bag.map(looks));
  });

  it('curses only the one who opened it, and pays the coins once', () => {
    const { all, press } = table('cursed');
    const [a, b] = all;
    const events = press(a);
    expect(a.curse?.id).toBe('thirst');
    expect(b.curse).toBeNull();
    expect([a.coins, b.coins]).toEqual([CURSED_COINS, CURSED_COINS]);
    expect(only(events, 'coins')).toHaveLength(1);
  });
});

describe('a chest with a gift', () => {
  const offers = (events: SimEvent[], p: PlayerState) => only(events, 'offer').filter((e) => e.actorId === p.id);

  it('gives each their own choice, decided apart', () => {
    const { all, press } = table('loot');
    const [a, b] = all;
    const events = press(a);
    for (const p of all) {
      expect(p.offer).toHaveLength(3);
      expect(offers(events, p).map((e) => e.options)).toEqual([p.offer]);
      expect(p.coins).toBe(CHEST_COINS);
    }
    const [first, second] = [a.offer![0], b.offer![1]];
    press(b, { choose: 1 });
    expect(b.boons).toEqual([second]);
    expect(a.offer).not.toBeNull();
    press(a, { choose: 0 });
    expect(a.boons).toEqual([first]);
  });

  it('holds the next choice for one who has not answered the last', () => {
    const { sim, all, chest, press } = table('loot');
    const [a, b] = all;
    press(a);
    press(a, { choose: 0 });
    const waiting = b.offer;
    sim.state.chests.push(chest(1, 24));
    Object.assign(a, { x: 24, y: 13 });
    const events = press(a);
    expect(b.offer).toEqual(waiting);
    expect(offers(events, b)).toEqual([]);
    const after = press(b, { choose: 0 });
    expect(b.boons).toEqual([waiting![0]]);
    expect(b.offer).toHaveLength(3);
    expect(b.offer).not.toContain(waiting![0]);
    expect(offers(after, b)).toHaveLength(1);
    press(b, { choose: 0 });
    expect(b.boons).toHaveLength(2);
    expect(b.offer).toBeNull();
  });

  it('holds the choice of the fallen until they are up, and then tells them', () => {
    const { all, press, step } = table('loot');
    const [a, b] = all;
    downed(b);
    const events = press(a);
    expect(b.offer).toBeNull();
    expect(offers(events, b)).toEqual([]);
    Object.assign(b, { action: 'idle', hp: 30 });
    const after = [...step(), ...step()];
    expect(b.offer).toHaveLength(3);
    expect(offers(after, b)).toHaveLength(1);
  });

  it('is offered to someone alone just once', () => {
    const { all: [me], press } = table('loot', 1);
    const events = press(me);
    expect(offers(events, me)).toHaveLength(1);
    press(me, { choose: 0 });
    expect(me.boons).toHaveLength(1);
    expect(me.offer).toBeNull();
  });
});

describe('a piece of the key', () => {
  it('counts once however many stand there', () => {
    const { sim, all, press } = table('fragment', 3);
    press(all[0]);
    expect(sim.state.fragments).toBe(1);
    expect(all.map((p) => p.coins)).toEqual([CHEST_COINS, CHEST_COINS, CHEST_COINS]);
    expect(all.every((p) => !p.offer && !p.bag.length)).toBe(true);
  });
});

describe('over the host', () => {
  it('sends everyone the same news, with each one marked as whose it is', () => {
    const host = new Room('v', 'key', () => 12345);
    const heard: ToPlayer[][] = [[], []];
    const sends = heard.map((log) => (m: ToPlayer) => void log.push(structuredClone(m)));
    sends.forEach((send, i) => host.receive(send, { t: 'hello', version: 'v', token: `t${i}`, hostKey: i ? undefined : 'key', classId: 'knight' }));
    host.receive(sends[0], { t: 'start', difficulty: 'knight' });
    const [a, b] = host.state.players;
    host.state.chests = [{ id: 0, x: a.x, y: a.y - 1, roomId: 0, kind: 'cursed', open: false, curse: 'thirst' }];
    host.receive(sends[0], { t: 'input', seq: 1, input: { ...NO_INPUT, use: true } });
    for (let i = 0; i < 6; i++) host.tick();
    for (const log of heard) {
      const taken = log.flatMap((m) => (m.t === 'state' ? only(m.events, 'taken') : []));
      expect(taken.map((e) => e.actorId)).toEqual([a.id, b.id]);
      expect(taken[0].item.id).not.toBe(taken[1].item.id);
    }
  });
});
