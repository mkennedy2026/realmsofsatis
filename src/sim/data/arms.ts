/** What can be held: the plain make of every weapon, shield, focus and quiver, and what can be special about one. */
import type { ClassId, EnemyTypeId, Rarity, Slot } from '../types';

export type BaseId =
  | 'shortsword' | 'armingsword' | 'broadsword'
  | 'cudgel' | 'mace' | 'maul'
  | 'wand' | 'staff' | 'stave'
  | 'shortbow' | 'longbow' | 'warbow'
  | 'buckler' | 'heater' | 'tower'
  | 'charm' | 'tome' | 'censer'
  | 'lightquiver' | 'quiver' | 'bodkins'
  | 'bonerod' | 'skullcrook' | 'reaper'
  | 'deathshead' | 'grimoire' | 'soullantern';

/**
 * Each is a multiplier on what the class does anyway, so 1 is ordinary and more is
 * always better. `bore` is the exception: the share of a foe's armour that is ignored.
 */
export type StatId = 'might' | 'pace' | 'stagger' | 'reach' | 'bore' | 'guard' | 'timing' | 'cover' | 'ward' | 'cold' | 'recall';

/** Decides which words its name is made of. */
export type Make = 'blade' | 'blunt' | 'staff' | 'bow' | 'shield' | 'focus' | 'quiver';

export interface BaseDef {
  id: BaseId;
  name: string;
  slot: Slot;
  /** Who can use it. */
  for: readonly ClassId[];
  make: Make;
  /** In pounds, more or less. */
  weight: number;
  stats: Partial<Record<StatId, number>>;
  /** One line for the menus. */
  note: string;
}

const base = (id: BaseId, name: string, slot: Slot, users: readonly ClassId[], make: Make, weight: number, stats: BaseDef['stats'], note: string): BaseDef => ({ id, name, slot, for: users, make, weight, stats, note });
const SHIELDED: readonly ClassId[] = ['knight', 'paladin'];

/** Add a weapon here and everything else follows: menus, drops, names. Its picture goes in tools/art/render_arms.py, in the same order. */
export const BASES: Record<BaseId, BaseDef> = {
  shortsword: base('shortsword', 'Shortsword', 'weapon', ['knight'], 'blade', 2, { might: 0.83, pace: 1.24, stagger: 0.8, reach: 0.92 }, 'Quick and light. Cuts twice where others cut once.'),
  armingsword: base('armingsword', 'Arming Sword', 'weapon', ['knight'], 'blade', 4, {}, 'The sword a knight is given.'),
  broadsword: base('broadsword', 'Broadsword', 'weapon', ['knight'], 'blade', 7, { might: 1.36, pace: 0.8, stagger: 1.5, reach: 1.12 }, 'Long, slow and heavy. Few stand up to a second blow.'),
  cudgel: base('cudgel', 'Cudgel', 'weapon', ['paladin'], 'blunt', 2.5, { might: 0.8, pace: 1.22, stagger: 0.8 }, 'Quick to swing and light to carry, but it hits softly.'),
  mace: base('mace', 'Flanged Mace', 'weapon', ['paladin'], 'blunt', 5, {}, 'The mace a paladin is given.'),
  maul: base('maul', 'War Maul', 'weapon', ['paladin'], 'blunt', 9, { might: 1.38, pace: 0.78, stagger: 1.45, reach: 1.1 }, 'Slow and very heavy. Whatever it lands on goes down.'),
  wand: base('wand', 'Ashwood Wand', 'weapon', ['mage'], 'staff', 0.8, { might: 0.82, pace: 1.28, stagger: 0.75 }, 'Small embers, and many of them.'),
  staff: base('staff', 'Coal Staff', 'weapon', ['mage'], 'staff', 3, {}, 'The staff a mage is given.'),
  stave: base('stave', 'Ironbound Stave', 'weapon', ['mage'], 'staff', 5, { might: 1.38, pace: 0.8, stagger: 1.45 }, 'Slow to throw, and it burns far hotter.'),
  shortbow: base('shortbow', 'Shortbow', 'weapon', ['archer'], 'bow', 1.4, { might: 0.83, pace: 1.27, stagger: 0.75, reach: 0.85 }, 'A hunter\'s bow. Quick to draw, soon spent.'),
  longbow: base('longbow', 'Longbow', 'weapon', ['archer'], 'bow', 3, {}, 'The bow an archer is given.'),
  warbow: base('warbow', 'Warbow', 'weapon', ['archer'], 'bow', 5.5, { might: 1.32, pace: 0.77, stagger: 1.4, reach: 1.12 }, 'Slow to draw. It hits hard and carries far.'),

  buckler: base('buckler', 'Buckler', 'offhand', SHIELDED, 'shield', 1.5, { guard: 0.65, timing: 1.32, cover: 0.8 }, 'Too small to hide behind. Made for the parry.'),
  heater: base('heater', 'Heater Shield', 'offhand', SHIELDED, 'shield', 4.5, {}, 'The shield a knight or a paladin is given.'),
  tower: base('tower', 'Tower Shield', 'offhand', SHIELDED, 'shield', 9, { guard: 1.75, timing: 0.72, cover: 1.25 }, 'A door with a handle. Hard to get past, hard to carry.'),
  charm: base('charm', 'Bone Charm', 'offhand', ['mage'], 'focus', 0.4, { ward: 0.85, cold: 0.85, recall: 1.35 }, 'A smaller ring of cold, and sooner ready again.'),
  tome: base('tome', 'Chained Tome', 'offhand', ['mage'], 'focus', 2, {}, 'The book a mage is given.'),
  censer: base('censer', 'Frost Censer', 'offhand', ['mage'], 'focus', 4, { ward: 1.3, cold: 1.4, recall: 0.78 }, 'A wide ring of cold that lingers. It swings slowly.'),
  lightquiver: base('lightquiver', 'Fowling Quiver', 'offhand', ['archer'], 'quiver', 0.8, { might: 0.94, pace: 1.1 }, 'Light shafts, quick to the string.'),
  quiver: base('quiver', 'Hide Quiver', 'offhand', ['archer'], 'quiver', 2, {}, 'Ordinary arrows. The quiver an archer is given.'),
  bodkins: base('bodkins', 'Bodkin Sheaf', 'offhand', ['archer'], 'quiver', 4, { might: 1.06, pace: 0.93, bore: 0.45 }, 'Long steel points for getting through plate.'),
  bonerod: base('bonerod', 'Bone Rod', 'weapon', ['warlock'], 'staff', 0.9, { might: 0.82, pace: 1.28, stagger: 0.75 }, 'Quick little curses, one after another.'),
  skullcrook: base('skullcrook', 'Skull Crook', 'weapon', ['warlock'], 'staff', 3, {}, 'The staff a warlock is given.'),
  reaper: base('reaper', 'Reaping Staff', 'weapon', ['warlock'], 'staff', 5.2, { might: 1.38, pace: 0.8, stagger: 1.45 }, 'A blade of old iron at its head. Slow, and it bites deep.'),
  deathshead: base('deathshead', 'Death\'s Head', 'offhand', ['warlock'], 'focus', 0.8, { ward: 0.8, recall: 1.4 }, 'Frailer servants, raised far sooner.'),
  grimoire: base('grimoire', 'Black Grimoire', 'offhand', ['warlock'], 'focus', 2, {}, 'The book a warlock is given.'),
  soullantern: base('soullantern', 'Soul Lantern', 'offhand', ['warlock'], 'focus', 3.8, { ward: 1.35, recall: 0.78 }, 'Stronger servants, slower to answer.'),
};
export const BASE_IDS = Object.keys(BASES) as BaseId[];

