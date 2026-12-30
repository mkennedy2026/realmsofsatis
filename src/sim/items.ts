/** Making items, and working out what someone is like with them in hand. Knows nothing of the world they are found in. */
import { BASES, RARITIES, RARITY_IDS, SWAY, TRAITS, TRAIT_IDS, USUAL, VARIES, WEIGHT_SWAY, choices, usable, type BaseId, type StatId, type TraitId } from './data/arms';
import { NO_SKILLS, abilityOf, smallOf } from './build';
import { CLASSES, type AttackDef, type ClassDef } from './data/classes';
import { FIRSTS, OWNERS, PLACES, SECONDS, TITLES, WORN } from './data/names';
import type { AbilityDef, SkillId, SmallId } from './data/skills';
import { MARKS, RAISES, SUITS, usualWorn, type Effect, type Mark, type MarkKind, type Worn } from './data/worn';
import { clamp, nextRandom } from './math';
import type { ClassId, Gear, Item, Rarity, Slot } from './types';

type Dice = { rng: number };
const pick = <T>(from: readonly T[], dice: Dice): T => from[Math.floor(nextRandom(dice) * from.length)];
const between = (low: number, high: number, dice: Dice): number => low + (high - low) * nextRandom(dice);
const round = (v: number, places: number): number => Number(v.toFixed(places));

/** An ordinary one, exactly as its make says. This is what a run begins with. */
export function plain(id: BaseId): Item {
  const { name, weight } = BASES[id];
  return { id: 0, base: id, rarity: 'common', name, weight, rolls: {}, traits: [] };
}

/** Whether it is only what anyone may set out with, and not something that was found. */
export const isPlain = (item: Item): boolean => !item.traits.length && !Object.keys(item.rolls).length;

function nameFor(id: BaseId, rarity: Rarity, dice: Dice): string {
  const { name, make } = BASES[id];
  if (rarity === 'common') return `${pick(WORN[make], dice)} ${name}`;
  if (rarity === 'uncommon') return nextRandom(dice) < 0.45 ? `${pick(OWNERS, dice)} ${name}` : `${name} ${pick(PLACES, dice)}`;
  const first = pick(FIRSTS, dice);
  // No "Wolffang".
  const second = pick(SECONDS[make].filter((s) => s[0] !== first.at(-1)), dice);
  return rarity === 'rare' ? first + second : `${first}${second}, ${pick(TITLES, dice)}`;
}

/** One of this make and rarity, unlike any other. */
export function forge(id: BaseId, rarity: Rarity, dice: Dice): Item {
  const { make, weight } = BASES[id];
  const { low, high, traits, from, to } = RARITIES[rarity];
  const name = nameFor(id, rarity, dice);
  const rolls: Item['rolls'] = {};
  for (const stat of VARIES[make]) rolls[stat] = round(1 + between(low, high, dice) * (SWAY[stat] ?? 1), 3);
  const left = TRAIT_IDS.filter((t) => TRAITS[t].on.includes(make));
  const chosen: Item['traits'] = [];
  for (let i = 0; i < traits; i++) {
    const [t] = left.splice(Math.floor(nextRandom(dice) * left.length), 1);
    const { least, most } = TRAITS[t];
    chosen.push({ id: t, value: Math.round(least + (most - least) * between(from, to, dice)) });
  }
  return { id: 0, base: id, rarity, name, weight: round(weight * (1 + between(-WEIGHT_SWAY, WEIGHT_SWAY, dice)), 1), rolls, traits: chosen };
}

/** luck: 0 is ordinary, and each point makes the better sorts likelier. */
export function rollRarity(luck: number, dice: Dice, least: Rarity = 'common'): Rarity {
  const from = RARITY_IDS.indexOf(least);
  const odds = RARITY_IDS.map((r, i) => (i < from ? 0 : RARITIES[r].odds * (1 + luck * i * 0.5)));
  let at = nextRandom(dice) * odds.reduce((a, b) => a + b);
  return RARITY_IDS.find((_, i) => (at -= odds[i]) < 0) ?? least;
}

