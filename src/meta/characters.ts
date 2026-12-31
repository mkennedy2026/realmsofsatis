/**
 * Someone's heroes: who they are and what each has learned. A record from before there were heroes
 * is the hero of its class, and is known by the class's name.
 */
import { cleanBuild, holdOn, type Build } from '../sim/build';
import { BASES, USUAL, usable, type BaseId } from '../sim/data/arms';
import { RAISES, SUITS, rankAt, usualWorn, type Mark, type Mastery, type RaiseId, type SuitId, type Worn, type WornId } from '../sim/data/worn';
import { has, type Profile } from './profile';
import { CLASSES, CLASS_IDS } from '../sim/data/classes';
import { SKILLS, type SkillId } from '../sim/data/skills';
import type { ClassId, Slot } from '../sim/types';

export const MAX_HEROES = 5;
export const NAME_LENGTH = 16;

/** What can be chosen about how a hero looks. Only the numbers are kept. */
export const LOOKS = {
  face: ['I', 'II', 'III', 'IV'],
  hair: ['Shaved', 'Cropped', 'Long', 'Braided', 'Original'],
  beard: ['None', 'Stubble', 'Full', 'Forked', 'Original'],
  skin: ['#f1cfae', '#d9a47c', '#a9744f', '#70452c', '#45291b'],
  hairColour: ['#e2c27a', '#8a5a2b', '#3b2416', '#151210', '#8d8d8d', '#8f2f1c'],
  cloth: ['#7d1f1f', '#1f3d6b', '#2f5433', '#4b2d63', '#2b2b2b', '#b08a3e', '#7d1f1f'],
} as const;
export type Look = Record<keyof typeof LOOKS, number>;
export const LOOK_KEYS = Object.keys(LOOKS) as (keyof Look)[];

/** The unmodified art. Classes currently use the same indices. */
export function defaultLook(_classId: ClassId): Look {
  return { face: 0, hair: 4, beard: 4, skin: 1, hairColour: 2, cloth: 0 };
}

/** Keep only own, integral palette indices; missing or invalid choices use the original art. */
export function cleanLook(raw: unknown, classId: ClassId): Look {
  const look = defaultLook(classId);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return look;
  for (const key of LOOK_KEYS) {
    const value = Object.getOwnPropertyDescriptor(raw, key)?.value;
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < LOOKS[key].length) look[key] = value;
  }
  return look;
}

export interface Character extends Build {
  /** Missing for the hero that a class's old record became. */
  id?: string;
  classId: ClassId;
  /** All of it, from every run. The level comes out of this and is not kept, and neither are the points still to spend. */
  xp: number;
  name?: string;
  look?: Look;
  /** What they go down with. */
  arms?: Record<Slot, BaseId>;
  suit?: SuitId;
  raise?: RaiseId;
  mastery?: Partial<Record<WornId, Mastery>>;
}

export type Wear = { suit?: SuitId; raise?: RaiseId; weapon?: BaseId; offhand?: BaseId };

export const useOf = (c: Character, id: WornId): number => {
  const use = Object.hasOwn(c.mastery ?? {}, id) ? c.mastery?.[id]?.use : undefined;
  return typeof use === 'number' && Number.isFinite(use) ? Math.max(0, Math.floor(use)) : 0;
};

const suitFor = (id: unknown, cl: ClassId): id is SuitId => typeof id === 'string' && Object.hasOwn(SUITS, id) && SUITS[id as SuitId].for === cl;
const raiseFor = (id: unknown, cl: ClassId): id is RaiseId => cl === 'warlock' && typeof id === 'string' && Object.hasOwn(RAISES, id);
const armFor = (id: unknown, cl: ClassId, slot: Slot): id is BaseId => typeof id === 'string' && Object.hasOwn(BASES, id) && BASES[id as BaseId].slot === slot && usable(id as BaseId, cl) && (cl !== 'warlock' || slot !== 'offhand' || id === 'grimoire');
const gearForClass = (id: WornId, cl: ClassId): boolean => suitFor(id, cl) || raiseFor(id, cl) || armFor(id, cl, 'weapon') || armFor(id, cl, 'offhand');

export const heldBy = (c: Character): Record<Slot, BaseId> => cleanArms(c.arms, c.classId) ?? USUAL[c.classId];
const marksOf = (c: Character, id: WornId): Mark[] => {
  const marks: Mark[] = [];
  const saved = c.mastery?.[id]?.marks;
  if (!Array.isArray(saved)) return marks;
  for (let i = 0; i < rankAt(useOf(c, id)) - 1; i++) if (saved[i] === 0 || saved[i] === 1) marks[i] = saved[i];
  return marks;
};

export function wornOf(c: Character): Worn {
  const { classId } = c;
  const usual = usualWorn(classId);
  const suit = suitFor(c.suit, classId) ? c.suit : usual.suit;
  const raise = raiseFor(c.raise, classId) ? c.raise : usual.raise;
  const arms = heldBy(c);
  const marks: Worn['marks'] = {};
  for (const [slot, id] of Object.entries({ suit, ...arms, raise: raise ?? undefined })) {
    if (!id || (slot === 'offhand' && raise)) continue;
    const chosen = marksOf(c, id);
    if (chosen.length) marks[slot as keyof Worn['marks']] = chosen;
  }
  return { suit, ...(raise ? { raise } : {}), marks };
}

