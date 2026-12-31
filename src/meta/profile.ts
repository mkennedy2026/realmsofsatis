/**
 * What someone keeps from one run to the next: coins, what they have been spent on, and what each class has learned.
 * It is kept in the player's own browser, and can be carried to another as a short code.
 * Nothing here touches a page or a disk, so that a server could keep it instead one day.
 */
import { skillCodeOrder, type SkillId } from '../sim/data/skills';
import { BASES, BASE_IDS, USUAL, type BaseId } from '../sim/data/arms';
import { RAISES, RAISE_IDS, SUITS, SUIT_IDS, USUAL_SUIT, type RaiseId, type SuitId } from '../sim/data/worn';
import { BOONS, BOON_IDS, GIFT_IDS, POWER_IDS, type BoonId, type PowerId } from '../sim/data/boons';
import { CLASSES, CLASS_IDS } from '../sim/data/classes';
import { TRIUMPH } from '../sim/data/coins';
import { PERKS, PERK_IDS, type PerkId } from '../sim/data/perks';
import { cleanItem, plain } from '../sim/items';
import type { ClassId, Gear, Item, Rarity, Slot } from '../sim/types';
import { LOOK_KEYS, characterOf, cleanCharacters, cleanRunWear, heldBy, runWear, teach, wornOf, type Character, type RunWear, makeHero } from './characters';

export interface Profile {
  /** Which start this belongs to. Anything saved before the last fresh start is set aside and not carried on. */
  gearVersion?: number;
  coins: number;
  /** All that was ever brought home. */
  earned: number;
  runs: number;
  wins: number;
  /** Everything bought. What is free from the start is not listed. */
  owned: Unlock[];
  /** Legacy strongbox field; always null after migration. */
  kept: Item | null;
  characters: Character[];
  /** The run under way: its purse, experience, and the gear it began with. */
  run: { coins: number; brought: Item | null; classId: ClassId | null; xp: number; hero?: string; worn?: RunWear } | null;
}

export type Unlock = `class:${ClassId}` | `arm:${BaseId}` | `power:${PowerId}` | `perk:${PerkId}` | `suit:${SuitId}` | `raise:${RaiseId}`;
export type UnlockKind = 'class' | 'arm' | 'power' | 'perk' | 'suit' | 'raise';

const FREE_POWERS: readonly PowerId[] = ['pitch', 'scorch', 'pyre', 'bite', 'coldwake', 'hardfrost', 'wounds', 'bloodprice', 'fury', 'third', 'quick', 'gathering', 'wave', 'hallow', 'embers', 'ricochet', 'legion'];
/** Raise this to start everyone again from nothing. Older saves, accounts and codes then no longer count. */
export const START = 2;
/** The first hero may be of any class and costs nothing. Each one after that costs this, whatever the class. */
export const HERO_PRICE = 250;
const FREE_ARMS = new Set<BaseId>(CLASS_IDS.flatMap((c) => Object.values(USUAL[c])));

const FREE_SUITS = new Set(Object.values(USUAL_SUIT));
export const SUITS_FOR_SALE = SUIT_IDS.filter((id) => !FREE_SUITS.has(id));
export const RAISES_FOR_SALE = RAISE_IDS.filter((id) => id !== 'skeletons');

/** Lighter and heavier makes of what a class already has, and the plain powers against the ones that tie two families together. */
const ARM_PRICE = 70;
const POWER_PRICE = 60;
const OWN_PRICE = 75;
const PAIR_PRICE = 110;

/**
 * Every unlock, in the order they have in a code. New ones go at the end and none is ever
 * taken out or moved, or old codes would turn into something else.
 */
