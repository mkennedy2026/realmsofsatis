/**
 * What a hero sets out in, chosen in the camp and kept until the run ends: a suit, what is in each hand and, for a
 * warlock, what answers when they raise the dead. Whatever is worn earns a rank or two with use, and each rank is a
 * choice between two small things. Nothing here is found, dropped or changed in a run.
 */
import type { ClassId } from '../types';
import type { BaseId, StatId } from './arms';
import type { SmallId } from './skills';

export type SuitId =
  | 'scoutmail' | 'swornplate' | 'bastionplate'
  | 'pilgrimmail' | 'templeplate' | 'reliquaryplate'
  | 'wayfarer' | 'emberrobe' | 'wardedrobe'
  | 'stalker' | 'ranger' | 'warden'
  | 'graveshroud' | 'bonevestment' | 'ironcowl';
export type RaiseId = 'skeletons' | 'brute' | 'wraiths';
/** Everything that can be worn and can gain a rank. No id is in two of the lists. */
export type WornId = BaseId | SuitId | RaiseId;

/** `small` adds to the same sums that traits and skills do (percent, or plain points for vigour and wind). `stats` multiplies, like a make's own. */
export interface Effect {
  small?: Partial<Record<SmallId, number>>;
  stats?: Partial<Record<StatId, number>>;
  /** Multiplier on how far a mage's step or anyone's roll carries. */
  step?: number;
}
export interface SuitDef extends Effect {
  id: SuitId;
  name: string;
  for: ClassId;
  note: string;
}
const suit = (id: SuitId, name: string, user: ClassId, note: string, effect: Effect = {}): SuitDef => ({ id, name, for: user, note, ...effect });

const LIGHT: Effect = { small: { vigour: -15, swift: 8, nimble: 10 } };
const HEAVY: Effect = { small: { vigour: 25, stout: 6, swift: -8, nimble: -12 } };
/** Three to a class, lightest first. The middle one is what everyone begins with. */
export const SUITS: Record<SuitId, SuitDef> = {
  scoutmail: suit('scoutmail', 'Scout Mail', 'knight', 'Faster on your feet, and easier to hurt.', LIGHT),
  swornplate: suit('swornplate', 'Sworn Plate', 'knight', 'The plate a knight is given.'),
  bastionplate: suit('bastionplate', 'Bastion Plate', 'knight', 'Slow to move and hard to bring down.', HEAVY),
  pilgrimmail: suit('pilgrimmail', 'Pilgrim Mail', 'paladin', 'Faster on your feet, and easier to hurt.', LIGHT),
  templeplate: suit('templeplate', 'Temple Plate', 'paladin', 'The plate a paladin is given.'),
  reliquaryplate: suit('reliquaryplate', 'Reliquary Plate', 'paladin', 'Slow to move and hard to bring down.', HEAVY),
  wayfarer: suit('wayfarer', 'Wayfarer Robes', 'mage', 'Your step carries you further.', { step: 1.2 }),
  emberrobe: suit('emberrobe', 'Ember Robes', 'mage', 'Your spells burn a little hotter.', { stats: { might: 1.05 } }),
  wardedrobe: suit('wardedrobe', 'Warded Robes', 'mage', 'More health.', { small: { vigour: 22 } }),
  stalker: suit('stalker', 'Stalker Leathers', 'archer', 'Faster on your feet, and easier to hurt.', LIGHT),
  ranger: suit('ranger', 'Ranger Leathers', 'archer', 'The leathers an archer is given.'),
  warden: suit('warden', 'Warden Leathers', 'archer', 'More health.', { small: { vigour: 22 } }),
  graveshroud: suit('graveshroud', 'Grave Shroud', 'warlock', 'Faster on your feet, and easier to hurt.', LIGHT),
  bonevestment: suit('bonevestment', 'Bone Vestment', 'warlock', 'Your dead are a little stronger.', { small: { bond: 8 } }),
  ironcowl: suit('ironcowl', 'Iron Cowl', 'warlock', 'More health.', { small: { vigour: 22 } }),
};
export const SUIT_IDS = Object.keys(SUITS) as SuitId[];
export const suitsFor = (classId: ClassId): SuitId[] => SUIT_IDS.filter((id) => SUITS[id].for === classId);
export const USUAL_SUIT: Record<ClassId, SuitId> = { knight: 'swornplate', paladin: 'templeplate', mage: 'emberrobe', archer: 'ranger', warlock: 'bonevestment' };

