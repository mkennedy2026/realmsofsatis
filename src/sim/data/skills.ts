/**
 * The skill trees. Each class has three branches of six skills: three small ones that move a number a
 * little and can be learned twice, two that change how a fight goes, and one ability with a button of
 * its own. Every skill there is, what it costs to reach and what every number in it comes to is in here.
 *
 * What a skill does beyond its numbers is looked up by its id: see player.ts and combat.ts for those
 * that bear on a movement or a blow, passives.ts for those that answer to something, and abilities.ts.
 */
import type { ClassId } from '../types';
import { TRAITS, type TraitId } from './arms';
import type { AttackDef } from './classes';

/** What small skills add to. Most are what an item can have too, and are added to it before either counts. */
export type SmallId = TraitId | 'quick' | 'brace' | 'recall' | 'heft' | 'bond' | 'range' | 'lasting';

const SMALL_NOTES: Record<Exclude<SmallId, TraitId>, (v: number) => string> = {
  quick: (v) => `Heavy blows are ready ${v}% sooner`,
  brace: (v) => `Blocking costs ${v}% less stamina`,
  recall: (v) => `{skill} is ready again ${v}% sooner`,
  heft: (v) => `Your blows knock foes off balance ${v}% sooner`,
  bond: (v) => `Your dead are ${v}% stronger and hardier`,
  range: (v) => `Your arrows fly ${v}% further`,
  lasting: (v) => `Your ward's cold lasts ${v}% longer`,
};

/** What kind of thing an ability is, which decides what happens when it goes off and how it looks. */
export type AbilityKind = 'rush' | 'thrust' | 'judge' | 'shout' | 'shelter' | 'hands' | 'flame' | 'freeze' | 'step' | 'rain' | 'spring' | 'snare' | 'frenzy' | 'harvest' | 'dread';

export interface AbilityDef extends AttackDef {
  kind: AbilityKind;
  /** The word on its touch button. */
  pad: string;
  stamina: number;
  /** Seconds before it can be used again. */
  rest: number;
  /** Carries whoever uses it along at this speed between two moments, backwards for some, and past all blows for others. */
  dash?: { speed: number; from: number; to: number; back?: boolean; safe?: boolean };
  /** Seconds that what it does goes on for. */
  lasts?: number;
  /** Health or stamina it gives: a fraction for `hands`, points for the rest. */
  gives?: number;
}

interface Entry {
  name: string;
  note: string;
  /** Points that must have gone into the branch before this one opens. */
  needs: number;
  ranks: number;
  small?: { stat: SmallId; each: number };
  ability?: AbilityDef;
}

const small = (name: string, stat: SmallId, each: number, needs = 0): Entry => ({ name, note: '', needs, ranks: 2, small: { stat, each } });
const knack = (name: string, needs: number, note: string): Entry => ({ name, note, needs, ranks: 1 });

const deg = Math.PI / 180;
/** An ability that strikes nobody by itself says only what differs from this. */
const NO_BLOW = { damage: 0, reach: 0, arc: 0, knockback: 0, poise: 0, blockCost: 0 };
const ability = (name: string, note: string, def: Partial<AbilityDef> & Pick<AbilityDef, 'kind' | 'pad' | 'stamina' | 'rest' | 'windup' | 'active' | 'recovery'>): Entry => ({ name, note, needs: 3, ranks: 1, ability: { ...NO_BLOW, ...def } });