/** What each class carries unless told otherwise. Its weight is the one the class's own numbers are for. */
export const USUAL: Record<ClassId, Record<Slot, BaseId>> = {
  knight: { weapon: 'armingsword', offhand: 'heater' },
  paladin: { weapon: 'mace', offhand: 'heater' },
  mage: { weapon: 'staff', offhand: 'tome' },
  archer: { weapon: 'longbow', offhand: 'quiver' },
  warlock: { weapon: 'skullcrook', offhand: 'grimoire' },
};

export const usable = (id: BaseId, classId: ClassId): boolean => BASES[id].for.includes(classId);
/** What a class can hold in one hand, lightest first. */
export const choices = (classId: ClassId, slot: Slot): BaseId[] => BASE_IDS.filter((id) => BASES[id].slot === slot && usable(id, classId));

export interface RarityDef {
  id: Rarity;
  name: string;
  /** How often it turns up, against the others. */
  odds: number;
  /** How far above or below its make each stat can come out. */
  low: number;
  high: number;
  /** How many traits it has, and how strong: 0 is a trait's least and 1 its most. */
  traits: number;
  from: number;
  to: number;
}
export const RARITIES: Record<Rarity, RarityDef> = {
  common: { id: 'common', name: 'Common', odds: 50, low: -0.05, high: 0.05, traits: 0, from: 0, to: 0 },
  uncommon: { id: 'uncommon', name: 'Uncommon', odds: 32, low: 0, high: 0.1, traits: 1, from: 0, to: 0.5 },
  rare: { id: 'rare', name: 'Rare', odds: 14, low: 0.06, high: 0.17, traits: 2, from: 0.3, to: 0.8 },
  legendary: { id: 'legendary', name: 'Legendary', odds: 4, low: 0.14, high: 0.26, traits: 3, from: 0.6, to: 1 },
};
export const RARITY_IDS = Object.keys(RARITIES) as Rarity[];