export const ROLL: readonly Unlock[] = [
  'class:archer', 'class:mage', 'class:paladin',
  'arm:shortsword', 'arm:broadsword', 'arm:cudgel', 'arm:maul', 'arm:wand', 'arm:stave', 'arm:shortbow', 'arm:warbow',
  'arm:buckler', 'arm:tower', 'arm:charm', 'arm:censer', 'arm:lightquiver', 'arm:bodkins',
  'power:backdraft', 'power:cinders', 'power:blackice', 'power:shatter', 'power:butcher', 'power:roused', 'power:thunderhead', 'power:answer',
  'power:quench', 'power:boil', 'power:wildfire', 'power:brittle', 'power:frostbite', 'power:conduit',
  'power:whirl', 'power:relentless', 'power:wrath', 'power:iron', 'power:parting', 'power:hungry', 'power:firstblood', 'power:volley',
  'perk:chart', 'perk:dice', 'perk:token', 'perk:ware', 'perk:strongbox',
  'perk:rite',
  'class:warlock', 'arm:bonerod', 'arm:reaper', 'arm:deathshead', 'arm:soullantern', 'power:gravebound', 'power:siphon',
  'perk:belt', 'perk:satchel',
  // Stable save positions: append new suits and raises here, not in display order.
  'suit:scoutmail', 'suit:bastionplate', 'suit:pilgrimmail', 'suit:reliquaryplate', 'suit:wayfarer',
  'suit:wardedrobe', 'suit:stalker', 'suit:warden', 'suit:graveshroud', 'suit:ironcowl', 'raise:brute', 'raise:wraiths',
];

export const kindOf = (u: Unlock): UnlockKind => u.slice(0, u.indexOf(':')) as UnlockKind;
const idOf = (u: Unlock): string => u.slice(u.indexOf(':') + 1);

export function priceOf(u: Unlock): number {
  const id = idOf(u);
  switch (kindOf(u)) {
    case 'class': return 0;
    case 'arm':
    case 'suit':
    case 'raise': return ARM_PRICE;
    case 'perk': return PERKS[id as PerkId].price;
    case 'power': return BOONS[id as PowerId].pair ? PAIR_PRICE : BOONS[id as PowerId].only ? OWN_PRICE : POWER_PRICE;
  }
}

const retired = (u: Unlock): boolean => u === 'arm:deathshead' || u === 'arm:soullantern' || (kindOf(u) === 'perk' && !!PERKS[idOf(u) as PerkId]?.retired);

export const fresh = (): Profile => ({ gearVersion: START, coins: 0, earned: 0, runs: 0, wins: 0, owned: [], kept: null, characters: [], run: null });

const free = (u: Unlock): boolean => {
  const id = idOf(u);
  return kindOf(u) === 'class' || (kindOf(u) === 'arm' && FREE_ARMS.has(id as BaseId)) || (kindOf(u) === 'power' && FREE_POWERS.includes(id as PowerId)) ||
    (kindOf(u) === 'suit' && FREE_SUITS.has(id as SuitId)) || u === 'raise:skeletons';
};
export const has = (p: Profile, u: Unlock): boolean => !retired(u) && (free(u) || p.owned.includes(u));

/** What has to be had before this is any use, or null. */
export function wants(p: Profile, u: Unlock): ClassId | null {
  const id = idOf(u);
  const users: readonly ClassId[] = kindOf(u) === 'arm' ? BASES[id as BaseId].for
    : kindOf(u) === 'suit' ? [SUITS[id as SuitId].for]
    : kindOf(u) === 'raise' ? ['warlock']
    : kindOf(u) === 'power' && BOONS[id as PowerId].only ? [BOONS[id as PowerId].only!] : CLASS_IDS;
  return users.some((c) => has(p, `class:${c}`)) ? null : users[0];
}

export type Refusal = 'had' | 'coins' | 'class';
export function refusal(p: Profile, u: Unlock): Refusal | null {
  if (has(p, u)) return 'had';
  if (wants(p, u)) return 'class';
  return p.coins < priceOf(u) ? 'coins' : null;
}

/** Spends the coins if there are enough. */
export function buy(p: Profile, u: Unlock): boolean {
  if (!ROLL.includes(u) || retired(u) || refusal(p, u)) return false;
  p.coins -= priceOf(u);
  p.owned.push(u);
  return true;
}

