/** What people hold is drawn: every item, on everyone who can use it, in every pose the game can ask for. */
import { existsSync, readFileSync } from 'node:fs';
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { ARMS_COLUMNS, ARMS_ROWS, armsPicture } from '../src/client/config';
import { frameName, heldSheet, outfitSheets, sheetWith, TRICK_SHEETS } from '../src/client/render/frames';
import { Wardrobe } from '../src/client/render/wardrobe';
import { BASES, BASE_IDS, choices, usable } from '../src/sim/data/arms';
import { attackDuration, attackOf } from '../src/sim/combat';
import { CLASS_IDS } from '../src/sim/data/classes';
import { ENEMIES } from '../src/sim/data/enemies';
import { LEVELS } from '../src/sim/dungeon/levels';
import { kitOf, outfit, plain } from '../src/sim/items';
import { TAU } from '../src/sim/math';
import type { EnemyState, EnemyTypeId, Entity, PlayerState } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena } from './arena';

interface Atlas {
  textures: { image: string; frames: { filename: string }[] }[];
  front?: Record<string, string[]>;
}
const path = (file: string) => new URL(`../public/assets/${file}`, import.meta.url);
const read = (key: string): Atlas => JSON.parse(readFileSync(path(`${key}.json`), 'utf8')) as Atlas;
const names = (a: Atlas): string[] => a.textures.flatMap((t) => t.frames.map((f) => f.filename));

describe('looks', () => {
  it('asks for the figure and both of its hands', () => {
    expect(outfitSheets('knight', outfit('knight'))).toEqual(['knight', 'knight_armingsword', 'knight_heater']);
  });

  it('can put every item on someone', () => {
    for (const id of BASE_IDS) expect(BASES[id].for.length, id).toBeGreaterThan(0);
  });

  it('has a picture of every item for everyone, and the paladin their own heater', () => {
    for (const classId of CLASS_IDS) {
      const pictures = BASE_IDS.map((id) => armsPicture(id, classId));
      expect(new Set(pictures).size).toBe(BASE_IDS.length);
      expect(Math.max(...pictures)).toBeLessThan(ARMS_COLUMNS * ARMS_ROWS);
    }
    expect(armsPicture('heater', 'paladin')).not.toBe(armsPicture('heater', 'knight'));
  });

  describe.each(CLASS_IDS)('%s', (classId) => {
    const figure = read(classId);
    const poses = new Set(names(figure));
    const items = BASE_IDS.filter((id) => usable(id, classId));

    it.each(items)('holds the %s', (base) => {
      const sheet = read(heldSheet(classId, base));
      for (const t of sheet.textures) expect(existsSync(path(t.image)), t.image).toBe(true);
      const frames = names(sheet);
      // Laid over the figure frame by frame, so it can have none of its own.
      expect(frames.filter((f) => !poses.has(f))).toEqual([]);
      // It may be put away to drink, or be out of sight behind them, but never for a whole pose otherwise.
      const seen = new Set(frames.map((f) => f.replace(/_\d+_/, ' ')));
      const never = [...new Set([...poses].map((f) => f.replace(/_\d+_/, ' ')))].filter((pose) => !seen.has(pose) && !pose.startsWith('drink'));
      expect(never).toEqual([]);
    });

    it('knows which hand is nearer', () => {
      expect(Object.keys(figure.front ?? {}).sort()).toEqual([...choices(classId, 'offhand')].sort());
      for (const list of Object.values(figure.front!)) {
        expect(list.filter((f) => !poses.has(f))).toEqual([]);
        // Turn round, and the other hand is in front.
        expect(list.length).toBeGreaterThan(poses.size * 0.1);
        expect(list.length).toBeLessThan(poses.size * 0.9);
      }
    });
  });
});

/** Turns someone round and round while they do something, and notes every picture that there is not. */
function watch<T extends Entity>(who: T) {
  const sheets = new Map<string, Set<string>>();
  const lacking = new Set<string>();
  const seen = new Set<string>();
  const look = (as: Partial<T>, seconds = 1, walks = 0) => {
    for (let k = 0; k < 16; k++) {
      for (let t = 0; t < seconds; t += 0.02) {
        const e = { ...who, ...as, facing: (k / 16) * TAU, actionTime: t, walked: walks * t };
        const frame = frameName(e, t);
        const sheet = sheetWith(e, frame);
        if (!sheets.has(sheet)) sheets.set(sheet, new Set(names(read(sheet))));
        if (!sheets.get(sheet)!.has(frame)) lacking.add(`${sheet} ${frame}`);
        seen.add(`${sheet} ${frame.split('_')[0]}`);
      }
    }
  };
  return { look, lacking, seen };
}