/** Something that one of these classes can use. */
export function rollItem(users: readonly ClassId[], luck: number, dice: Dice, least?: Rarity): Item {
  const user = pick(users, dice);
  const slot: Slot = nextRandom(dice) < 0.55 ? 'weapon' : 'offhand';
  return forge(pick(choices(user, slot), dice), rollRarity(luck, dice, least), dice);
}

/**
 * An item from outside the game: a save, a shop, another player's machine. Returns a
 * copy with only what an item should have, or null if no forge could have made it.
 */
export function cleanItem(raw: unknown): Item | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const i = raw as Record<string, unknown>;
  if (typeof i.base !== 'string' || !Object.hasOwn(BASES, i.base) || typeof i.rarity !== 'string' || !Object.hasOwn(RARITIES, i.rarity)) return null;
  const def = BASES[i.base as BaseId];
  const { low, high, traits, from, to } = RARITIES[i.rarity as Rarity];
  if (typeof i.name !== 'string' || !i.name || i.name.length > 80) return null;
  const within = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && v >= a - 1e-9 && v <= b + 1e-9;
  if (!within(i.weight, round(def.weight * (1 - WEIGHT_SWAY), 1), round(def.weight * (1 + WEIGHT_SWAY), 1))) return null;
  if (typeof i.rolls !== 'object' || i.rolls === null || !Array.isArray(i.traits) || i.traits.length > traits) return null;
  const rolls: Item['rolls'] = {};
  for (const [stat, v] of Object.entries(i.rolls)) {
    const sway = SWAY[stat as StatId] ?? 1;
    // An ordinary one, neither better nor worse, is always allowed.
    if (!VARIES[def.make].includes(stat as StatId) || !(v === 1 || within(v, 1 + low * sway, 1 + high * sway))) return null;
    rolls[stat as StatId] = v;
  }
  const seen = new Set<string>();
  const kept: Item['traits'] = [];
  for (const t of i.traits as { id?: unknown; value?: unknown }[]) {
    if (typeof t?.id !== 'string' || !Object.hasOwn(TRAITS, t.id) || seen.has(t.id)) return null;
    const { least, most, on } = TRAITS[t.id as TraitId];
    const at = (k: number) => Math.round(least + (most - least) * k);
    if (!on.includes(def.make) || !within(t.value, at(from), at(to))) return null;
    seen.add(t.id);
    kept.push({ id: t.id as TraitId, value: t.value });
  }
  return { id: 0, base: def.id, rarity: i.rarity as Rarity, name: i.name, weight: i.weight, rolls, traits: kept };
}

/** What someone sets out with: the plain make of whatever they brought that makes sense for their class, and the usual for the rest. */
export function outfit(classId: ClassId, brought: Partial<Record<Slot, unknown>> = {}): Gear {
  const get = (slot: Slot): Item => {
    const item = cleanItem(brought[slot]);
    return plain(item && BASES[item.base].slot === slot && usable(item.base, classId) ? item.base : USUAL[classId][slot]);
  };
  // A warlock's other hand is for the book, whatever else there once was.
  return { weapon: get('weapon'), offhand: classId === 'warlock' ? plain('grimoire') : get('offhand') };
}

/** The same for the rest of it: a suit made for them, something to raise if they raise anything, and marks that could be. */
export function cleanWorn(classId: ClassId, raw: unknown): Worn {
  const usual = usualWorn(classId);
  if (typeof raw !== 'object' || raw === null) return usual;
  const { suit, raise, marks } = raw as Record<string, unknown>;
  const given = (typeof marks === 'object' && marks !== null ? marks : {}) as Record<string, unknown>;
  const kept: Worn['marks'] = {};
  for (const on of ['weapon', 'offhand', 'suit', 'raise'] as const) {
    const list = given[on];
    if (!Array.isArray(list) || (on === 'raise' && !usual.raise)) continue;
    const bad = list.findIndex((m) => m !== 0 && m !== 1);
    const good = list.slice(0, Math.min(2, bad < 0 ? 2 : bad)) as Mark[];
    if (good.length) kept[on] = good;
  }
  return {
    suit: typeof suit === 'string' && Object.hasOwn(SUITS, suit) && SUITS[suit as Worn['suit']].for === classId ? (suit as Worn['suit']) : usual.suit,
    ...(usual.raise ? { raise: typeof raise === 'string' && Object.hasOwn(RAISES, raise) ? (raise as Worn['raise']) : usual.raise } : {}),
    marks: kept,
  };
}

