/** The rooms of Dongs Depths: three workings one below another, the Forgotten Shaft, and what lies off to the side. */
import type { EnemyTypeId } from '../types';
import type { RoomKind } from './kinds';
import type { Plan } from './layout';
import { PUZZLES } from './puzzles';
import { SHRINES, VAULTS, type SpecialKind } from './special';
import type { Site } from './site';
import { Tile, type PuzzleKind } from './types';

export const MINER: EnemyTypeId = 'deepminer';
export const HOUND: EnemyTypeId = 'magmahound';
export const CRAWLER: EnemyTypeId = 'crystalcrawler';
export const GUARD: EnemyTypeId = 'furnaceguard';
export const SENTINEL: EnemyTypeId = 'sentinelstone';
export const FORGOTTEN_MINER: EnemyTypeId = 'minerboss';
export const KING_DONG: EnemyTypeId = 'kingdong';

type Floor = RoomKind['floor'];
const room = (name: string, w: [number, number], h: [number, number], shapes: RoomKind['shapes'], floor: Floor, dress: (s: Site) => void, foes: EnemyTypeId[], more: EnemyTypeId[], hanging: RoomKind['hanging'] = null): RoomKind =>
  ({ name, w, h, shapes, floor, hanging, dress, foes: [foes], more });

export const ADIT = room('The Timbered Adit', [17, 19], [12, 13], ['cut', 'plain'], Tile.Earth, (s) => {
  s.columns('pillar', 7);
  s.stack('crate', 2);
  s.litter('rubble', 3, 2);
}, [MINER, MINER, MINER], [MINER], 'chains');

export interface Stage {
  /** How many of these each dungeon has. */
  take: number;
  rooms: RoomKind[];
}

/** Upper workings, the industrial works, and the crystal and fire below them. */
export const STAGES: Stage[] = [
  {
    take: 3,
    rooms: [
      room('The Ore Cart Yard', [21, 25], [13, 15], ['plain', 'cut'], Tile.Earth, (s) => {
        s.stack('crate', 3);
        s.stack('barrel', 1);
        s.stand('rock', 2, 2);
        s.litter('rubble', 4, 2);
      }, [MINER, MINER, MINER, HOUND], [MINER]),
      room('The Propwood Gallery', [24, 28], [11, 12], ['bays', 'plain'], Tile.Earth, (s) => {
        s.columns('pillar', 5);
        s.litter('rubble', 3, 2);
        s.litter('bones', 2, 2);
      }, [MINER, MINER, HOUND, HOUND], [HOUND]),
      room("The Miners' Bunkhouse", [17, 20], [13, 15], ['ell', 'tee', 'plain'], Tile.Planks, (s) => {
        s.table(2);
        s.stack('barrel', 2);
        s.litter('bedroll', 5, 2);
      }, [MINER, MINER, MINER, MINER], [MINER, HOUND]),
      room('The Hound Kennels', [18, 21], [14, 16], ['cave', 'cut'], Tile.Earth, (s) => {
        s.stand('rock', 3, 2);
        s.litter('bones', 6, 2);
        s.litter('chains', 2);
      }, [HOUND, HOUND, HOUND, MINER], [HOUND]),
    ],
  },
  {
    take: 4,
    rooms: [
      room('The Winch House', [18, 21], [13, 15], ['cross', 'plain', 'cut'], Tile.Planks, (s) => {
        s.columns('pillar', 6);
        s.stack('crate', 2);
        s.litter('chains', 5);
      }, [MINER, MINER, SENTINEL, GUARD], [MINER], 'chains'),
      room('The Smelting Floor', [20, 23], [14, 16], ['cut', 'tee'], Tile.Flagstone, (s) => {
        s.stand('brazier', 4);
        s.stack('barrel', 2);
        s.back('weaponrack', 2);
        s.litter('rubble', 2, 2);
      }, [GUARD, GUARD, HOUND, HOUND], [HOUND, GUARD], 'chains'),
      room('The Crusher Hall', [20, 24], [15, 17], ['plain', 'cut'], Tile.Flagstone, (s) => {
        s.columns('pillar', 6);
        s.stand('rock', 3, 2);
        s.litter('rubble', 5, 2);
      }, [GUARD, MINER, MINER, SENTINEL], [MINER, GUARD]),
      room('The Sentinel Works', [18, 21], [14, 16], ['cross', 'round'], Tile.Flagstone, (s) => {
        s.stand('sarcophagus', 3, 2);
        s.stand('table', 2);
        s.litter('rubble', 4, 2);
      }, [SENTINEL, SENTINEL, SENTINEL, MINER], [SENTINEL, GUARD], 'banner'),
      room('The Boiler Vaults', [19, 22], [15, 17], ['ring'], Tile.Flagstone, (s) => {
        s.stack('barrel', 5);
        s.stand('brazier', 2);
        s.litter('chains', 3);
      }, [GUARD, GUARD, MINER, HOUND], [HOUND], 'chains'),
    ],
  },
  {
    take: 3,
    rooms: [
      room('The Crystal Grotto', [20, 25], [15, 18], ['cave'], Tile.Earth, (s) => {
        s.stand('rock', 5, 2);
        s.litter('rubble', 4, 2);
      }, [CRAWLER, CRAWLER, CRAWLER, CRAWLER], [CRAWLER]),
      room('The Magma Shelf', [21, 24], [14, 16], ['cave', 'ell'], Tile.Flagstone, (s) => {
        s.stand('brazier', 3);
        s.stand('rock', 3, 2);
        s.litter('bones', 3, 2);
      }, [HOUND, HOUND, GUARD, CRAWLER], [HOUND, GUARD]),
      room('The Glittering Chasm', [19, 23], [15, 17], ['round', 'cross'], Tile.Earth, (s) => {
        s.columns('pillar', 7);
        s.stand('rock', 3, 2);
        s.litter('rubble', 3, 2);
      }, [CRAWLER, CRAWLER, SENTINEL, MINER], [CRAWLER, SENTINEL]),
      room("The King's Undercroft", [19, 22], [14, 16], ['cut', 'bays'], Tile.Flagstone, (s) => {
        s.columns('pillar', 6);
        s.back('weaponrack', 3);
        s.litter('chains', 3);
      }, [SENTINEL, SENTINEL, GUARD, GUARD], [SENTINEL, CRAWLER], 'banner'),
    ],
  },
];