describe('nobody is ever without a picture', () => {
  const sheets = new Set<string>();

  it.each(Object.keys(ENEMIES) as EnemyTypeId[])('%s, whatever it does', (type) => {
    const [foe] = arena({ foes: [[type, 18, 9]], still: true }).foes;
    const { look, lacking, seen } = watch<EnemyState>(foe);
    look({ action: 'idle', moving: false }, 2);
    look({ action: 'move', moving: true }, 1, 3);
    for (const action of ['stagger', 'dead', 'sunk', 'rise', 'sink', 'vanish'] as const) look({ action, moving: false });
    const { style, moves = [ENEMIES[type].attack] } = ENEMIES[type];
    if (style === 'boss') look({ action: 'roar' });
    if (style === 'captain' || style === 'caller') look({ action: 'call' });
    // A thief never strikes a blow, and so has none drawn.
    if (style !== 'thief') moves.forEach((_, move) => look({ action: 'attack', move }, attackDuration(attackOf({ ...foe, move })) + 0.1, 9));
    expect([...lacking]).toEqual([]);
    for (const s of seen) sheets.add(s.split(' ')[0]);
  });

  it('and every sheet that is loaded for their tricks is used', () => {
    expect(TRICK_SHEETS.filter((s) => !sheets.has(s))).toEqual([]);
  });

  it.each(CLASS_IDS)('a %s, whatever they do', (classId) => {
    const { me } = arena({ classId });
    const { look, lacking } = watch<PlayerState>(me);
    const kit = kitOf(me);
    look({ action: 'idle', moving: false }, 2);
    look({ action: 'move', moving: true }, 1, 3);
    for (const action of ['stagger', 'dead'] as const) look({ action, moving: false });
    look({ action: 'charge' }, kit.chargeTime + 0.1);
    look({ action: 'roll' }, kit.roll.duration);
    look({ action: 'drink' }, kit.flask.duration);
    for (const heavy of [false, true]) for (const combo of [0, 1]) look({ action: 'attack', heavy, combo }, attackDuration(attackOf({ ...me, heavy })) + 0.1);
    if (kit.skill) look({ action: 'skill' }, attackDuration(kit.skill));
    else {
      look({ action: 'block', moving: false }, 2);
      look({ action: 'block', moving: true }, 1, 3);
      for (const parried of [0.05, 0.2]) look({ parried });
    }
    expect([...lacking]).toEqual([]);
  });
});

/** Just enough of a scene to load things into. What is in `lost` never comes. */
function pretend(lost: string[] = []) {
  const here = new Map<string, Set<string>>();
  const asked: string[] = [];
  let done: (() => void)[] = [];
  const load = {
    once: (_: string, f: () => void) => void done.push(f),
    setPath: () => load,
    multiatlas: (key: string) => {
      asked.push(key);
      if (!lost.includes(key)) here.set(key, new Set(['idle_0_0']));
      return load;
    },
    start: () => {
      const ready = done;
      done = [];
      setTimeout(() => ready.forEach((f) => f()), 1);
    },
  };
  const scene = {
    load,
    textures: { exists: (key: string) => here.has(key), get: (key: string) => ({ has: (frame: string) => here.get(key)!.has(frame) }) },
    cache: { json: { remove: () => undefined, get: (key: string) => (key === 'knight' ? { front: { heater: ['idle_3_0'], tower: [] } } : undefined) } },
  };
  return { wardrobe: new Wardrobe(scene as unknown as Phaser.Scene), asked };
}

describe('the wardrobe', () => {
  it('fetches a class with what it holds, once', async () => {
    const { wardrobe, asked } = pretend();
    const gear = outfit('mage');
    expect(wardrobe.ready('mage', gear)).toBe(false);
    expect(await Promise.all([wardrobe.fetch('mage', gear), wardrobe.fetch('mage', gear)])).toEqual([true, true]);
    expect(asked.sort()).toEqual(['mage', 'mage_staff', 'mage_tome']);
    expect(wardrobe.ready('mage', gear)).toBe(true);
    expect(wardrobe.has('mage_staff', 'idle_0_0')).toBe(true);
    expect(wardrobe.has('mage_staff', 'drink_0_0')).toBe(false);
    expect(wardrobe.has('mage_wand', 'idle_0_0')).toBe(false);
  });

  it('says so when something will not come', async () => {
    vi.useFakeTimers();
    const { wardrobe, asked } = pretend(['mage_tome']);
    const got = wardrobe.fetch('mage', outfit('mage'));
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect(await got).toBe(false);
    expect(asked.filter((k) => k === 'mage_tome')).toHaveLength(2);
  });

  it('fetches what is picked up, if they could hold it', async () => {
    const { wardrobe, asked } = pretend();
    const me = new Simulation(LEVELS[0].build!(1), 5).addPlayer('a', 'knight');
    await wardrobe.fetch('knight', me.gear);
    asked.length = 0;
    me.bag.push(...(['broadsword', 'longbow', 'tower', 'heater'] as const).map((id, i) => ({ ...plain(id), id: 900 + i })));
    for (let i = 0; i < 5; i++) wardrobe.keepUp(me);
    await vi.waitFor(() => expect(wardrobe.has('knight_tower', 'idle_0_0')).toBe(true));
    expect(asked.sort()).toEqual(['knight_broadsword', 'knight_tower']);
  });

  it('does not ask again at once for what would not come', async () => {
    vi.useFakeTimers();
    const { wardrobe, asked } = pretend(['knight_tower']);
    const me = new Simulation(LEVELS[0].build!(1), 5).addPlayer('a', 'knight', { offhand: plain('tower') });
    wardrobe.keepUp(me);
    await vi.advanceTimersByTimeAsync(5000);
    const before = asked.length;
    wardrobe.keepUp(me);
    expect(asked).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(20000);
    wardrobe.keepUp(me);
    expect(asked).toHaveLength(before + 1);
    vi.useRealTimers();
  });

  it('knows which hand passes in front', () => {
    const { wardrobe } = pretend();
    const me = new Simulation(LEVELS[0].build!(1), 5).addPlayer('a', 'knight');
    expect(wardrobe.offhandInFront(me, 'idle_3_0')).toBe(true);
    expect(wardrobe.offhandInFront(me, 'idle_4_0')).toBe(false);
  });
});