/** Everything that the suit and the marks do, one after another. */
function effectsOf(classId: ClassId, gear: Gear, { suit, marks }: Worn): Effect[] {
  const of = (kind: MarkKind, chosen: readonly Mark[] = []): Effect[] => chosen.map((m, rank) => MARKS[kind][rank][m]);
  const { make } = BASES[gear.offhand.base];
  return [
    SUITS[suit],
    ...of('weapon', marks.weapon),
    ...(make === 'shield' || make === 'focus' || make === 'quiver' ? of(make, marks.offhand) : []),
    ...of('suit', marks.suit),
    ...(classId === 'warlock' ? of('raise', marks.raise) : []),
  ];
}

/** A class with its hands full: the same numbers, after what is in them and what has been learned have had their say. */
export interface Kit extends ClassDef {
  weight: number;
  /** How strong a warlock's servants are, against ordinary. */
  command: number;
  /** 0 with the usual things in hand, less when lighter, more when heavier. */
  load: number;
  /** Multiplier on the stamina a blocked blow costs, and on damage taken. */
  guard: number;
  taken: number;
  /** Health for a kill. */
  leech: number;
  /** Extra damage, as a fraction, to the staggered, the unhurt, and captains and the armoured. */
  cruelty: number;
  ambush: number;
  bane: number;
  /** What the ability button does, if anything. */
  ability: AbilityDef | null;
}

/** How much one of `item` does of a thing, all told. */
export function statOf(item: Item, stat: StatId): number {
  if (stat === 'bore') return BASES[item.base].stats.bore ?? 0;
  return (BASES[item.base].stats[stat] ?? 1) * (item.rolls[stat] ?? 1);
}

const usualWeight = (id: ClassId): number => BASES[USUAL[id].weapon].weight + BASES[USUAL[id].offhand].weight;

/** Longer than this and a parry would be no feat at all. */
const LONGEST_PARRY = 0.36;

