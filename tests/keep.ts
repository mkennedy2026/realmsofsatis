/**
 * A map that never changes, for testing the rules on. It was level 1 until 1.5.0, when
 * that began to be put together anew for each run.
 *
 * Coordinates are tiles (1 m). North is up (smaller y). Leave at least three rows
 * of rock between rooms that sit above one another, so that the tall north walls
 * have somewhere to stand.
 *
 *                        [ Captain's Hall ]   [ Smugglers' Hoard ]
 *                                |  gate              |  cracked wall
 *   [ Wreckers' Camp ] ---- [ The Bilge ] ---- [ Drowned Chapel ]
 *            |                   |                    |
 *   [ Crew's Quarters ] - [ Flooded Gatehouse ] - [ Bone Locker ]
 *                                |
 *                         [ The Pine Road ]
 */
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { Tile, type Dungeon } from '../src/sim/dungeon/types';

const NORTH = -Math.PI / 2;
const EAST = 0;
const SOUTH = Math.PI / 2;
const WEST = Math.PI;

export function buildKeep(): Dungeon {
  const b = new DungeonBuilder(62, 68);

  // ------------------------------------------------------------------- outside
  b.room('The Pine Road', 23, 50, 38, 57, Tile.Earth);
  b.carve(26, 58, 35, 58, Tile.Earth);
  b.carve(21, 52, 22, 55, Tile.Earth);
  b.carve(39, 51, 40, 54, Tile.Earth);
  b.carve(28, 49, 33, 49, Tile.Earth);
  b.carve(29, 46, 32, 48, Tile.Flagstone); // the gate passage
  for (let i = 0; i < 2; i++) b.playerSpawn(30.2 + i * 1.6, 56.4);
  for (let i = 0; i < 2; i++) b.playerSpawn(29.4 + i * 3.2, 57.4);
  b.forest(17, 49, 44, 67); // runs well south, for tall screens
  b.light({ x: 26, y: 54, h: 4.5, kind: 'moon' });
  b.light({ x: 35.5, y: 52, h: 4.5, kind: 'moon' });
  b.light({ x: 30, y: 58, h: 4.5, kind: 'moon' });
  b.torch(28, 48);
  b.torch(33, 48);
  b.prop('campfire', 25.6, 52.4);
  b.prop('bedroll', 24.3, 53.6);
  b.prop('crate', 24.2, 51);
  b.prop('deadtree', 36.8, 55.6);
  b.prop('rock', 23.6, 56.6);
  b.prop('rock', 37.6, 50.8, 1);
  b.prop('bones', 34.6, 51.2);
  b.prop('rubble', 28.6, 49.8);

  b.note('carter', 27.4, 53.2);

  // --------------------------------------------------------- flooded gatehouse
  const gatehouse = b.room('The Flooded Gatehouse', 23, 35, 38, 45);
  for (const tx of [25, 28, 33, 36]) b.torch(tx, 34);
  b.hang('chains', 26, 34);
  b.hang('chains', 35, 34);
  b.prop('pillar', 26.5, 38.5);
  b.prop('pillar', 35.5, 38.5);
  b.prop('mast', 26.5, 42.5);
  b.prop('pillar', 35.5, 42.5);
  b.water(23, 39, 27, 43);
  b.prop('rubble', 23.8, 44.6);
  b.prop('barrel', 37.5, 44.4);
  b.prop('barrel', 36.8, 45.2, 1);
  b.prop('ropecoil', 28.6, 44.4);
  b.prop('bones', 24.8, 36.4, 1);
  b.note('gatekeeper', 34.2, 44.6);
  b.chest(37.2, 36.2, gatehouse);
  b.enemy('skeleton', 28.5, 38, gatehouse);
  b.enemy('skeleton', 33.5, 37.6, gatehouse);
  b.enemy('skeleton', 31, 36.2, gatehouse);

  // ----------------------------------------------------------- crew's quarters
  const quarters = b.room("The Crew's Quarters", 5, 35, 18, 45, Tile.Planks);
  b.carve(19, 39, 22, 41);
  for (const tx of [7, 10, 16]) b.torch(tx, 34);
  b.prop('table', 9.5, 39.4);
  b.prop('bench', 9.5, 38.74);
  b.prop('bench', 9.5, 40.06);
  b.prop('table', 14.4, 42.6, 1);
  b.prop('weaponrack', 14.6, 35.6);
  b.prop('bedroll', 6.2, 43.4);
  b.prop('bedroll', 8.2, 43.6, 1);
  b.prop('bedroll', 10.2, 43.4);
  b.prop('barrel', 5.6, 35.6);
  b.prop('barrel', 6.4, 35.5, 1);
  b.prop('ropecoil', 17.4, 38.2);
  b.prop('crate', 17.6, 44.5);
  b.note('cook', 11.8, 38.2);
  b.chest(17.2, 36.2, quarters);
  b.enemy('bandit', 8, 37.6, quarters, EAST);
  b.enemy('bandit', 11.8, 40.2, quarters, EAST);
  b.enemy('crossbow', 7, 42, quarters, EAST);

  // --------------------------------------------------------------- bone locker
  const locker = b.room('The Bone Locker', 43, 34, 56, 45);
  b.carve(39, 39, 42, 41);
  b.spikes(40, 39, 41, 41, 0.4);
  for (const tx of [45, 54]) b.torch(tx, 33);
  b.hang('chains', 47, 33);
  b.hang('chains', 52, 33);
  b.prop('sarcophagus', 46.2, 37.4);
  b.prop('sarcophagus', 52.8, 37.4, 1);
  b.prop('sarcophagus', 46.2, 42.2, 1);
  b.water(50, 41, 56, 45);
  b.prop('lantern', 49, 39.8);
  b.prop('bones', 44, 44.4);
  b.prop('bones', 55.2, 35.2, 1);
  b.prop('rubble', 43.8, 34.8);
  b.note('priest', 44.2, 40.2);
  b.chest(49.4, 35.2, locker);
  b.enemy('skeleton', 48, 36.6, locker, WEST);
  b.enemy('skeleton', 51, 39.4, locker, WEST);
  b.enemy('skeleton', 46.4, 39.8, locker, WEST);
  b.enemy('sailor', 53.4, 43, locker, NORTH);

  // --------------------------------------------------------------------- bilge
  const bilge = b.room('The Bilge', 24, 21, 37, 30);
  b.carve(29, 31, 32, 34);
  b.spikes(29, 32, 30, 33, 0);
  b.spikes(31, 32, 32, 33, 1.6);
  for (const tx of [26, 35]) b.torch(tx, 20);
  b.water(24, 25, 29, 30);
  b.water(27, 24, 32, 28);
  b.prop('pillar', 27.5, 23);
  b.prop('mast', 34.5, 25.5);
  b.prop('ribs', 26.4, 29.3);
  b.prop('crate', 36.4, 29.5, 1);
  b.prop('crate', 36.6, 28.4);
  b.prop('wreckage', 33.4, 29.2);
  b.prop('rubble', 36.4, 21.8);
  b.note('armourer', 35.6, 23.6);
  b.chest(25, 22.2, bilge);
  b.enemy('armored', 33, 23, bilge);
  b.enemy('sailor', 26.4, 26.8, bilge, NORTH);
  b.enemy('sailor', 30.6, 26.4, bilge, SOUTH);

  // ------------------------------------------------------------ wreckers' camp
  const camp = b.room("The Wreckers' Camp", 6, 19, 19, 29, Tile.Earth);
  b.carve(20, 24, 23, 26);
  b.carve(10, 30, 12, 34);
  b.blade(10.1, 12.9, 32);
  for (const tx of [8, 17]) b.torch(tx, 18);
  b.prop('campfire', 12.5, 24.2);
  b.prop('bedroll', 10.4, 23.4, 1);
  b.prop('bedroll', 14.8, 24.8);
  b.prop('crate', 6.7, 19.7);
  b.prop('crate', 7.7, 19.6, 1);
  b.prop('crate', 6.7, 20.7, 1);
  b.prop('barrel', 18.4, 19.7);
  b.prop('barrel', 18.5, 20.6, 1);
  b.prop('weaponrack', 14, 19.6);
  b.prop('table', 16.4, 27.8);
  b.prop('anchor', 8.2, 27.2);
  b.prop('wreckage', 17.6, 23);
  b.note('wrecker', 14.8, 27.4);
  b.chest(11.4, 20, camp);
  b.enemy('bandit', 11, 22.4, camp, EAST);
  b.enemy('bandit', 14.6, 23, camp, SOUTH);
  b.enemy('bandit', 12.4, 26.6, camp, EAST);
  b.enemy('crossbow', 8.4, 22.4, camp, EAST);

  // ------------------------------------------------------------ drowned chapel
  const chapel = b.room('The Drowned Chapel', 42, 19, 55, 29);
  b.carve(38, 24, 41, 26);
  b.spikes(39, 24, 40, 26, 1.1);
  b.carve(48, 30, 50, 33);
  b.blade(48.1, 50.9, 31.8, 0.7);
  for (const tx of [44, 53]) b.torch(tx, 18);
  b.water(44, 23, 48, 28);
  b.prop('sarcophagus', 47.6, 21);
  b.prop('lantern', 45, 21.2);
  b.prop('bench', 51.6, 23.8);
  b.prop('bench', 51.6, 26.4);
  b.prop('bench', 44.6, 26);
  b.prop('rubble', 54.4, 28.6);
  b.prop('bones', 43, 28.4);
  b.prop('pillar', 43.5, 20.5);
  b.prop('pillar', 54.4, 20.5);
  b.note('chaplain', 50.4, 20.4);
  b.chest(54.2, 25.2, chapel);
  b.enemy('armored', 49.6, 24.4, chapel, SOUTH);
  b.enemy('skeleton', 50, 22.4, chapel, WEST);
  b.enemy('sailor', 46.4, 24.6, chapel, SOUTH);

  // ------------------------------------------------------------ captain's hall
  const hall = b.room("The Captain's Hall", 21, 4, 40, 16);
  b.carve(29, 17, 32, 20);
  b.barrier('gate', 29, 18, 32, 18);
  b.note('log', 32.3, 20.3);
  for (const tx of [23, 27, 34, 38]) b.torch(tx, 3);
  b.water(21, 11, 24, 15);
  b.water(37, 11, 40, 15);
  b.prop('helm', 31, 5);
  b.prop('lantern', 28, 5.4);
  b.prop('lantern', 33.4, 5.4);
  b.prop('lantern', 26.2, 16);
  b.prop('lantern', 35.4, 16);
  b.prop('mast', 25.5, 8.5);
  b.prop('mast', 36.5, 8.5);
  b.prop('cannon', 22.6, 6.6);
  b.prop('cannon', 38.8, 6.6);
  b.prop('ribs', 23.2, 16.2);
  b.prop('ribs', 38.4, 16.2);
  b.prop('wreckage', 39.2, 9.2);
  b.prop('ropecoil', 22.2, 9.4);
  b.exit(31, 8.6);
  b.enemy('dutchman', 31, 7, hall, SOUTH);
  b.enemy('sailor', 22.8, 13, hall, EAST);
  b.enemy('sailor', 39, 13, hall, WEST);

  // ----------------------------------- smugglers' hoard, behind a cracked wall
  b.barrier('cracked', 51, 18, 52, 18);
  b.secret(() => {
    const hoard = b.room("The Smugglers' Hoard", 46, 8, 53, 13, Tile.Planks);
    b.carve(51, 14, 52, 18, Tile.Planks);
    b.torch(48, 7);
    b.torch(52, 7);
    b.prop('barrel', 46.6, 8.7);
    b.prop('barrel', 47.4, 8.6, 1);
    b.prop('crate', 46.7, 9.7);
    b.prop('crate', 46.8, 12.4, 1);
    b.prop('ropecoil', 53.2, 12.6);
    b.prop('bones', 48.2, 12.4);
    b.note('smuggler', 52.4, 10.2);
    b.chest(49.6, 9.4, hoard, 'secret');
  });

  return b.build();
}