/** What a warlock raises. Skills that add a servant add one of these. */
export interface RaiseDef {
  id: RaiseId;
  name: string;
  note: string;
  /** How many may stand at once before skills and powers. */
  most: number;
  /** Against an ordinary skeleton. */
  health: number;
  damage: number;
  speed: number;
  size: number;
  /** Fires bolts from a distance and does not close in. */
  bolts?: boolean;
}
export const RAISES: Record<RaiseId, RaiseDef> = {
  skeletons: { id: 'skeletons', name: 'Skeletons', note: 'Two fighters.', most: 2, health: 1, damage: 1, speed: 1, size: 1 },
  brute: { id: 'brute', name: 'Grave Brute', note: 'One, big and slow. It hits hard and takes a beating.', most: 1, health: 2.4, damage: 2.1, speed: 0.72, size: 1.45 },
  wraiths: { id: 'wraiths', name: 'Wraiths', note: 'Two, frail, that fire bolts from a distance.', most: 2, health: 0.6, damage: 0.7, speed: 1, size: 1, bolts: true },
};
export const RAISE_IDS = Object.keys(RAISES) as RaiseId[];

/** One of the two things a rank offers. */
export interface MarkDef extends Effect {
  name: string;
  note: string;
}
export type Mark = 0 | 1;
/** Which kind of thing decides what its ranks offer. */
export type MarkKind = 'weapon' | 'shield' | 'focus' | 'quiver' | 'suit' | 'raise';
/** For rank II, then rank III. */
export const MARKS: Record<MarkKind, readonly [readonly [MarkDef, MarkDef], readonly [MarkDef, MarkDef]]> = {
  weapon: [
    [{ name: 'Honed', note: '6% more damage', stats: { might: 1.06 } }, { name: 'Balanced', note: '6% faster attacks', stats: { pace: 1.06 } }],
    [{ name: 'Weighted', note: 'Foes stagger 15% sooner', small: { heft: 15 } }, { name: 'Well worn', note: 'Striking costs 10% less stamina', small: { thrift: 10 } }],
  ],
  shield: [
    [{ name: 'Braced', note: 'Blocking costs 10% less stamina', small: { brace: 10 } }, { name: 'Trued', note: '8% longer to parry', stats: { timing: 1.08 } }],
    [{ name: 'Riveted', note: 'You take 4% less damage', small: { stout: 4 } }, { name: 'Answering', note: 'A parry gives back 4 health', small: { answer: 4 } }],
  ],
  focus: [
    [{ name: 'Wide', note: 'Your ward reaches 8% further', stats: { ward: 1.08 } }, { name: 'Ready', note: 'Your ward is ready 8% sooner', stats: { recall: 1.08 } }],
    [{ name: 'Bitter', note: 'Its cold lasts 15% longer', small: { lasting: 15 } }, { name: 'Calming', note: 'Stamina comes back 8% faster', small: { breath: 8 } }],
  ],
  quiver: [
    [{ name: 'Sharp', note: '4% more damage', stats: { might: 1.04 } }, { name: 'Light', note: '4% faster shots', stats: { pace: 1.04 } }],
    [{ name: 'Fletched', note: 'Arrows fly 10% further', small: { range: 10 } }, { name: 'Close at hand', note: 'Dodging costs 8% less stamina', small: { nimble: 8 } }],
  ],
  suit: [
    [{ name: 'Lined', note: '8 more health', small: { vigour: 8 } }, { name: 'Fitted', note: '3% faster on your feet', small: { swift: 3 } }],
    [{ name: 'Tempered', note: 'You take 4% less damage', small: { stout: 4 } }, { name: 'Easy', note: '10 more stamina', small: { wind: 10 } }],
  ],
  raise: [
    [{ name: 'Bound', note: 'Your dead are 8% stronger', small: { bond: 8 } }, { name: 'Restless', note: 'Raising is ready 8% sooner', small: { recall: 8 } }],
    [{ name: 'Deep grave', note: 'Your dead are 8% stronger', small: { bond: 8 } }, { name: 'Tithe', note: 'Every kill gives back 2 health', small: { leech: 2 } }],
  ],
};
/** Experience earned in it before rank II, and before rank III. */
export const RANK_AT: readonly [number, number] = [250, 900];
/** 1, 2 or 3. */
export const rankAt = (use: number): 1 | 2 | 3 => (use >= RANK_AT[1] ? 3 : use >= RANK_AT[0] ? 2 : 1);

/** What a hero has done with one thing: how much was learned in it, and what was chosen at each rank reached, in order. */
export interface Mastery {
  use: number;
  marks: Mark[];
}
/** On a player for the length of a run. `marks` are only those that count for what is worn. Never changed once made. */
export interface Worn {
  suit: SuitId;
  /** Warlocks only. */
  raise?: RaiseId;
  marks: { weapon?: readonly Mark[]; offhand?: readonly Mark[]; suit?: readonly Mark[]; raise?: readonly Mark[] };
}
export const usualWorn = (classId: ClassId): Worn => ({ suit: USUAL_SUIT[classId], ...(classId === 'warlock' ? { raise: 'skeletons' as const } : {}), marks: {} });