function assemble(classId: ClassId, gear: Gear, skills: readonly SkillId[], able: SkillId | null, worn: Worn): Kit {
  const { weapon, offhand } = gear;
  const cls = CLASSES[classId];
  const effects = effectsOf(classId, gear, worn);
  const both = (stat: StatId) => effects.reduce((product, e) => product * (e.stats?.[stat] ?? 1), statOf(weapon, stat) * statOf(offhand, stat));
  // What an item gives, what a skill gives and what is worn are added together here and counted once, so that none makes more of the others.
  const trait = (id: SmallId) =>
    [...weapon.traits, ...offhand.traits].reduce((sum, t) => sum + (t.id === id ? t.value : 0), smallOf(skills, id)) + effects.reduce((sum, e) => sum + (e.small?.[id] ?? 0), 0);
  const step = effects.reduce((product, e) => product * (e.step ?? 1), 1);
  const percent = (id: SmallId) => trait(id) / 100;
  const bore = 1 - (1 - statOf(weapon, 'bore')) * (1 - statOf(offhand, 'bore'));

  const weight = weapon.weight + offhand.weight;
  const usual = usualWeight(classId);
  const load = clamp((weight - usual) / usual, -0.7, 1.3);
  const walk = (1 - 0.15 * load) * (1 + percent('swift'));
  // What you swing tires you by its own weight, and a little by all the rest.
  const strikeCost = (weapon.weight / BASES[USUAL[classId].weapon].weight) ** 0.25 * (1 + 0.12 * load) * (1 - percent('thrift'));

  const pace = both('pace');
  const recall = both('recall') / (1 - percent('recall'));
  const blow = (a: AttackDef): AttackDef => ({
    ...a,
    windup: a.windup / pace,
    recovery: a.recovery / pace,
    damage: a.damage * both('might'),
    poise: a.poise * both('stagger') * (1 + percent('heft')),
    reach: a.reach * both('reach') * (1 + percent('range')),
    ...(bore ? { crush: 1 - (1 - (a.crush ?? 0)) * (1 - bore) } : {}),
  });
  const { roll, flask, skill } = cls;
  const answer = trait('answer');
  const attack = blow(cls.attack);
  const heavy = blow(cls.heavyAttack);
  if (heavy.blast && skills.includes('m_wide')) heavy.blast *= 1.2;
  if (skills.includes('p_wide')) heavy.reach *= 1.25;
  return {
    ...cls,
    weight,
    load,
    maxHp: cls.maxHp + trait('vigour'),
    maxStamina: cls.maxStamina + trait('wind'),
    staminaRegen: cls.staminaRegen * (1 - 0.2 * load) * (1 + percent('breath')),
    speed: cls.speed * walk,
    blockSpeed: cls.blockSpeed * walk,
    attack,
    heavyAttack: heavy,
    attackStamina: cls.attackStamina * strikeCost,
    heavyStamina: cls.heavyStamina * strikeCost,
    chargeTime: (cls.chargeTime / pace) * (1 - percent('quick')),
    // The moment in which nothing can touch you is the same for all. What weight adds is the time spent getting up.
    roll: { ...roll, speed: roll.speed * (1 - 0.14 * load) * (skills.includes('m_far') ? 1.2 : 1) * step, duration: roll.duration * (1 + 0.14 * load), stamina: roll.stamina * (1 + 0.4 * load) * (1 - percent('nimble')) },
    flask: { ...flask, heal: flask.heal * (1 + percent('balm')) },
    ...(skill && skill.chill ? { skill: { ...skill, reach: skill.reach * both('ward'), chill: skill.chill * both('cold') * (1 + percent('lasting')), rest: skill.rest / recall } } : skill ? { skill: { ...skill, rest: skill.rest / recall } } : {}),
    command: both('ward') * (1 + percent('bond')),
    ...(answer ? { parryHeal: (cls.parryHeal ?? 0) + answer } : {}),
    shieldArc: Math.min(cls.shieldArc * both('cover'), Math.PI * 1.3),
    parryWindow: Math.min(LONGEST_PARRY, cls.parryWindow * both('timing')),
    parryWindowHeavy: Math.min(LONGEST_PARRY, cls.parryWindowHeavy * both('timing')),
    guard: (1 / both('guard')) * (1 - percent('brace')),
    taken: 1 - percent('stout'),
    leech: trait('leech'),
    cruelty: percent('cruelty'),
    ambush: percent('ambush'),
    bane: percent('bane'),
    ability: abilityOf({ classId, gear, ability: able }, attack),
  };
}

/**
 * Asked for many times a tick, and neither items, a list of skills nor what is worn ever change once made,
 * so each lot of them is worked out once. The rest of who someone is goes in the last key.
 */
type Kits = Record<string, Kit>;
const known = new WeakMap<Item, WeakMap<Item, WeakMap<readonly SkillId[], WeakMap<Worn, Kits>>>>();
const USUALLY = Object.fromEntries((Object.keys(CLASSES) as ClassId[]).map((id) => [id, usualWorn(id)])) as Record<ClassId, Worn>;

export function kitOf(p: { classId: ClassId; gear: Gear; skills?: readonly SkillId[]; ability?: SkillId | null; worn?: Worn }): Kit {
  const { weapon, offhand } = p.gear;
  const { skills = NO_SKILLS, ability = null, worn = USUALLY[p.classId] } = p;
  let row = known.get(weapon);
  if (!row) known.set(weapon, (row = new WeakMap()));
  let lists = row.get(offhand);
  if (!lists) row.set(offhand, (lists = new WeakMap()));
  let suits = lists.get(skills);
  if (!suits) lists.set(skills, (suits = new WeakMap()));
  let kits = suits.get(worn);
  if (!kits) suits.set(worn, (kits = {}));
  return (kits[`${p.classId} ${ability}`] ??= assemble(p.classId, p.gear, skills, ability, worn));
}