export const SHAFT: RoomKind = {
  ...room('The Forgotten Shaft', [20, 22], [15, 16], ['cut', 'plain'], Tile.Earth, (s) => {
    s.columns('pillar', 8);
    s.stand('brazier', 2);
    s.litter('rubble', 5, 2);
    s.litter('bones', 4, 2);
    s.litter('chains', 3);
  }, [FORGOTTEN_MINER], [], 'chains'),
  role: 'lair',
  lamp: 'brazier',
};

export const HALL: Plan = { w: [26, 28], h: [18, 19], shapes: ['cut'] };
export const HOARD: Plan = { w: [9, 11], h: [6, 7], shapes: ['plain'] };

const trader = (name: string): SpecialKind => ({
  name, role: 'merchant', w: [13, 14], h: [9, 10], shapes: ['plain'], floor: Tile.Planks, hanging: 'banner', sides: ['n', 'e', 'w'],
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
    return true;
  },
});

/** One near the top and one far down. */
export const TRADERS = [trader("The Tallyman's Stall"), trader("The Deep Peddler's Niche")] as const;

export const DEPTHS_VAULTS: SpecialKind[] = [
  { ...VAULTS[0], name: "The Assayer's Vault" },
  { ...VAULTS[1], name: "The Foreman's Lockup" },
];

export const DEPTHS_SHRINES: SpecialKind[] = [
  { ...SHRINES[1], name: 'The Cold Seep' },
  { ...SHRINES[0], name: "The Delvers' Altar" },
];

const themed = (kind: PuzzleKind, name: string): SpecialKind => ({ ...PUZZLES[kind], name });

/** Two of these in every dungeon. */
export const MACHINE_PUZZLES: SpecialKind[] = [themed('plates', 'The Ore Scales'), themed('beam', 'The Lens Gallery'), themed('waves', 'The Piston Run')];

/** And three of these. */
export const MINE_PUZZLES: SpecialKind[] = [
  themed('lamps', 'The Pit Lamps'),
  themed('crossed', 'The Chain-Linked Lamps'),
  themed('ember', 'The Dead Forge'),
  themed('signs', 'The Stamped Ingots'),
  themed('echo', 'The Signal Gongs'),
  themed('count', 'The Shift Tally'),
  themed('floor', 'The Rotten Decking'),
  themed('steps', "The Surveyor's Round"),
  themed('wisp', 'The Firedamp Light'),
  themed('impostor', 'The Hall of Stone Watchers'),
  themed('pairs', 'The Paired Seals'),
];