/** Weight comes out this far either side of the make. */
export const WEIGHT_SWAY = 0.12;
/** Speed counts twice over in a fight, so it varies half as much. */
export const SWAY: Partial<Record<StatId, number>> = { pace: 0.5, timing: 0.6, reach: 0 };
/** Which stats vary from one to the next, by make. The rest are the same for all of a kind. */
export const VARIES: Record<Make, readonly StatId[]> = {
  blade: ['might', 'pace', 'stagger'],
  blunt: ['might', 'pace', 'stagger'],
  staff: ['might', 'pace', 'stagger'],
  bow: ['might', 'pace', 'stagger'],
  shield: ['guard', 'timing'],
  focus: ['ward', 'cold', 'recall'],
  quiver: ['might', 'pace'],
};

export type TraitId = 'vigour' | 'wind' | 'swift' | 'nimble' | 'thrift' | 'leech' | 'cruelty' | 'ambush' | 'bane' | 'stout' | 'balm' | 'breath' | 'answer';
export interface TraitDef {
  id: TraitId;
  least: number;
  most: number;
  /** Where it can turn up. */
  on: readonly Make[];
  text(value: number): string;
}
const ARMS: readonly Make[] = ['blade', 'blunt', 'staff', 'bow'];
const OFF: readonly Make[] = ['shield', 'focus', 'quiver'];
const ANY: readonly Make[] = [...ARMS, ...OFF];
const trait = (id: TraitId, least: number, most: number, on: readonly Make[], text: (v: number) => string): TraitDef => ({ id, least, most, on, text });

/** What sets a better one apart. items.ts turns them into numbers. */
export const TRAITS: Record<TraitId, TraitDef> = {
  vigour: trait('vigour', 6, 30, ANY, (v) => `${v} more health`),
  wind: trait('wind', 6, 28, ANY, (v) => `${v} more stamina`),
  swift: trait('swift', 2, 8, ANY, (v) => `You walk ${v}% faster`),
  nimble: trait('nimble', 6, 25, OFF, (v) => `Dodging costs ${v}% less stamina`),
  thrift: trait('thrift', 5, 20, ARMS, (v) => `Striking costs ${v}% less stamina`),
  leech: trait('leech', 2, 7, ARMS, (v) => `Every kill gives back ${v} health`),
  cruelty: trait('cruelty', 8, 35, ARMS, (v) => `Staggered foes take ${v}% more damage`),
  ambush: trait('ambush', 8, 35, ARMS, (v) => `Unhurt foes take ${v}% more damage`),
  bane: trait('bane', 8, 30, ARMS, (v) => `${v}% more damage to captains and to foes in armour`),
  stout: trait('stout', 3, 12, OFF, (v) => `You take ${v}% less damage`),
  balm: trait('balm', 8, 30, OFF, (v) => `Flasks and prayers heal ${v}% more`),
  breath: trait('breath', 5, 20, OFF, (v) => `Stamina comes back ${v}% faster`),
  answer: trait('answer', 3, 10, ['shield'], (v) => `A parry gives back ${v} health`),
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

export interface SpoilsDef {
  /** The chance that it leaves anything behind, 0..1. */
  chance: number;
  /** 0 is ordinary. Each point makes the better sorts likelier. */
  luck: number;
  count?: number;
  /** Never worse than this. */
  least?: Rarity;
}
/** What foes leave behind. */
export const SPOILS: Record<EnemyTypeId, SpoilsDef> = {
  skeleton: { chance: 0.24, luck: 0 },
  bandit: { chance: 0.32, luck: 0.2 },
  crossbow: { chance: 0.36, luck: 0.2 },
  sailor: { chance: 0.32, luck: 0.3 },
  armored: { chance: 0.75, luck: 1 },
  mimic: { chance: 1, luck: 1.5, least: 'uncommon' },
  warlord: { chance: 1, luck: 1, count: 2, least: 'uncommon' },
  bonecaller: { chance: 1, luck: 1, count: 2, least: 'uncommon' },
  twin: { chance: 1, luck: 1, least: 'uncommon' },
  thief: { chance: 1, luck: 2, least: 'uncommon' },
  dutchman: { chance: 1, luck: 1, count: 2, least: 'rare' },
  deepminer: { chance: 0.32, luck: 0.3 },
  magmahound: { chance: 0.24, luck: 0.3 },
  crystalcrawler: { chance: 0.36, luck: 0.5 },
  furnaceguard: { chance: 0.7, luck: 1 },
  sentinelstone: { chance: 0.7, luck: 1 },
  minerboss: { chance: 1, luck: 1.2, count: 2, least: 'uncommon' },
  kingdong: { chance: 1, luck: 1.2, count: 2, least: 'rare' },
};
/** What is in a chest of arms. */
export const CHEST_OF_ARMS: SpoilsDef = { chance: 1, luck: 1.2, count: 2, least: 'uncommon' };
