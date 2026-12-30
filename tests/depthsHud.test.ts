/** The heads-up display itself, on a stand-in canvas with the menu left out. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hud } from '../src/client/hud/hud';
import type { Game } from '../src/client/game';
import { BOONS } from '../src/sim/data/boons';
import { LEVELS } from '../src/sim/dungeon/levels';
import { NO_INPUT, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';

// Some of what the display imports makes pictures as it loads.
vi.hoisted(() => vi.stubGlobal('Image', class {}));
const menus = vi.hoisted(() => [] as { level?: unknown; choose: (index: number) => void }[]);
vi.mock('../src/client/menu/menu', () => ({
  Menu: class {
    layout = null;
    level?: unknown;
    choose: (index: number) => void;
    constructor(handlers: { choose: (index: number) => void }) {
      this.choose = handlers.choose;
      menus.push(this);
    }
    hide() {}
    show() {}
    wait() {}
    say() {}
    readPad() {}
  },
}));

/** Takes any call and keeps the words written. */
function context(written: string[]): CanvasRenderingContext2D {
  const kept: Record<string | symbol, unknown> = {
    measureText: (t: string) => ({ width: t.length * 7 }),
    fillText: (t: string) => written.push(t),
  };
  return new Proxy(kept, { get: (o, k) => (k in o ? o[k] : () => {}) }) as unknown as CanvasRenderingContext2D;
}

