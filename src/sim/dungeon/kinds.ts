/** The rooms Dutches Dungeon is made of: how large, what shape, how they are furnished and who is in them. */
import type { NoteId } from '../data/notes';
import type { EnemyTypeId } from '../types';
import type { Plan } from './layout';
import type { Site } from './site';
import { Tile, type RoomRole } from './types';

export interface RoomKind extends Plan {
  name: string;
  role?: RoomRole;
  floor: Tile;
  hanging: 'chains' | 'banner' | null;
  lamp?: 'lantern' | 'brazier';
  note?: NoteId;
  dress: (s: Site) => void;
  /** Who may be here. One of these, and then, the further in it lies, more from the list after it. */
  foes: EnemyTypeId[][];
  more: EnemyTypeId[];
}

/** In every dungeon. The gatehouse is always the first room after the road. */
export const GATEHOUSE: RoomKind = {
  name: 'The Flooded Gatehouse', w: [18, 21], h: [12, 14], shapes: ['cut', 'cross', 'plain'], floor: Tile.Flagstone, hanging: 'chains', note: 'gatekeeper',
  dress: (s) => {
    s.pool(6, 1);
    s.columns('pillar', 7);
    s.stack('barrel', 2);
    s.litter('ropecoil');
    s.litter('rubble', 2, 2);
    s.litter('bones', 1, 2);
  },
  foes: [['skeleton', 'skeleton', 'skeleton']],
  more: ['skeleton'],
};

/** In every dungeon, somewhere. */
export const ALWAYS: RoomKind[] = [
  {
    name: "The Crew's Quarters", w: [17, 21], h: [12, 15], shapes: ['ell', 'plain', 'tee'], floor: Tile.Planks, hanging: null, note: 'cook',
    dress: (s) => {
      s.back('weaponrack', 1);
      s.table(2);
      s.stack('barrel', 1);
      s.stack('crate', 1);
      s.litter('bedroll', 5, 2);
      s.litter('ropecoil');
    },
    foes: [['bandit', 'bandit', 'crossbow', 'bandit'], ['bandit', 'crossbow', 'crossbow', 'bandit']],
    more: ['bandit', 'crossbow'],
  },
  {
    name: 'The Bone Locker', w: [16, 20], h: [13, 16], shapes: ['cut', 'round', 'cross'], floor: Tile.Flagstone, hanging: 'chains', note: 'priest',
    dress: (s) => {
      s.pool(7, 1);
      s.stand('sarcophagus', 4, 2);
      s.litter('bones', 4, 2);
      s.litter('rubble', 2, 2);
    },
    foes: [['skeleton', 'skeleton', 'skeleton', 'sailor'], ['skeleton', 'skeleton', 'sailor', 'sailor']],
    more: ['skeleton', 'sailor'],
  },
  {
    name: 'The Bilge', w: [17, 21], h: [13, 16], shapes: ['round', 'cave', 'cut'], floor: Tile.Flagstone, hanging: null, note: 'armourer',
    dress: (s) => {
      s.pool(8, 2);
      s.columns('mast', 7);
      s.stand('ribs', 2);
      s.stack('crate', 1);
      s.litter('wreckage', 2);
      s.litter('rubble', 1, 2);
    },
    foes: [['armored', 'sailor', 'sailor', 'sailor'], ['armored', 'sailor', 'sailor', 'skeleton']],
    more: ['sailor', 'skeleton'],
  },
  {
    name: "The Wreckers' Camp", w: [18, 22], h: [14, 17], shapes: ['cave', 'ell'], floor: Tile.Earth, hanging: null, note: 'wrecker',
    dress: (s) => {
      s.camp();
      s.stack('crate', 2);
      s.stack('barrel', 1);
      s.back('weaponrack', 1);
      s.stand('table', 1);
      s.stand('anchor', 1);
      s.litter('wreckage', 2);
    },
    foes: [['bandit', 'bandit', 'bandit', 'crossbow'], ['bandit', 'bandit', 'crossbow', 'crossbow']],
    more: ['bandit', 'crossbow'],
  },
  {
    name: 'The Drowned Chapel', w: [17, 20], h: [14, 17], shapes: ['cross', 'tee', 'plain'], floor: Tile.Flagstone, hanging: 'banner', note: 'chaplain',
    dress: (s) => {
      s.pool(7, 1);
      s.columns('pillar', 6);
      s.back('sarcophagus', 1);
      s.stand('bench', 5);
      s.litter('bones', 1, 2);
      s.litter('rubble', 2, 2);
    },
    foes: [['armored', 'skeleton', 'sailor', 'skeleton'], ['armored', 'skeleton', 'skeleton', 'crossbow']],
    more: ['skeleton', 'sailor'],
  },
];