/** Every requested slot must be owned and fit this hero, or nothing changes. */
export function wear(all: Profile, who: string, choice: Wear): boolean {
  const saved = all.characters.find((hero) => keyOf(hero) === who);
  const c = saved ?? (isClass(who) && all.characters.length < MAX_HEROES && has(all, `class:${who}`) ? blank(who) : null);
  if (!c || !choice || typeof choice !== 'object') return false;
  const { classId } = c;
  const { suit, raise, weapon, offhand } = choice;
  if (suit === undefined && raise === undefined && weapon === undefined && offhand === undefined) return false;
  if (suit !== undefined && (!suitFor(suit, classId) || !has(all, `suit:${suit}`))) return false;
  if (raise !== undefined && (!raiseFor(raise, classId) || !has(all, `raise:${raise}`))) return false;
  if (weapon !== undefined && (!armFor(weapon, classId, 'weapon') || !has(all, `arm:${weapon}`))) return false;
  if (offhand !== undefined && (!armFor(offhand, classId, 'offhand') || !has(all, `arm:${offhand}`))) return false;
  if (suit !== undefined) c.suit = suit;
  if (raise !== undefined) c.raise = raise;
  if (weapon !== undefined || offhand !== undefined) {
    const held = heldBy(c);
    c.arms = { weapon: weapon ?? held.weapon, offhand: offhand ?? held.offhand };
  }
  if (!saved) all.characters.push(c);
  return true;
}

export function mark(all: Character[], who: string, id: WornId, rank: 2 | 3, pick: Mark): boolean {
  const c = all.find((hero) => keyOf(hero) === who);
  if (!c || !gearForClass(id, c.classId) || (rank !== 2 && rank !== 3) || (pick !== 0 && pick !== 1) || rankAt(useOf(c, id)) < rank) return false;
  const marks = marksOf(c, id);
  marks[rank - 2] = pick;
  c.mastery![id] = { use: useOf(c, id), marks };
  return true;
}

/** What a hero is known by. */
export const keyOf = (c: Character): string => c.id ?? c.classId;
export const nameOf = (c: Character): string => c.name ?? CLASSES[c.classId].name;

const isClass = (v: unknown): v is ClassId => CLASS_IDS.includes(v as ClassId);
const blank = (classId: ClassId): Character => ({ classId, xp: 0, learned: [], ability: null });

/** The record of a hero, or an empty one if there is none yet. */
export const characterOf = (all: readonly Character[], who: string): Character => all.find((c) => keyOf(c) === who) ?? blank(isClass(who) ? who : 'knight');
export const xpOf = (all: readonly Character[], who: string): number => characterOf(all, who).xp;

/** The three things eligible for use credit, fixed at the start of the run. */
export type RunWear = { suit: SuitId; weapon: BaseId; offhand?: BaseId; raise?: RaiseId };

export function runWear(c: Character): RunWear {
  const { suit, raise } = wornOf(c);
  const { weapon, offhand } = heldBy(c);
  return { suit, weapon, ...(raise ? { raise } : { offhand }) };
}

export function cleanRunWear(raw: unknown, cl: ClassId): RunWear | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { suit, weapon, offhand, raise } = raw as Partial<RunWear>;
  if (!suitFor(suit, cl) || !armFor(weapon, cl, 'weapon')) return undefined;
  if (cl === 'warlock') return raiseFor(raise, cl) ? { suit, weapon, raise } : undefined;
  return armFor(offhand, cl, 'offhand') ? { suit, weapon, offhand } : undefined;
}

/** Adds to what a hero has learned. A class's old record is begun if there is none; a hero who is gone learns nothing. */
export function teach(all: Character[], who: string, xp: number, worn?: RunWear): void {
  if (!Number.isFinite(xp) || xp <= 0) return;
  let one = all.find((c) => keyOf(c) === who);
  if (!one && isClass(who) && all.length < MAX_HEROES) all.push(one = blank(who));
  if (!one) return;
  one.xp += xp;
  const began = cleanRunWear(worn, one.classId);
  if (!began) return; // Legacy runs did not remember their kit; don't guess from what is selected now.
  const mastery = one.mastery ??= {};
  for (const id of new Set(Object.values(began))) mastery[id] = { use: useOf(one, id) + xp, marks: marksOf(one, id) };
}

const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/\p{C}/gu, '').trim().slice(0, NAME_LENGTH).trim() : '');
function cleanArms(v: unknown, classId: ClassId): Record<Slot, BaseId> | null {
  const raw = (typeof v === 'object' && v !== null ? v : {}) as Record<Slot, unknown>;
  const weapon = armFor(raw.weapon, classId, 'weapon') ? raw.weapon : undefined;
  const offhand = armFor(raw.offhand, classId, 'offhand') ? raw.offhand : undefined;
  return weapon || offhand ? { weapon: weapon ?? USUAL[classId].weapon, offhand: offhand ?? USUAL[classId].offhand } : null;
}