let now = 0;
let written: string[] = [];
beforeEach(() => {
  now = 10_000;
  written = [];
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const nothing = { addEventListener() {} };
  vi.stubGlobal('window', { ...nothing, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('document', { ...nothing, baseURI: 'http://localhost/', createElement: () => ({ getContext: () => context([]) }) });
});

function game(level: number, seed = 3) {
  const dungeon = LEVELS[level - 1].build!(seed);
  const sim = new Simulation(dungeon, 3, 'knight', level);
  const me = sim.addPlayer('p1');
  const audio = { play: vi.fn(), entrance: vi.fn(), forgetEntrances: vi.fn() };
  const session = { level, dungeon, state: sim.state, localId: 'p1', positionOf: (e: { x: number; y: number }) => e };
  const world = {
    session,
    audio,
    view: { kingEntrance: false },
    me: () => me,
    unit: () => 1,
    boss: () => null,
    standing: () => ({ level: 1, into: 0, next: 10 }),
    watchedPlayer: () => undefined,
    screenOf: () => ({ x: 0, y: 0 }),
    syncMouseLook: vi.fn(),
    controls: { touch: false, release() {}, swallow() {}, fingers: {}, canUse: false, choice: -1 },
  };
  const canvas = { width: 1200, height: 800, getContext: () => context(written), addEventListener() {} };
  const hud = new Hud(canvas as unknown as HTMLCanvasElement, world as unknown as Game);
  const frame = () => {
    written.length = 0;
    hud.update();
    return written.join(' | ');
  };
  /** What is on screen a moment after something has happened. */
  const after = (ev: SimEvent) => {
    hud.onSim(ev);
    now += 600;
    return frame();
  };
  hud.forget();
  hud.screen = 'none';
  return { hud, sim, me, dungeon, audio, frame, after, controls: world.controls, syncMouseLook: world.syncMouseLook };
}

it('opens a pending power offer and queues the selection while recapturing the mouse', () => {
  const { hud, me, frame, controls, syncMouseLook } = game(2);
  me.offer = [Object.values(BOONS).find(boon => boon.kind === 'power')!.id];
  frame();
  expect(hud.screen).toBe('boon');
  expect(me.offer).not.toBeNull();
  menus.at(-1)!.choose(0);
  expect(hud.screen).toBe('none');
  expect(controls.choice).toBe(0);
  expect(syncMouseLook).toHaveBeenLastCalledWith(true);
});

it('calls out health below a quarter without waiting for a heal or another hit', () => {
  const { me, frame } = game(2);
  me.hp = me.maxHp * 0.24;
  expect(frame()).toContain('LOW HEALTH');
  me.hp = me.maxHp * 0.4;
  expect(frame()).not.toContain('LOW HEALTH');
});

it.each([0, 1])('explains that opening vault %i only seals the other vault, after it empties', (choice) => {
  const { dungeon, sim, me, after } = game(2);
  const pair = dungeon.forks[0];
  const [chosen, other] = [pair[choice], pair[1 - choice]];
  const chest = sim.state.chests.find((c) => c.roomId === chosen)!;
  const otherChest = sim.state.chests.find((c) => c.roomId === other)!;
  const friend = sim.addPlayer('p2');
  Object.assign(friend, { x: otherChest.x, y: otherChest.y + 0.95 });
  Object.assign(me, { x: chest.x, y: chest.y + 0.95 });
  const events = sim.step({ p1: { ...NO_INPUT, use: true }, p2: NO_INPUT });
  expect(events).toContainEqual(expect.objectContaining({ type: 'chestOpened', chestId: chest.id }));
  expect(events.filter((ev) => ev.type === 'locked')).toEqual([]);
  expect(sim.state.rooms[other]).toMatchObject({ shut: true, locked: false });
  expect(sim.step({ p1: NO_INPUT, p2: { ...NO_INPUT, use: true } })).toContainEqual(expect.objectContaining({ type: 'denied', why: 'shut' }));
  Object.assign(friend, dungeon.playerSpawns[0]);
  const locks = sim.step({ p1: NO_INPUT, p2: NO_INPUT }).filter((ev) => ev.type === 'locked');
  expect(locks).toEqual([{ type: 'locked', roomId: other }]);
  expect(sim.state.rooms[chosen]).toMatchObject({ shut: false, locked: false });
  // The treasure choice can cover the HUD; verify the announcement with the reward modal dismissed.
  me.offer = null;
  const message = after(locks[0]);
  expect(message).toContain(`${dungeon.rooms[other].name} is sealed.`);
  expect(message).not.toMatch(/nobody leaves/i);
});

it('teaches the one-bell rule, counts the party strikes, and explains a wrong count', () => {
  const {dungeon,me,sim,frame,after} = game(2, 2);
  const spot = sim.dungeon.puzzles.find(q => q.kind === 'count')!;
  const room = dungeon.rooms[spot.roomId];
  Object.assign(me,{x:(room.x0+room.x1)/2,y:(room.y0+room.y1)/2});
  expect(after({type:'roomEntered',roomId:room.id})).toMatch(/lit candle group/i);
  const tally = sim.state.puzzles[spot.id];
  Object.assign(tally,{step:3,left:1.4});
  expect(frame()).toMatch(/3 strikes.*1.4/);
  Object.assign(tally,{step:0,left:0});
  expect(after({type:'undone',puzzle:spot.id,x:me.x,y:me.y})).toMatch(/wrong count/i);
  tally.solved=true;
  expect(frame()).not.toMatch(/one strike per/i);
});

describe('the menu is told which level it is', () => {
  it.each([1, 2])('level %i, as soon as there is a menu', (level) => {
    menus.length = 0;
    game(level);
    expect(menus[0].level).toBe(LEVELS[level - 1]);
  });
});

describe('a boss entrance on screen', () => {
  const meet = (level: number) => {
    const g = game(level);
    const boss = g.sim.state.enemies.find((e) => e.type === (level === 1 ? 'dutchman' : 'kingdong'))!;
    Object.assign(boss, { action: 'intro', intro: 2 });
    return { ...g, boss };
  };

  it.each([
    [1, 'The Flying Dutchman', 'Captain of the Drowned'],
    [2, 'King Dong', 'Lord Under the Mountain'],
  ])('is announced on level %i from the state, with no event, and sounded', (level, name, epithet) => {
    const g = meet(level);
    const seen = g.frame();
    expect(seen).toContain(name);
    expect(seen).toContain(epithet);
    expect(g.audio.entrance).toHaveBeenCalledWith(`${g.boss.roomId}:${g.boss.id}`);
  });

  it('keeps other announcements out of its way', () => {
    const g = meet(2);
    expect(g.after({ type: 'locked', roomId: g.boss.roomId })).not.toContain('The gates drop');
  });

  it('waits while a menu is up', () => {
    const g = meet(2);
    g.hud.screen = 'pause';
    expect(g.frame()).not.toContain('Lord Under the Mountain');
    expect(g.audio.entrance).not.toHaveBeenCalled();
  });

  it('is forgotten along with the run', () => {
    const g = meet(2);
    g.audio.forgetEntrances.mockClear();
    g.hud.forget();
    expect(g.audio.forgetEntrances).toHaveBeenCalled();
  });
});

describe('what Dongs Depths says', () => {
  const said = () => {
    const g = game(2);
    const hall = g.dungeon.rooms.find((r) => r.role === 'hall')!;
    const lair = g.dungeon.rooms.find((r) => r.role === 'lair')!;
    const boss = (type: string) => g.sim.state.enemies.find((e) => e.type === type)!.id;
    const events: SimEvent[] = [
      { type: 'roomEntered', roomId: 0 },
      { type: 'roomEntered', roomId: hall.id },
      { type: 'locked', roomId: hall.id },
      { type: 'locked', roomId: lair.id },
      { type: 'explored' },
      { type: 'fragment', count: 3 },
      { type: 'barrierOpened', id: 0, kind: 'gate', x: 0, y: 0 },
      { type: 'enraged', actorId: boss('minerboss'), x: 0, y: 0 },
      { type: 'enraged', actorId: boss('kingdong'), x: 0, y: 0 },
      { type: 'exitOpened', x: 0, y: 0 },
    ];
    return { g, events };
  };

  it('has something to say each time, and nothing of captains or ships', () => {
    const { g, events } = said();
    for (const ev of events) {
      g.hud.onSim(ev);
      now += 600;
      // Only the banner: the rest of the display is the same whatever has happened.
      const { heading, note } = g.hud as unknown as { heading: { text: string }; note: { text: string } };
      const banner = `${heading.text} ${note.text}`;
      expect(banner.trim(), ev.type).not.toBe('');
      expect(banner, ev.type).not.toMatch(/captain|dutch|ship|drowned|hatch|gun|undefined/i);
      now += 6000;
    }
  });

  it('nor does its map', () => {
    const { g } = said();
    g.hud.screen = 'map';
    const page = g.frame();
    expect(page).toContain('Dongs Depths');
    expect(page).toContain('throne door');
    expect(page).not.toMatch(/captain/i);
  });

  it('while Dutches Dungeon keeps its captain', () => {
    const g = game(1);
    g.hud.screen = 'map';
    expect(g.frame()).toContain("The captain's door");
  });
});