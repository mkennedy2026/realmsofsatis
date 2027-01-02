import { describe, expect, it } from 'vitest';
import { ACTIONS, DEFAULT_BINDINGS, actionFor, bind, copyBindings, hint, keyName, readBindings, refused } from '../src/client/input/bindings';
import { readSettings } from '../src/client/settings';

describe('key bindings', () => {
  it('give every action a key to begin with, and no key two jobs', () => {
    const all = ACTIONS.flatMap((a) => DEFAULT_BINDINGS[a]).filter(Boolean);
    expect(new Set(all).size).toBe(all.length);
    for (const a of ACTIONS) expect(DEFAULT_BINDINGS[a].some(Boolean), a).toBe(true);
    for (const code of all) expect(refused(code!), code!).toBe(false);
  });

  it('take a key from whatever had it', () => {
    const b = copyBindings(DEFAULT_BINDINGS);
    expect(bind(b, 'dodge', 0, 'KeyH')).toBeNull();
    expect([actionFor(b, 'KeyH'), actionFor(b, 'Space')]).toEqual(['dodge', null]);
    expect(bind(b, 'attack', 1, 'KeyQ')).toBe('drink');
    expect(b.drink).toEqual([null, null]);
    expect(hint(b, 'drink')).toBe('no key');
    expect(bind(b, 'attack', 0, 'KeyQ'), 'moving a key within one action is nobody\'s loss').toBeNull();
    expect(b.attack).toEqual(['KeyQ', null]);
    expect(DEFAULT_BINDINGS.drink[0], 'the defaults are never touched').toBe('KeyQ');
  });

  it('refuse keys the browser needs', () => {
    for (const code of ['Escape', 'F5', 'F12', 'ControlLeft', 'MetaRight', 'AltLeft', 'Tab', '']) expect(refused(code), code).toBe(true);
    for (const code of ['KeyF', 'ShiftRight', 'Mouse3', 'Numpad4', 'Enter', 'CapsLock']) expect(refused(code), code).toBe(false);
  });

  it('have readable names, using the letters on your own keyboard when known', () => {
    expect(['KeyW', 'Digit3', 'Numpad7', 'Mouse2', 'PageUp', 'ArrowLeft'].map((c) => keyName(c))).toEqual(['W', '3', 'Num 7', 'Right click', 'Page Up', '←']);
    expect(keyName('KeyW', new Map([['KeyW', 'z']]))).toBe('Z');
  });

  it('give an action that is new since the last save its usual keys, unless they are taken', () => {
    const { use: _, ...old } = copyBindings(DEFAULT_BINDINGS);
    expect(readBindings(old).use).toEqual(['KeyE', 'KeyF']);
    old.drink = ['KeyE', null];
    const upgraded = readBindings(old);
    expect([upgraded.drink, upgraded.use]).toEqual([['KeyE', null], ['KeyF', null]]);
  });

  it('leave M to whoever saved it for the sound before there was a map', () => {
    const { map: _, ...old } = copyBindings(DEFAULT_BINDINGS);
    old.mute = ['KeyM', null];
    const upgraded = readBindings(old);
    expect([upgraded.mute, upgraded.map]).toEqual([['KeyM', null], ['KeyG', null]]);
  });

  it('survive saving, and shrug off nonsense', () => {
    const b = copyBindings(DEFAULT_BINDINGS);
    bind(b, 'up', 0, 'KeyZ');
    expect(readBindings(JSON.parse(JSON.stringify(b)))).toEqual(b);
    for (const junk of [null, 5, 'x', [], {}, { up: 'KeyW' }, { ...b, down: ['KeyS'] }]) expect(readBindings(junk)).toEqual(DEFAULT_BINDINGS);
    expect(readBindings({ ...b, down: ['KeyZ', 'F5'] }).down, 'a double and a forbidden key').toEqual([null, null]);
  });
});

describe('settings', () => {
  it('fall back to something sensible', () => {
    const fresh = readSettings({});
    expect([fresh.volume, fresh.music, fresh.difficulty, fresh.classId]).toEqual([0.8, 0.7, 'squire', 'knight']);
    expect(readSettings({ difficulty: 'page' }).difficulty).toBe('page');
    // The camera starts further back than the test room did, and remembers where you put it.
    expect(fresh.fov).toBe(0.5);
    expect(readSettings({ fov: 1 })).toMatchObject({ fov: 1 });
    expect([fresh.mapSize, readSettings({ mapSize: 1 }).mapSize, readSettings({ mapSize: 9 }).mapSize]).toEqual([0.4, 1, 0.4]);
    expect(readSettings({ classId: 'mage' }).classId).toBe('mage');
    expect(readSettings({ music: 0 }).music).toBe(0);
    expect(readSettings({ volume: 0, difficulty: 'lord' })).toMatchObject({ volume: 0, difficulty: 'lord' });
    for (const bad of [{ volume: 9 }, { volume: 'loud' }, { music: -1 }, { fov: 2 }, { fov: -0.1 }, { fov: 'far' }, { difficulty: 'constructor' }, { difficulty: 3 }, { classId: 'toString' }, { classId: 7 }]) expect(readSettings(bad)).toEqual(fresh);
  });
});
