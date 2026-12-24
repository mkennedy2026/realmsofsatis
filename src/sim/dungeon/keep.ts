/**
 * The first map: a ruined keep in a black pine wood.
 *
 * Coordinates are tiles (1 m). North is up (smaller y). Leave at least three rows
 * of rock between rooms that sit above one another, so that the tall north walls
 * have somewhere to stand.
 *
 *                      [ Great Hall ]
 *                            |
 *   [ Outlaws' Camp ] -- [ Undercroft ] -- [ Chapel ]
 *          |                 |                |
 *   [ Guard Barracks ] - [ Entry Hall ] -- [ Crypt ]
 *                            |
 *                      [ The Pine Road ]
 */
import { DungeonBuilder } from './builder';
import { Tile, type Dungeon } from './types';

const NORTH = -Math.PI / 2;
const EAST = 0;
const SOUTH = Math.PI / 2;
const WEST = Math.PI;

export function buildKeep(): Dungeon {
  const b = new DungeonBuilder(62, 68);

  // ------------------------------------------------------------------ outside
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
  b.prop('crate', 24.2, 51.0);
  b.prop('deadtree', 36.8, 55.6);
  b.prop('rock', 23.6, 56.6);
  b.prop('rock', 37.6, 50.8, 1);
  b.prop('bones', 34.6, 51.2);
  b.prop('rubble', 28.6, 49.8);

  // --------------------------------------------------------------- entry hall
  const entry = b.room('The Entry Hall', 23, 35, 38, 45);
  for (const tx of [25, 28, 33, 36]) b.torch(tx, 34);
  b.hang('banner', 26, 34);
  b.hang('banner', 35, 34);
  for (const [px, py] of [
    [26.5, 38.5],
    [35.5, 38.5],
    [26.5, 42.5],
    [35.5, 42.5],
  ]) {
    b.prop('pillar', px, py);
  }
  b.prop('rubble', 23.8, 44.6);
  b.prop('barrel', 37.5, 44.4);
  b.prop('barrel', 36.8, 45.2, 1);
  b.prop('bones', 24.8, 36.4, 1);
  b.enemy('skeleton', 28.5, 38.0, entry);
  b.enemy('skeleton', 33.5, 37.6, entry);
  b.enemy('skeleton', 31.0, 36.2, entry);

  // ----------------------------------------------------------------- barracks
  const barracks = b.room('Guard Barracks', 5, 35, 18, 45, Tile.Planks);
  b.carve(19, 39, 22, 41);
  for (const tx of [7, 10, 16]) b.torch(tx, 34);
  b.hang('banner', 14, 34);
  b.prop('table', 9.5, 39.4);
  b.prop('bench', 9.5, 38.74);
  b.prop('bench', 9.5, 40.06);
  b.prop('table', 14.4, 42.6, 1);
  b.prop('weaponrack', 16.6, 35.6);
  b.prop('bedroll', 6.2, 43.4);
  b.prop('bedroll', 8.2, 43.6, 1);
  b.prop('bedroll', 10.2, 43.4);
  b.prop('barrel', 5.6, 35.6);
  b.prop('barrel', 6.4, 35.5, 1);
  b.prop('crate', 17.6, 44.5);
  b.enemy('bandit', 8.0, 37.6, barracks, EAST);
  b.enemy('bandit', 11.8, 40.2, barracks, EAST);
  b.enemy('bandit', 8.6, 41.8, barracks, NORTH);

  // -------------------------------------------------------------------- crypt
  const crypt = b.room('The Crypt', 43, 34, 56, 45);
  b.carve(39, 39, 42, 41);
  for (const tx of [45, 54]) b.torch(tx, 33);
  b.hang('chains', 47, 33);
  b.hang('chains', 52, 33);
  b.prop('sarcophagus', 46.2, 37.4);
  b.prop('sarcophagus', 52.8, 37.4, 1);
  b.prop('sarcophagus', 46.2, 42.2, 1);
  b.prop('sarcophagus', 52.8, 42.2);
  b.prop('brazier', 49.5, 39.8);
  b.prop('bones', 44.0, 44.4);
  b.prop('bones', 55.2, 35.2, 1);
  b.prop('bones', 55.0, 44.6);
  b.prop('rubble', 43.8, 34.8);
  b.enemy('skeleton', 48.0, 36.0, crypt, WEST);
  b.enemy('skeleton', 51.0, 40.0, crypt, WEST);
  b.enemy('skeleton', 54.8, 39.6, crypt, WEST);
  b.enemy('skeleton', 49.6, 43.8, crypt, NORTH);

  // --------------------------------------------------------------- undercroft
  const under = b.room('The Undercroft', 24, 21, 37, 30);
  b.carve(29, 31, 32, 34);
  for (const tx of [26, 35]) b.torch(tx, 20);
  b.hang('chains', 25, 20);
  b.prop('pillar', 27.5, 25.5);
  b.prop('pillar', 34.5, 25.5);
  b.prop('barrel', 24.6, 29.5);
  b.prop('barrel', 25.4, 29.7, 1);
  b.prop('barrel', 24.7, 28.6);
  b.prop('crate', 36.4, 29.5, 1);
  b.prop('crate', 36.6, 28.4);
  b.prop('rubble', 36.4, 21.8);
  b.enemy('armored', 31.0, 24.0, under);
  b.enemy('bandit', 26.0, 23.0, under);

  // ------------------------------------------------------------- outlaws' camp
  const camp = b.room("The Outlaws' Camp", 6, 19, 19, 29, Tile.Earth);
  b.carve(20, 24, 23, 26);
  b.carve(10, 30, 12, 34);
  for (const tx of [8, 17]) b.torch(tx, 18);
  b.prop('campfire', 12.5, 24.2);
  b.prop('bedroll', 10.4, 23.4, 1);
  b.prop('bedroll', 14.8, 24.8);
  b.prop('crate', 6.7, 19.7);
  b.prop('crate', 7.7, 19.6, 1);
  b.prop('crate', 6.7, 20.7, 1);
  b.prop('barrel', 18.4, 19.7);
  b.prop('barrel', 18.5, 20.6, 1);
  b.prop('weaponrack', 14.0, 19.6);
  b.prop('table', 16.4, 27.8);
  b.prop('rubble', 6.8, 28.6, 1);
  b.enemy('bandit', 11.0, 22.4, camp, EAST);
  b.enemy('bandit', 14.6, 23.0, camp, SOUTH);
  b.enemy('bandit', 12.4, 26.6, camp, EAST);

  // ------------------------------------------------------------------- chapel
  const chapel = b.room('The Broken Chapel', 42, 19, 55, 29);
  b.carve(38, 24, 41, 26);
  b.carve(48, 30, 50, 33);
  for (const tx of [44, 53]) b.torch(tx, 18);
  b.hang('banner', 48, 18);
  b.prop('sarcophagus', 48.5, 21.0);
  b.prop('brazier', 45.8, 21.2);
  b.prop('brazier', 51.2, 21.2);
  for (const py of [23.8, 26.4]) {
    b.prop('bench', 45.4, py);
    b.prop('bench', 51.6, py);
  }
  b.prop('rubble', 54.4, 28.6);
  b.prop('bones', 43.0, 28.4);
  b.prop('pillar', 43.5, 20.5);
  b.prop('pillar', 53.5, 20.5);
  b.enemy('skeleton', 48.5, 22.8, chapel);
  b.enemy('skeleton', 46.6, 25.0, chapel, WEST);
  b.enemy('skeleton', 50.6, 25.2, chapel, WEST);

  // --------------------------------------------------------------- great hall
  const hall = b.room('The Great Hall', 21, 4, 40, 16);
  b.carve(29, 17, 32, 20);
  for (const tx of [23, 27, 34, 38]) b.torch(tx, 3);
  b.hang('banner', 25, 3);
  b.hang('banner', 30, 3);
  b.hang('banner', 31, 3);
  b.hang('banner', 36, 3);
  b.prop('throne', 31.0, 5.2);
  b.prop('brazier', 28.4, 5.8);
  b.prop('brazier', 33.6, 5.8);
  for (const py of [8.5, 12.5]) {
    b.prop('pillar', 25.5, py);
    b.prop('pillar', 36.5, py);
  }
  b.prop('table', 23.4, 14.6);
  b.prop('table', 38.4, 14.6, 1);
  b.prop('bones', 22.0, 5.4);
  b.prop('rubble', 39.4, 5.0);
  b.enemy('armored', 29.0, 7.6, hall);
  b.enemy('armored', 33.0, 7.6, hall);
  b.enemy('skeleton', 23.0, 10.0, hall, EAST);
  b.enemy('skeleton', 39.0, 10.0, hall, WEST);

  return b.build();
}