export const heroPrice = (p: Profile): number => (p.characters.length ? HERO_PRICE : 0);
/** Makes a hero and pays for them. Null, with nothing spent, if that cannot be done. */
export function hire(p: Profile, hero: Parameters<typeof makeHero>[1], id?: string): Character | null {
  const price = heroPrice(p);
  const made = p.coins < price ? null : makeHero(p.characters, hero, id);
  if (made) p.coins -= price;
  return made;
}

export const classesOf = (p: Profile): ClassId[] => CLASS_IDS.filter((c) => has(p, `class:${c}`));
export const perksOf = (p: Profile): PerkId[] => PERK_IDS.filter((id) => has(p, `perk:${id}`));
/** What a chest or a fight may offer: every gift, and the powers that have been learned. */
export const boonsOf = (p: Profile): BoonId[] => BOON_IDS.filter((id) => (GIFT_IDS as readonly BoonId[]).includes(id) || has(p, `power:${id as PowerId}`));

/** The gear this hero may actually take, independently of what a client or an old save asked for. */
export function fitted(p: Profile, c: Character): Character {
  const { classId } = c;
  const held = heldBy(c);
  const { suit, raise } = wornOf(c);
  const arm = (slot: Slot): BaseId => has(p, `arm:${held[slot]}`) ? held[slot] : USUAL[classId][slot];
  return { ...c, suit: has(p, `suit:${suit}`) ? suit : USUAL_SUIT[classId],
    raise: classId === 'warlock' ? raise && has(p, `raise:${raise}`) ? raise : 'skeletons' : undefined,
    arms: { weapon: arm('weapon'), offhand: arm('offhand') } };
}

/** What this class goes down with: plain makes, as far as they are owned. */
export function gearFor(p: Profile, classId: ClassId, wanted: Record<Slot, BaseId>, _brings = false): Gear {
  const arms = fitted(p, { ...characterOf([], classId), arms: wanted }).arms!;
  return { weapon: plain(arms.weapon), offhand: plain(arms.offhand) };
}

export function setOut(p: Profile, _brings: boolean, classId: ClassId | null = null, hero?: string, arms?: Record<Slot, BaseId>): void {
  settle(p);
  const c = classId ? characterOf(p.characters, hero ?? classId) : null;
  const worn = c ? runWear(fitted(p, { ...c, ...(arms ? { arms } : {}) })) : undefined;
  p.run = { coins: 0, brought: null, classId, xp: 0, ...(hero && hero !== classId ? { hero } : {}), ...(worn ? { worn } : {}) };
}

/** Remembers what is in the purse and what has been learned, in case the page is closed. */
export function carry(p: Profile, coins: number, xp = 0): void {
  if (!p.run) return;
  p.run.coins = count(coins);
  p.run.xp = Math.max(p.run.xp, count(xp));
}

/** What was learned goes to whoever learned it. It is never lost, however the run ended. */
function remember(p: Profile): void {
  if (p.run?.classId) teach(p.characters, p.run.hero ?? p.run.classId, p.run.xp, p.run.worn);
}

/** A run that was broken off. Its coins come home and what was learned stays learned. */
export function settle(p: Profile): number {
  if (!p.run) return 0;
  const { coins } = p.run;
  remember(p);
  p.run = null;
  p.coins += coins;
  p.earned += coins;
  return coins;
}

/** A run that was seen through, one way or the other. Returns what it came to in coins. */
export function finish(p: Profile, coins: number, won: boolean, xp = 0): { purse: number; triumph: number } {
  carry(p, coins, xp);
  remember(p);
  const [purse, triumph] = [Math.max(0, Math.floor(coins)), won ? TRIUMPH : 0];
  p.run = null;
  p.coins += purse + triumph;
  p.earned += purse + triumph;
  p.runs++;
  if (won) p.wins++;
  return { purse, triumph };
}

/**
 * A level won with another below it. What was learned is put down and the win is paid for; the purse stays
 * with the run, to be spent or brought home later.
 */
export function cleared(p: Profile, coins: number, xp = 0): number {
  carry(p, coins, xp);
  remember(p);
  if (p.run) p.run.xp = 0;
  p.coins += TRIUMPH;
  p.earned += TRIUMPH;
  return TRIUMPH;
}

/** The old camp cannot store items while its interface is being retired. */
export function keep(_p: Profile, _item: Item | null): void {}