/** Some of these are in each dungeon, and some are not. */
export const SOMETIMES: RoomKind[] = [
  {
    name: 'The Powder Store', w: [16, 20], h: [12, 15], shapes: ['plain', 'cut', 'ell'], floor: Tile.Flagstone, hanging: null,
    dress: (s) => {
      s.stack('barrel', 4);
      s.stand('cannon', 3);
      s.stack('crate', 1);
      s.litter('ropecoil', 2);
      s.litter('rubble', 1, 2);
    },
    foes: [['bandit', 'bandit', 'crossbow', 'armored']],
    more: ['bandit', 'crossbow'],
  },
  {
    name: 'The Long Gallery', w: [26, 31], h: [10, 12], shapes: ['bays', 'plain'], floor: Tile.Flagstone, hanging: 'banner', lamp: 'brazier',
    dress: (s) => {
      s.columns('pillar', 5);
      s.back('weaponrack', 1);
      s.litter('rubble', 3, 2);
      s.litter('bones', 2, 2);
    },
    foes: [['armored', 'armored', 'crossbow', 'skeleton'], ['armored', 'crossbow', 'crossbow', 'skeleton', 'skeleton']],
    more: ['skeleton', 'crossbow'],
  },
  {
    name: 'The Cistern', w: [18, 21], h: [16, 18], shapes: ['round'], floor: Tile.Flagstone, hanging: 'chains',
    dress: (s) => {
      s.pool(11, 1, s.hub);
      s.columns('pillar', 6);
      s.litter('ropecoil', 2);
      s.litter('rubble', 2, 2);
    },
    foes: [['sailor', 'sailor', 'sailor', 'sailor', 'crossbow']],
    more: ['sailor'],
  },
  {
    name: 'The Armoury', w: [17, 20], h: [13, 15], shapes: ['plain', 'bays', 'cross'], floor: Tile.Flagstone, hanging: 'banner', lamp: 'brazier',
    dress: (s) => {
      s.back('weaponrack', 3);
      s.table(1);
      s.stack('crate', 2);
      s.columns('pillar', 7);
    },
    foes: [['armored', 'skeleton', 'skeleton', 'skeleton'], ['armored', 'armored', 'skeleton']],
    more: ['skeleton'],
  },
  {
    name: 'The Cellars', w: [18, 22], h: [15, 18], shapes: ['ring'], floor: Tile.Flagstone, hanging: null,
    dress: (s) => {
      s.stack('barrel', 4);
      s.stack('crate', 2);
      s.stand('barrel', 3, 2);
      s.litter('rubble', 2, 2);
    },
    foes: [['bandit', 'bandit', 'skeleton', 'skeleton'], ['bandit', 'crossbow', 'skeleton', 'skeleton']],
    more: ['bandit', 'skeleton'],
  },
  {
    name: 'The Great Mess', w: [20, 25], h: [13, 16], shapes: ['plain', 'cut', 'tee'], floor: Tile.Planks, hanging: 'banner',
    dress: (s) => {
      s.table(4);
      s.stack('barrel', 2);
      s.columns('mast', 8);
      s.litter('bones', 2, 2);
    },
    foes: [['bandit', 'bandit', 'bandit', 'bandit', 'crossbow']],
    more: ['bandit', 'crossbow'],
  },
  {
    name: 'The Rope Walk', w: [11, 12], h: [22, 26], shapes: ['plain', 'cut', 'bays'], floor: Tile.Planks, hanging: null,
    dress: (s) => {
      s.columns('mast', 6);
      s.litter('ropecoil', 7);
      s.stack('crate', 2);
      s.stand('anchor', 1);
    },
    foes: [['crossbow', 'crossbow', 'bandit', 'bandit'], ['crossbow', 'bandit', 'sailor', 'bandit']],
    more: ['bandit', 'crossbow'],
  },
  {
    name: 'The Sunken Landing', w: [19, 23], h: [14, 17], shapes: ['cave', 'ell'], floor: Tile.Planks, hanging: 'chains',
    dress: (s) => {
      s.pool(9, 2);
      s.stand('anchor', 1);
      s.stand('ribs', 1);
      s.stack('crate', 2);
      s.litter('wreckage', 4);
      s.litter('ropecoil', 2);
    },
    foes: [['sailor', 'sailor', 'sailor', 'bandit', 'crossbow']],
    more: ['sailor', 'bandit'],
  },
  {
    name: 'The Ossuary', w: [16, 19], h: [15, 18], shapes: ['round', 'cross', 'cut'], floor: Tile.Flagstone, hanging: 'chains', lamp: 'brazier',
    dress: (s) => {
      s.stand('sarcophagus', 5, 2);
      s.litter('bones', 8, 2);
      s.litter('rubble', 2, 2);
    },
    foes: [['skeleton', 'skeleton', 'skeleton', 'skeleton', 'skeleton']],
    more: ['skeleton', 'armored'],
  },
  {
    name: 'The Guardroom', w: [16, 19], h: [12, 15], shapes: ['plain', 'ell', 'tee'], floor: Tile.Flagstone, hanging: 'banner', lamp: 'brazier',
    dress: (s) => {
      s.back('weaponrack', 2);
      s.table(1);
      s.stack('barrel', 1);
      s.litter('bedroll', 4, 2);
      s.columns('pillar', 7);
    },
    foes: [['armored', 'crossbow', 'crossbow', 'skeleton'], ['armored', 'armored', 'crossbow']],
    more: ['skeleton', 'crossbow'],
  },
  {
    name: 'The Sea Cave', w: [20, 25], h: [15, 19], shapes: ['cave'], floor: Tile.Earth, hanging: null,
    dress: (s) => {
      s.pool(8, 2);
      s.stand('rock', 4, 2);
      s.stand('ribs', 2);
      s.litter('wreckage', 3);
      s.litter('bones', 2, 2);
    },
    foes: [['sailor', 'sailor', 'skeleton', 'skeleton', 'skeleton'], ['sailor', 'sailor', 'bandit', 'bandit', 'crossbow']],
    more: ['sailor', 'skeleton'],
  },
];