/** Small ones first; then what opens at two points, the ability at three, and the last at five. */
const TREES = {
  // Knight
  k_health: small('Hardy', 'vigour', 6),
  k_brace: small('Firm stance', 'brace', 5),
  k_tough: small('Thick mail', 'stout', 4, 2),
  k_jar: knack('Jarring parry', 2, 'A parry also staggers the next nearest foe.'),
  k_rush: ability('Shield rush', 'Run a few steps behind your shield. Whoever is in the way is staggered.', {
    kind: 'rush', pad: 'RUSH', stamina: 28, rest: 9, windup: 0.12, active: 0.34, recovery: 0.24, damage: 16, shape: 'charge', reach: 0.55, knockback: 9, poise: 150, pierce: true, dash: { speed: 10.5, from: 0.12, to: 0.46 },
  }),
  k_rise: knack('Quick recovery', 5, 'When your guard is broken you are back on your feet in half the time.'),
  k_thrift: small('Easy swing', 'thrift', 4),
  k_quick: small('Quick hands', 'quick', 5),
  k_cruel: small('Finisher', 'cruelty', 5, 2),
  k_riposte: knack('Answering blow', 2, 'For two seconds after a parry, a heavy blow is ready in half the time.'),
  k_lunge: ability('Lunge', 'A long thrust that goes through armour.', {
    kind: 'thrust', pad: 'LUNGE', stamina: 26, rest: 8, windup: 0.2, active: 0.12, recovery: 0.34, damage: 52, reach: 2.3, arc: 44 * deg, knockback: 6, poise: 90, pierce: true, dash: { speed: 8, from: 0.14, to: 0.32 },
  }),
  k_third: knack('Long third cut', 5, 'Every third quick cut reaches a third further.'),
  k_swift: small('Light feet', 'swift', 4),
  k_wind: small('Deep breath', 'wind', 5),
  k_nimble: small('Sure footing', 'nimble', 5, 2),
  k_shoulder: knack('Shoulder to shoulder', 2, 'With two or more foes near, you and companions beside you take 10% less damage.'),
  k_shout: ability('Rallying shout', 'You and every companion near get back 45 stamina at once.', { kind: 'shout', pad: 'RALLY', stamina: 0, rest: 20, windup: 0.25, active: 0.05, recovery: 0.35, reach: 8, gives: 45 }),
  k_challenge: knack('Challenge', 5, 'Foes you strike turn on you, and your heavy blows stagger them a quarter sooner.'),

  // Paladin
  p_health: small('Hardy', 'vigour', 6),
  p_brace: small('Firm stance', 'brace', 5),
  p_tough: small('Thick plate', 'stout', 4, 2),
  p_steady: knack('Steady after', 2, 'For two and a half seconds after a parry you take 20% less damage.'),
  p_shelter: ability('Shelter', 'For four seconds you and companions beside you take 40% less damage.', { kind: 'shelter', pad: 'SHELTER', stamina: 30, rest: 24, windup: 0.3, active: 0.05, recovery: 0.3, reach: 4, lasts: 4 }),
  p_rebuke: knack('Rebuke', 5, 'Foes whose blows you block lose their balance three times as fast.'),
  p_thrift: small('Easy swing', 'thrift', 4),
  p_heft: small('Heavy hand', 'heft', 5),
  p_bane: small('Plate breaker', 'bane', 5, 2),
  p_ringing: knack('Ringing blow', 2, 'Foes your heavy blows stagger stay so for longer.'),
  p_judge: ability('Judgement', 'Strike the ground some way ahead of you with light. It goes through armour.', {
    kind: 'judge', pad: 'JUDGE', stamina: 32, rest: 11, windup: 0.38, active: 0.08, recovery: 0.4, damage: 46, shape: 'slam', ahead: 3, reach: 1.7, knockback: 7, poise: 120, pierce: true,
  }),
  p_wide: knack('Wide ruin', 5, 'Your heavy blow shakes a quarter more ground.'),
  p_balm: small('Healing hands', 'balm', 5),
  p_breath: small('Even breath', 'breath', 5),
  p_swift: small('Light feet', 'swift', 4, 2),
  p_quiet: knack('Quiet mind', 2, 'Ordinary blows no longer break off your prayer.'),
  p_hands: ability('Lay on hands', 'Give back 18% of full health to whoever near you is worst hurt, which may be you.', { kind: 'hands', pad: 'MEND', stamina: 35, rest: 38, windup: 0.4, active: 0.05, recovery: 0.3, reach: 5, gives: 0.18 }),
  p_linger: knack('Lingering prayer', 5, 'For six seconds after you pray, everyone it reached goes on mending, 2 health a second.'),

  // Mage
  m_quick: small('Quick hands', 'quick', 5),
  m_thrift: small('Easy casting', 'thrift', 4),
  m_ambush: small('First flame', 'ambush', 5, 2),
  m_wide: knack('Wide blast', 2, 'Your ball of fire goes off a fifth wider.'),
  m_flame: ability('Sheet of flame', 'Throw fire over everyone close in front of you, and set them burning.', {
    kind: 'flame', pad: 'FLAME', stamina: 30, rest: 9, windup: 0.22, active: 0.06, recovery: 0.34, damage: 26, reach: 3.1, arc: 110 * deg, knockback: 5, poise: 50, pierce: true,
  }),
  m_wind: knack('Second wind', 5, 'A ball of fire that catches two or more foes gives back 15 stamina.'),
  m_recall: small('Ready ward', 'recall', 5),
  m_lasting: small('Long winter', 'lasting', 5),
  m_health: small('Hardy', 'vigour', 4, 2),
  m_numb: knack('Numb hands', 2, 'Blows from chilled foes do 15% less to you.'),
  m_freeze: ability('Deep freeze', 'Foes close around you cannot move for a moment. Captains are only slowed.', { kind: 'freeze', pad: 'FREEZE', stamina: 34, rest: 16, windup: 0.26, active: 0.05, recovery: 0.32, damage: 6, reach: 3.4, arc: Math.PI * 2, lasts: 1.8 }),
  m_again: knack('Cold harvest', 5, 'When a chilled foe dies, your ward is ready a second sooner.'),
  m_swift: small('Light feet', 'swift', 4),
  m_breath: small('Even breath', 'breath', 5),
  m_nimble: small('Easy step', 'nimble', 5, 2),
  m_free: knack('Clean getaway', 2, 'The first cast within two seconds of a step costs no stamina.'),
  m_stride: ability('Long step', 'Be somewhere else: a long way ahead, past anyone between.', { kind: 'step', pad: 'STRIDE', stamina: 24, rest: 10, windup: 0.06, active: 0.24, recovery: 0.1, dash: { speed: 25, from: 0.06, to: 0.3, safe: true } }),
  m_far: knack('Far step', 5, 'Your ordinary step takes you a fifth further.'),

  // Archer
  a_quick: small('Quick draw', 'quick', 5),
  a_range: small('Far sight', 'range', 5),
  a_cruel: small('Finisher', 'cruelty', 5, 2),
  a_steady: knack('Steady arm', 2, 'Holding a full draw costs no stamina.'),
  a_rain: ability('Rain of arrows', 'Send arrows up, to come down for two seconds on a patch of floor ahead.', { kind: 'rain', pad: 'RAIN', stamina: 32, rest: 13, windup: 0.4, active: 0.05, recovery: 0.3, reach: 9, ahead: 5.5, blast: 2.1, lasts: 2.1 }),
  a_long: knack('Long shot', 5, 'Arrows do 15% more to foes seven metres away or further.'),
  a_swift: small('Light feet', 'swift', 4),
  a_wind: small('Deep breath', 'wind', 5),
  a_nimble: small('Sure footing', 'nimble', 5, 2),
  a_run: knack('Loose on the run', 2, 'Shooting slows you much less.'),
  a_spring: ability('Spring back', 'Leap backwards out of reach and loose an arrow as you go.', {
    kind: 'spring', pad: 'SPRING', stamina: 24, rest: 9, windup: 0.08, active: 0.26, recovery: 0.14, damage: 26, ranged: 19, reach: 13, knockback: 4, poise: 40, dash: { speed: 13, from: 0.02, to: 0.32, back: true, safe: true },
  }),
  a_slip: knack('Slip away', 5, 'For two seconds after a kill you run 20% faster.'),
  a_recall: small('Ready boot', 'recall', 5),
  a_balm: small('Field dressing', 'balm', 5),
  a_tough: small('Hard leather', 'stout', 4, 2),
  a_boot: knack('Boot and bow', 2, 'The first shot within two seconds of a kick that lands does 30% more.'),
  a_snare: ability('Snare', 'Set iron jaws at your feet. The first foe to tread there is held fast.', { kind: 'snare', pad: 'SNARE', stamina: 22, rest: 14, windup: 0.3, active: 0.05, recovery: 0.25, damage: 22, blast: 0.6, lasts: 25 }),
  a_reel: knack('Off balance', 5, 'Foes your kick staggers stay so for half a second longer.'),

  // Warlock
  w_bond: small('Strong bones', 'bond', 5),
  w_recall: small('Ready grave', 'recall', 5),
  w_health: small('Hardy', 'vigour', 4, 2),
  w_burst: knack('Parting gift', 2, 'When one of your dead falls, its bones fly out and hurt foes close by.'),
  w_frenzy: ability('Frenzy', 'For six seconds your dead move faster and strike nearly twice as often. Raises one if you have none.', { kind: 'frenzy', pad: 'FRENZY', stamina: 28, rest: 20, windup: 0.3, active: 0.05, recovery: 0.3, lasts: 6 }),
  w_loyal: knack('Loyal dead', 5, 'While one of your dead stands near, you take 15% less damage.'),
  w_thrift: small('Easy casting', 'thrift', 4),
  w_quick: small('Quick hands', 'quick', 5),
  w_wind: small('Deep breath', 'wind', 5, 2),
  w_deep: knack('Deep draught', 2, 'A full shadow bolt gives back a third more of what it drinks.'),
  w_harvest: ability('Harvest', 'Draw life out of every foe close around you: 4 health for each, up to 16.', { kind: 'harvest', pad: 'HARVEST', stamina: 32, rest: 14, windup: 0.32, active: 0.05, recovery: 0.34, damage: 16, reach: 3.5, arc: Math.PI * 2, gives: 4 }),
  w_weak: knack('Weakness', 5, 'Foes struck by a full shadow bolt do 15% less damage for five seconds.'),
  w_swift: small('Light feet', 'swift', 4),
  w_nimble: small('Easy step', 'nimble', 5),
  w_tough: small('Grave cloth', 'stout', 4, 2),
  w_last: knack('Last resort', 2, 'Below a third of your health, a step costs half as much.'),
  w_dread: ability('Dread', 'Foes close around you run from you for two and a half seconds. Captains do not.', { kind: 'dread', pad: 'DREAD', stamina: 30, rest: 18, windup: 0.28, active: 0.05, recovery: 0.3, reach: 4.5, arc: Math.PI * 2, lasts: 2.5 }),
  w_tithe: knack('Tithe', 5, 'Every foe your dead bring down mends you by 4.'),
} satisfies Record<string, Entry>;