/** Legacy item values, paid as coins rather than being carried into the new game. */
const ITEM_VALUE: Record<Rarity, number> = { common: 10, uncommon: 25, rare: 60, legendary: 150 };
const itemRefund = (raw: unknown): number => {
  const item = cleanItem(raw);
  return item ? ITEM_VALUE[item.rarity] : 0;
};

const MOST = 9_999_999;
/** A sound number out of anything. */
export const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MOST, Math.max(0, Math.floor(v))) : 0);

/** Makes a profile out of whatever was saved, by this version or any other. */
export function cleanProfile(raw: unknown): Profile {
  if (typeof raw !== 'object' || raw === null) return fresh();
  const r = raw as Record<string, unknown>;
  const run = typeof r.run === 'object' && r.run !== null ? (r.run as Record<string, unknown>) : null;
  const owned = Array.isArray(r.owned) ? ROLL.filter((u) => (r.owned as unknown[]).includes(u)) : [];
  // What is no longer sold is paid back, once: it is gone from what they own as soon as it has been.
  const refund = owned.filter(retired).reduce((sum, u) => sum + priceOf(u), 0) + itemRefund(r.kept) + itemRefund(run?.brought);
  const classId = CLASS_IDS.find((c) => c === run?.classId) ?? null;
  const worn = classId ? cleanRunWear(run?.worn, classId) : undefined;
  return {
    gearVersion: START, coins: Math.min(MOST, count(r.coins) + refund), earned: count(r.earned), runs: count(r.runs), wins: Math.min(count(r.wins), count(r.runs)),
    owned: owned.filter((u) => !retired(u)), kept: null, characters: cleanCharacters(r.characters, count),
    run: run && { coins: count(run.coins), brought: null, classId, xp: count(run.xp), ...(typeof run.hero === 'string' ? { hero: run.hero.slice(0, 16) } : {}), ...(worn ? { worn } : {}) },
  };
}

const PREFIX = `SATIS${START}-`;

/** FNV-1a: enough to catch a code with a letter missing. */
function sum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36).padStart(7, '0');
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function pack(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, bytes.length - i + 1);
    for (let k = 0; k < chars; k++) out += LETTERS[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}
function unpack(text: string): Uint8Array | null {
  const out: number[] = [];
  let [bits, held] = [0, 0];
  for (const c of text) {
    const v = LETTERS.indexOf(c);
    if (v < 0) return null;
    bits = ((bits << 6) | v) & 0xffff;
    held += 6;
    if (held >= 8) out.push((bits >> (held -= 8)) & 255);
  }
  return Uint8Array.from(out);
}

/** Skills as a letter each, using stable save positions rather than their order in the tree. */
const places = (classId: ClassId, ids: readonly SkillId[]): string => ids.map((id) => LETTERS[skillCodeOrder(classId).indexOf(id)]).join('');
const skillsAt = (classId: string, text: unknown): SkillId[] => {
  const known = CLASS_IDS.find((c) => c === classId);
  return known && typeof text === 'string' ? [...text].map((c) => skillCodeOrder(known)[LETTERS.indexOf(c)]).filter((id) => id !== undefined) : [];
};

