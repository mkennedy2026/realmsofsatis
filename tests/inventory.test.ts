import { describe, expect, it } from 'vitest';
import { ACTIONS, DEFAULT_BINDINGS, actionFor } from '../src/client/input/bindings';
import { touchButtons } from '../src/client/input/controls';
import { MenuPad, padInUse } from '../src/client/input/menuPad';
import { readSettings } from '../src/client/settings';
import { USUAL } from '../src/sim/data/arms';

it('does not bind or show a bag on the touch pad', () => {
  expect(ACTIONS).not.toContain('bag');
  expect(actionFor(DEFAULT_BINDINGS, 'KeyI')).toBeNull();
  expect(actionFor(DEFAULT_BINDINGS, 'KeyB')).toBeNull();
  expect(Object.keys(touchButtons(412, 800, 1)).sort()).toEqual(['ability', 'attack', 'block', 'dodge', 'drink', 'use']);
});

it('keeps mouse look with an idle pad, but recognises deliberate controller input', () => {
  const pad = { axes: [0.03, -0.06, 0.12], buttons: [{ pressed: false }] };
  expect(padInUse(pad)).toBe(false);
  expect(padInUse({ ...pad, axes: [0, 0.8] })).toBe(true);
  expect(padInUse({ ...pad, buttons: [{ pressed: true }] })).toBe(true);
});

it('uses gamepad D-pad and confirm once per press, including a release in between', () => {
  const pad = new MenuPad();
  const frame = (...held: number[]) => pad.read({ axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.includes(i) })) });
  expect(frame(13)).toEqual(['next']);
  expect(frame(13)).toEqual([]);
  expect(frame(0)).toEqual(['accept']);
  expect(frame()).toEqual([]);
  expect(frame(0)).toEqual(['accept']);
  expect(frame(1)).toEqual(['back']);
});

describe('what each class starts with', () => {
  it('is the usual until something else is chosen', () => {
    expect(readSettings({}).loadouts).toEqual(USUAL);
    const { loadouts } = readSettings({ loadouts: { knight: { weapon: 'broadsword', offhand: 'tower' }, mage: { weapon: 'wand' } } });
    expect(loadouts).toEqual({ ...USUAL, knight: { weapon: 'broadsword', offhand: 'tower' }, mage: { weapon: 'wand', offhand: 'tome' } });
  });

  it('can only be something that class can hold in that hand', () => {
    for (const junk of [7, [], { knight: null }, { knight: { weapon: 'wand', offhand: 'armingsword' } }, { knight: { weapon: 'toString' } }, { knight: { weapon: 3 } }, { squire: {} }]) expect(readSettings({ loadouts: junk }).loadouts).toEqual(USUAL);
  });

});
