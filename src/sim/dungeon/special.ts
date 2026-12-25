/** The rooms that are not simply a fight (the puzzle rooms are in puzzles.ts): a merchant, two vaults of which you may have one, an altar, a spring, a thief, and the dens of the lesser bosses. */
import type { Dice } from '../dice';
import type { EnemyTypeId } from '../types';
import type { DungeonBuilder } from './builder';
import type { RoomKind } from './kinds';
import type { Plan } from './layout';
import type { Side } from './shapes';
import type { Site } from './site';
import { Tile, type ChestSpot, type RoomRole } from './types';

export interface SpecialKind extends Plan {
  name: string;
  role: RoomRole;
  floor: Tile;
  hanging: 'chains' | 'banner' | null;
  /** Which sides of the room it is reached from it may lie on. */
  sides?: Side[];
  /** False if it could not be fitted in this time. */
  set: (s: Site, b: DungeonBuilder, dice: Dice, use: ChestSpot['use']) => boolean;
}

interface Spot {
  x: number;
  y: number;
}

function chest(s: Site, b: DungeonBuilder, use: ChestSpot['use']): Spot | null {
  const at = s.chest();
  if (at) b.chest(at.x, at.y, s.id, use);
  return at;
}

export const MERCHANT: SpecialKind = {
  name: "The Trader's Den", role: 'merchant', w: [13, 14], h: [9, 10], shapes: ['plain'], floor: Tile.Planks, hanging: 'banner', sides: ['n', 'e', 'w'],
  set: (s, b) => {
    const { x0, y0, x1 } = s.room;
    const mid = (x0 + x1 + 1) / 2;
    s.reserve(x0 + 2, y0, x1 - 2, y0 + 5);
    s.put('trader', mid, y0 + 1.3);
    for (const i of [0, 1, 2, 3]) {
      const x = mid + (i - 1.5) * 2.1;
      b.thing('ware', x, y0 + 3.2, s.id, i);
      s.claim(x, y0 + 3.2, 0.34);
    }
    s.stack('barrel', 1);
    s.stack('crate', 2);
    s.litter('ropecoil');
    return true;
  },
};

/** The first holds a power, the second arms. */
export const VAULTS: SpecialKind[] = [
  {
    name: 'The Relic Vault', role: 'vault', w: [9, 10], h: [8, 9], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'banner',
    set: (s, b) => {
      s.litter('bones', 1, 2);
      return chest(s, b, 'power') !== null;
    },
  },
  {
    name: 'The Arms Vault', role: 'vault', w: [9, 10], h: [8, 9], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'chains',
    set: (s, b) => {
      const at = chest(s, b, 'arms');
      s.back('weaponrack', 2);
      return at !== null;
    },
  },
];

function centre(s: Site): Spot {
  return { x: (s.room.x0 + s.room.x1 + 1) / 2, y: (s.room.y0 + s.room.y1 + 1) / 2 };
}

/** One of these is in each dungeon. */
export const SHRINES: SpecialKind[] = [
  {
    name: 'The Blood Altar', role: 'shrine', w: [11, 13], h: [10, 11], shapes: ['round', 'cut'], floor: Tile.Flagstone, hanging: 'chains',
    set: (s, b) => {
      const { x, y } = centre(s);
      b.thing('altar', x, y, s.id);
      s.claim(x, y, 0.55);
      s.litter('bones', 4, 2);
      return true;
    },
  },
  {
    name: 'The Spring', role: 'shrine', w: [11, 13], h: [10, 11], shapes: ['round', 'cut'], floor: Tile.Flagstone, hanging: null,
    set: (s, b) => {
      const { x, y } = centre(s);
      b.thing('fountain', x, y, s.id);
      s.claim(x, y, 0.7);
      s.litter('rubble', 2, 2);
      return true;
    },
  },
  {
    name: 'The Counting Room', role: 'shrine', w: [14, 16], h: [11, 13], shapes: ['plain', 'cut'], floor: Tile.Planks, hanging: 'banner',
    set: (s) => {
      s.table(2);
      s.stack('crate', 2);
      s.stack('barrel', 1);
      s.columns('mast', 7);
      s.foe('thief');
      return true;
    },
  },
];

const den = (name: string, master: EnemyTypeId[], floor: Tile, hanging: RoomKind['hanging'], dress: RoomKind['dress']): RoomKind => ({
  name, role: 'lair', w: [18, 21], h: [14, 16], shapes: ['cut', 'plain'], floor, hanging, lamp: 'brazier', dress, foes: [master], more: [],
});

/** One of the lesser bosses keeps a den in each dungeon. */
export const LAIRS: RoomKind[] = [
  den("The Warlord's Hold", ['warlord'], Tile.Flagstone, 'banner', (s) => {
    s.back('weaponrack', 2);
    s.columns('pillar', 8);
    s.litter('bones', 2, 2);
  }),
  den("The Bonecaller's Pit", ['bonecaller'], Tile.Earth, 'chains', (s) => {
    s.back('sarcophagus', 1);
    s.columns('pillar', 8);
    s.litter('bones', 7, 2);
  }),
  den('The Iron Court', ['twin', 'twin'], Tile.Flagstone, 'banner', (s) => {
    s.columns('pillar', 7);
    s.litter('rubble', 2, 2);
    s.litter('bones', 1, 2);
  }),
];
