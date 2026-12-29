import { expect, it } from 'vitest';
import { LocalSession } from '../src/net/session';
import { LEVELS, playableRealm } from '../src/sim/dungeon/levels';

it('starts Dongs Depths from the live registry without replacing the keep', () => {
  expect(LEVELS[1].name).toBe('Dongs Depths');
  expect(new LocalSession(2).dungeon.realm).toBe('depths');
  expect(new LocalSession().dungeon.realm).not.toBe('depths');
}, 15000);

it('allows direct playtest selection only for built realms', () => {
  expect(playableRealm('2')).toBe(2);
  for (const raw of [undefined, null, '3', '0', '2oops']) expect(playableRealm(raw)).toBe(1);
});
