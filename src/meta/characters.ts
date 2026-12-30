/**
 * Someone's heroes: who they are and what each has learned. A record from before there were heroes
 * is the hero of its class, and is known by the class's name.
 */
import { cleanBuild, holdOn, type Build } from '../sim/build';
import { BASES, usable, type BaseId } from '../sim/data/arms';
import { CLASSES, CLASS_IDS } from '../sim/data/classes';
import { SKILLS, type SkillId } from '../sim/data/skills';
import type { ClassId, Slot } from '../sim/types';

export const MAX_HEROES = 5;
export const NAME_LENGTH = 16;

/** What can be chosen about how a hero looks. Only the numbers are kept. */
export const LOOKS = {
  face: ['I', 'II', 'III', 'IV'],
  hair: ['Shaved', 'Cropped', 'Long', 'Braided'],
  beard: ['None', 'Stubble', 'Full', 'Forked'],
  skin: ['#f1cfae', '#d9a47c', '#a9744f', '#70452c', '#45291b'],
  hairColour: ['#e2c27a', '#8a5a2b', '#3b2416', '#151210', '#8d8d8d', '#8f2f1c'],
  cloth: ['#7d1f1f', '#1f3d6b', '#2f5433', '#4b2d63', '#2b2b2b', '#b08a3e'],
} as const;
export type Look = Record<keyof typeof LOOKS, number>;
export const LOOK_KEYS = Object.keys(LOOKS) as (keyof Look)[];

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
}

/** What a hero is known by. */
export const keyOf = (c: Character): string => c.id ?? c.classId;
export const nameOf = (c: Character): string => c.name ?? CLASSES[c.classId].name;

const isClass = (v: unknown): v is ClassId => CLASS_IDS.includes(v as ClassId);
const blank = (classId: ClassId): Character => ({ classId, xp: 0, learned: [], ability: null });

/** The record of a hero, or an empty one if there is none yet. */
export const characterOf = (all: readonly Character[], who: string): Character => all.find((c) => keyOf(c) === who) ?? blank(isClass(who) ? who : 'knight');
export const xpOf = (all: readonly Character[], who: string): number => characterOf(all, who).xp;

/** Adds to what a hero has learned. A class's old record is begun if there is none; a hero who is gone learns nothing. */
export function teach(all: Character[], who: string, xp: number): void {
  if (xp <= 0) return;
  const one = all.find((c) => keyOf(c) === who);
  if (one) one.xp += xp;
  else if (isClass(who)) all.push({ ...blank(who), xp });
}

const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/\p{C}/gu, '').trim().slice(0, NAME_LENGTH).trim() : '');
const cleanLook = (v: unknown): Look => {
  const raw = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(LOOK_KEYS.map((k) => [k, LOOKS[k][raw[k] as number] === undefined ? 0 : (raw[k] as number)])) as Look;
};
function cleanArms(v: unknown, classId: ClassId): Record<Slot, BaseId> | null {
  const raw = (typeof v === 'object' && v !== null ? v : {}) as Record<Slot, unknown>;
  const good = (slot: Slot) => {
    const id = raw[slot] as BaseId;
    return typeof id === 'string' && Object.hasOwn(BASES, id) && BASES[id].slot === slot && usable(id, classId);
  };
  return good('weapon') && good('offhand') ? { weapon: raw.weapon as BaseId, offhand: raw.offhand as BaseId } : null;
}

/** A new hero, put in the next slot. Null if the slots are full or there is no name. */
export function makeHero(all: Character[], { name, classId, look, arms }: { name: string; classId: ClassId; look: Look; arms?: Record<Slot, BaseId> }, id = `h${Math.random().toString(36).slice(2, 10)}`): Character | null {
  if (all.length >= MAX_HEROES || !cleanName(name) || !isClass(classId) || all.some((c) => keyOf(c) === id)) return null;
  const held = cleanArms(arms, classId);
  const hero: Character = { ...blank(classId), id, name: cleanName(name), look: cleanLook(look), ...(held ? { arms: held } : {}) };
  all.push(hero);
  return hero;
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
    return { ...(id ? { id } : {}), classId, xp, ...cleanBuild(classId, xp, c), ...(name ? { name } : {}), ...(id || c.look ? { look: cleanLook(c.look) } : {}), ...(arms ? { arms } : {}) };
  };
  const classic = CLASS_IDS.flatMap((classId) => {
    const [best] = list.filter((c) => !own(c) && c.classId === classId).sort((a, b) => count(b.xp) - count(a.xp));
    return best && count(best.xp) > 0 ? [clean(best)] : [];
  });
  const made = list.filter((c, i) => own(c) && list.findIndex((o) => own(o) === own(c)) === i).map(clean);
  return [...classic, ...made].slice(0, MAX_HEROES);
}