export type SkillId = keyof typeof TREES;
export interface SkillEntry extends Entry {
  id: SkillId;
  classId: ClassId;
  branch: number;
}

/** Skills to a branch, and branches to a class. */
export const SIX = 6;
export const BRANCHES: Record<ClassId, readonly [string, string, string]> = {
  knight: ['Bulwark', 'Blade', 'Vanguard'],
  paladin: ['Shield', 'Mace', 'Prayer'],
  mage: ['Fire', 'Cold', 'Distance'],
  archer: ['Bow', 'Feet', 'Close quarters'],
  warlock: ['The dead', 'Shadow', 'Dread'],
};

/** The classes in the order their skills are written above. */
const ORDER: readonly ClassId[] = ['knight', 'paladin', 'mage', 'archer', 'warlock'];
export const SKILL_IDS = Object.keys(TREES) as SkillId[];
export const SKILLS = Object.fromEntries(
  SKILL_IDS.map((id, i) => [id, { ...(TREES[id] as Entry), id, classId: ORDER[Math.floor(i / (3 * SIX))], branch: Math.floor(i / SIX) % 3 }]),
) as Record<SkillId, SkillEntry>;

const LISTS = Object.fromEntries(ORDER.map((c) => [c, SKILL_IDS.filter((id) => SKILLS[id].classId === c)])) as Record<ClassId, SkillId[]>;
/** All of a class's skills. Save codes go by the place each has in here, so that must never change: put new ones after the rest. */
export const skillsFor = (classId: ClassId): readonly SkillId[] => LISTS[classId];

/** What a skill does, in words. rank: how many times it has been learned; for one that has not been, what the first would do. */
export function skillNote(id: SkillId, rank = 1): string {
  const { small, note, classId } = SKILLS[id];
  if (!small) return note;
  const v = small.each * Math.max(1, rank);
  const say = Object.hasOwn(TRAITS, small.stat) ? TRAITS[small.stat as TraitId].text : SMALL_NOTES[small.stat as Exclude<SmallId, TraitId>];
  const called: Partial<Record<ClassId, string>> = { mage: 'Your ward', archer: 'Your kick', warlock: 'Raising the dead' };
  return `${say(v).replace('{skill}', called[classId] ?? '')}.`;
}