/** A new hero, put in the next slot. Null if the slots are full or there is no name. */
export function makeHero(all: Character[], { name, classId, look, arms }: { name: string; classId: ClassId; look?: Look; arms?: Record<Slot, BaseId> }, id = `h${Math.random().toString(36).slice(2, 10)}`): Character | null {
  if (all.length >= MAX_HEROES || !cleanName(name) || !isClass(classId) || all.some((c) => keyOf(c) === id)) return null;
  const held = cleanArms(arms, classId);
  const hero: Character = { ...blank(classId), id, name: cleanName(name), look: cleanLook(look, classId), ...(held ? { arms: held } : {}) };
  all.push(hero);
  return hero;
}

/** A new face or a new name for a hero already made. Their class stays. A blank name is not taken. */
export function restyle(all: Character[], who: string, { look, name }: { look?: Look; name?: string }): boolean {
  const one = all.find((c) => keyOf(c) === who);
  if (!one) return false;
  if (look) one.look = cleanLook(look, one.classId);
  if (name !== undefined && cleanName(name)) one.name = cleanName(name);
  return true;
}

/** Takes a hero out of their slot, and all they had learned with them. */
export function forget(all: Character[], who: string): boolean {
  const at = all.findIndex((c) => keyOf(c) === who);
  if (at >= 0) all.splice(at, 1);
  return at >= 0;
}

/** What can be done about skills: learn one, put one on the button, or forget them all and have every point back. */
export type Training = { act: 'learn' | 'choose'; id: SkillId } | { act: 'reset' };

/** Does it if it can be done. Everything is checked here, so whoever keeps the record need trust nobody. */
export function train(all: Character[], who: string, order: Training): boolean {
  const one = all.find((c) => keyOf(c) === who);
  if (!one) return false;
  const { classId } = one;
  if (order.act === 'reset') {
    one.learned = [];
    one.ability = null;
    return true;
  }
  const { act, id } = order;
  if (typeof id !== 'string' || !Object.hasOwn(SKILLS, id) || SKILLS[id].classId !== classId) return false;
  if (act === 'choose') {
    if (!SKILLS[id].ability || !one.learned.includes(id)) return false;
    one.ability = id;
    return true;
  }
  if (act !== 'learn' || holdOn(classId, one.xp, one.learned, id)) return false;
  Object.assign(one, cleanBuild(classId, one.xp, { learned: [...one.learned, id], ability: one.ability }));
  return true;
}

/** Whatever was saved, by this version or any other, with nobody in it twice. `count` makes a sound number of anything. */
export function cleanCharacters(raw: unknown, count: (v: unknown) => number): Character[] {
  const list = (Array.isArray(raw) ? raw : []).filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null && isClass(c.classId));
  const own = (c: Record<string, unknown>): string | null => (typeof c.id === 'string' && /^h[a-z0-9]{1,15}$/.test(c.id) ? c.id : null);
  const clean = (c: Record<string, unknown>): Character => {
    const [classId, xp, id] = [c.classId as ClassId, count(c.xp), own(c)];
    const arms = cleanArms(c.arms, classId);
    const name = cleanName(c.name) || (id ? CLASSES[classId].name : '');
    const suit = suitFor(c.suit, classId) ? c.suit : undefined;
    const raise = raiseFor(c.raise, classId) ? c.raise : undefined;
    const hero: Character = { ...(id ? { id } : {}), classId, xp, ...cleanBuild(classId, xp, c), ...(name ? { name } : {}), ...(Object.hasOwn(c, 'look') && c.look != null ? { look: cleanLook(c.look, classId) } : {}), ...(arms ? { arms } : {}), ...(suit ? { suit } : {}), ...(raise ? { raise } : {}) };
    if (typeof c.mastery === 'object' && c.mastery !== null) {
      for (const [key, row] of Object.entries(c.mastery)) {
        const id = key as WornId;
        if (!gearForClass(id, classId) || typeof row !== 'object' || row === null) continue;
        const use = Math.min(xp, count(row.use));
        if (!use) continue;
        (hero.mastery ??= {})[id] = { use, marks: row.marks };
        hero.mastery![id]!.marks = marksOf(hero, id);
      }
    }
    return hero;
  };
  const classic = CLASS_IDS.flatMap((classId) => {
    const [best] = list.filter((c) => !own(c) && c.classId === classId).sort((a, b) => count(b.xp) - count(a.xp));
    if (!best) return [];
    const hero = clean(best);
    return hero.xp || hero.name || hero.look || hero.arms || hero.suit || hero.raise ? [hero] : [];
  });
  const made = list.filter((c, i) => own(c) && list.findIndex((o) => own(o) === own(c)) === i).map(clean);
  return [...classic, ...made].slice(0, MAX_HEROES);
}