/** The whole of it as something short enough to paste into a message. A run under way is counted as if it stopped here. */
export function toCode(profile: Profile): string {
  const p = cleanProfile(profile);
  settle(p);
  const marks = ROLL.map((u) => (p.owned.includes(u) ? '1' : '0')).join('').replace(/0+$/, '');
  const hex = (marks.match(/.{1,4}/g) ?? []).map((four) => parseInt(four.padEnd(4, '0'), 2).toString(16)).join('');
  // The old strongbox slot stays in place when there is anything after it.
  // By name, so that classes can come and go. Codes from before there were levels end sooner, and those from before there were skills have only a number for each.
  // Once there is more to a hero than a class, they go as a list, one row each.
  const heroes = p.characters.some((c) => c.id || c.name || c.look || c.arms || c.suit || c.raise || c.mastery);
  const row = (c: Character) => [c.classId, c.xp, places(c.classId, c.learned), c.ability ? places(c.classId, [c.ability]) : '', c.id ?? '', c.name ?? '', c.look ? LOOK_KEYS.map((k) => c.look![k]) : 0, c.arms ? [c.arms.weapon, c.arms.offhand] : 0,
    ...(c.suit || c.raise || c.mastery ? [c.suit ?? 0, c.raise ?? 0, c.mastery ?? 0] : [])];
  const learned = !p.characters.length ? [] : heroes ? [p.characters.map(row)] : [Object.fromEntries(p.characters.map((c) => [c.classId, c.learned.length ? [c.xp, places(c.classId, c.learned), c.ability ? places(c.classId, [c.ability]) : ''] : c.xp]))];
  const body = pack(new TextEncoder().encode(JSON.stringify([p.coins, p.earned, p.runs, p.wins, hex, ...(learned.length ? [0] : []), ...learned])));
  return `${PREFIX}${body}.${sum(body)}`;
}

/** One row of the list of heroes in a code. */
function heroAt(row: unknown): unknown {
  if (!Array.isArray(row)) return null;
  const [classId, xp, learned, ability, id, name, look, arms, suit, raise, mastery] = row as unknown[];
  return {
    classId, xp, id, name, suit, raise, mastery, learned: skillsAt(classId as string, learned), ability: skillsAt(classId as string, ability)[0],
    look: Array.isArray(look) ? Object.fromEntries(LOOK_KEYS.map((k, i) => [k, look[i] as unknown])) : undefined,
    arms: Array.isArray(arms) ? { weapon: arms[0] as unknown, offhand: arms[1] as unknown } : undefined,
  };
}

/** Null if it is not a code, or part of it is missing. */
export function fromCode(text: string): Profile | null {
  const code = text.replace(/\s+/g, '');
  const [body, check, more] = code.startsWith(PREFIX) ? code.slice(PREFIX.length).split('.') : [];
  if (!body || more !== undefined || check !== sum(body)) return null;
  const bytes = unpack(body);
  if (!bytes) return null;
  try {
    const list: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(list) || typeof list[4] !== 'string' || !/^[0-9a-f]*$/.test(list[4])) return null;
    const [coins, earned, runs, wins, hex, item, learned] = list as [unknown, unknown, unknown, unknown, string, unknown, unknown];
    const characters = Array.isArray(learned) ? learned.map(heroAt) : typeof learned === 'object' && learned !== null ? Object.entries(learned).map(([classId, v]: [string, unknown]) => (Array.isArray(v) ? { classId, xp: v[0] as unknown, learned: skillsAt(classId, v[1]), ability: skillsAt(classId, v[2])[0] } : { classId, xp: v })) : [];
    const marks = [...hex].map((h) => parseInt(h, 16).toString(2).padStart(4, '0')).join('');
    const i = Array.isArray(item) ? item : null;
    const kept = i && { base: i[0], rarity: i[1], name: i[2], weight: i[3], rolls: i[4], traits: Array.isArray(i[5]) ? i[5].map((t: unknown) => (Array.isArray(t) ? { id: t[0], value: t[1] } : t)) : [] };
    return cleanProfile({ coins, earned, runs, wins, owned: ROLL.filter((_, k) => marks[k] === '1'), kept, characters });
  } catch {
    return null;
  }
}

/** What there is to buy, for the pages that sell it. */
export const ARMS_FOR_SALE = BASE_IDS.filter((id) => !FREE_ARMS.has(id) && !retired(`arm:${id}`));
export const POWERS_FOR_SALE = POWER_IDS.filter((id) => !FREE_POWERS.includes(id));
export const unlockName = (u: Unlock): string => {
  const id = idOf(u);
  switch (kindOf(u)) {
    case 'class': return CLASSES[id as ClassId].name;
    case 'arm': return BASES[id as BaseId].name;
    case 'suit': return SUITS[id as SuitId].name;
    case 'raise': return RAISES[id as RaiseId].name;
    case 'power': return BOONS[id as PowerId].name;
    case 'perk': return PERKS[id as PerkId].name;
  }
};
