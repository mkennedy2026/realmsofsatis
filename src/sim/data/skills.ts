/**
 * Each class has three branches. Pick once at each tier of a branch, from its opener
 * to its ability and ultimately its capstone.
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
  small?: { stat: SmallId; each: number };
  ability?: AbilityDef;
}

const small = (name: string, stat: SmallId, each: number): Entry => ({ name, note: '', small: { stat, each } });
const knack = (name: string, note: string): Entry => ({ name, note });

const deg = Math.PI / 180;
/** An ability that strikes nobody by itself says only what differs from this. */
const NO_BLOW = { damage: 0, reach: 0, arc: 0, knockback: 0, poise: 0, blockCost: 0 };
const ability = (name: string, note: string, def: Partial<AbilityDef> & Pick<AbilityDef, 'kind' | 'pad' | 'stamina' | 'rest' | 'windup' | 'active' | 'recovery'>): Entry => ({ name, note, ability: { ...NO_BLOW, ...def } });

/** Original skill definitions in their save-code order. Do not reorder or add entries here. */
const LEGACY = {
  // Knight
  k_health: small('Hardy', 'vigour', 12),
  k_brace: small('Firm stance', 'brace', 10),
  k_tough: small('Thick mail', 'stout', 8),
  k_jar: knack('Jarring parry', 'A parry also staggers the next nearest foe.'),
  k_rush: ability('Shield rush', 'Run a few steps behind your shield. Whoever is in the way is staggered.', {
    kind: 'rush', pad: 'RUSH', stamina: 28, rest: 9, windup: 0.12, active: 0.34, recovery: 0.24, damage: 16, shape: 'charge', reach: 0.55, knockback: 9, poise: 150, pierce: true, dash: { speed: 10.5, from: 0.12, to: 0.46 },
  }),
  k_rise: knack('Quick recovery', 'When your guard is broken you are back on your feet in half the time.'),
  k_thrift: small('Easy swing', 'thrift', 8),
  k_quick: small('Quick hands', 'quick', 10),
  k_cruel: small('Finisher', 'cruelty', 10),
  k_riposte: knack('Answering blow', 'For two seconds after a parry, a heavy blow is ready in half the time.'),
  k_lunge: ability('Lunge', 'A long thrust that goes through armour.', {
    kind: 'thrust', pad: 'LUNGE', stamina: 26, rest: 8, windup: 0.2, active: 0.12, recovery: 0.34, damage: 52, reach: 2.3, arc: 44 * deg, knockback: 6, poise: 90, pierce: true, dash: { speed: 8, from: 0.14, to: 0.32 },
  }),
  k_third: knack('Long third cut', 'Every third quick cut reaches a third further.'),
  k_swift: small('Light feet', 'swift', 8),
  k_wind: small('Deep breath', 'wind', 10),
  k_nimble: small('Sure footing', 'nimble', 10),
  k_shoulder: knack('Shoulder to shoulder', 'With two or more foes near, you and companions beside you take 10% less damage.'),
  k_shout: ability('Rallying shout', 'You and every companion near get back 45 stamina at once.', { kind: 'shout', pad: 'RALLY', stamina: 0, rest: 20, windup: 0.25, active: 0.05, recovery: 0.35, reach: 8, gives: 45 }),
  k_challenge: knack('Challenge', 'Foes you strike turn on you, and your heavy blows stagger them a quarter sooner.'),

  // Paladin
  p_health: small('Hardy', 'vigour', 12),
  p_brace: small('Firm stance', 'brace', 10),
  p_tough: small('Thick plate', 'stout', 8),
  p_steady: knack('Steady after', 'For two and a half seconds after a parry you take 20% less damage.'),
  p_shelter: ability('Shelter', 'For four seconds you and companions beside you take 40% less damage.', { kind: 'shelter', pad: 'SHELTER', stamina: 30, rest: 24, windup: 0.3, active: 0.05, recovery: 0.3, reach: 4, lasts: 4 }),
  p_rebuke: knack('Rebuke', 'Foes whose blows you block lose their balance three times as fast.'),
  p_thrift: small('Easy swing', 'thrift', 8),
  p_heft: small('Heavy hand', 'heft', 10),
  p_bane: small('Plate breaker', 'bane', 10),
  p_ringing: knack('Ringing blow', 'Foes your heavy blows stagger stay so for longer.'),
  p_judge: ability('Judgement', 'Strike the ground some way ahead of you with light. It goes through armour.', {
    kind: 'judge', pad: 'JUDGE', stamina: 32, rest: 11, windup: 0.38, active: 0.08, recovery: 0.4, damage: 46, shape: 'slam', ahead: 3, reach: 1.7, knockback: 7, poise: 120, pierce: true,
  }),
  p_wide: knack('Wide ruin', 'Your heavy blow shakes a quarter more ground.'),
  p_balm: small('Healing hands', 'balm', 10),
  p_breath: small('Even breath', 'breath', 10),
  p_swift: small('Light feet', 'swift', 8),
  p_quiet: knack('Quiet mind', 'Ordinary blows no longer break off your prayer.'),
  p_hands: ability('Lay on hands', 'Give back 18% of full health to whoever near you is worst hurt, which may be you.', { kind: 'hands', pad: 'MEND', stamina: 35, rest: 38, windup: 0.4, active: 0.05, recovery: 0.3, reach: 5, gives: 0.18 }),
  p_linger: knack('Lingering prayer', 'For six seconds after you pray, everyone it reached goes on mending, 2 health a second.'),

  // Mage
  m_quick: small('Quick hands', 'quick', 10),
  m_thrift: small('Easy casting', 'thrift', 8),
  m_ambush: small('First flame', 'ambush', 10),
  m_wide: knack('Wide blast', 'Your ball of fire goes off a fifth wider.'),
  m_flame: ability('Sheet of flame', 'Throw fire over everyone close in front of you, and set them burning.', {
    kind: 'flame', pad: 'FLAME', stamina: 30, rest: 9, windup: 0.22, active: 0.06, recovery: 0.34, damage: 26, reach: 3.1, arc: 110 * deg, knockback: 5, poise: 50, pierce: true,
  }),
  m_wind: knack('Second wind', 'A ball of fire that catches two or more foes gives back 15 stamina.'),
  m_recall: small('Ready ward', 'recall', 10),
  m_lasting: small('Long winter', 'lasting', 10),
  m_health: small('Hardy', 'vigour', 8),
  m_numb: knack('Numb hands', 'Blows from chilled foes do 15% less to you.'),
  m_freeze: ability('Deep freeze', 'Foes close around you cannot move for a moment. Captains are only slowed.', { kind: 'freeze', pad: 'FREEZE', stamina: 34, rest: 16, windup: 0.26, active: 0.05, recovery: 0.32, damage: 6, reach: 3.4, arc: Math.PI * 2, lasts: 1.8 }),
  m_again: knack('Cold harvest', 'When a chilled foe dies, your ward is ready a second sooner.'),
  m_swift: small('Light feet', 'swift', 8),
  m_breath: small('Even breath', 'breath', 10),
  m_nimble: small('Easy step', 'nimble', 10),
  m_free: knack('Clean getaway', 'The first cast within two seconds of a step costs no stamina.'),
  m_stride: ability('Long step', 'Be somewhere else: a long way ahead, past anyone between.', { kind: 'step', pad: 'STRIDE', stamina: 24, rest: 10, windup: 0.06, active: 0.24, recovery: 0.1, dash: { speed: 25, from: 0.06, to: 0.3, safe: true } }),
  m_far: knack('Far step', 'Your ordinary step takes you a fifth further.'),

  // Archer
  a_quick: small('Quick draw', 'quick', 10),
  a_range: small('Far sight', 'range', 10),
  a_cruel: small('Finisher', 'cruelty', 10),
  a_steady: knack('Steady arm', 'Holding a full draw costs no stamina.'),
  a_rain: ability('Rain of arrows', 'Send arrows up, to come down for two seconds on a patch of floor ahead.', { kind: 'rain', pad: 'RAIN', stamina: 32, rest: 13, windup: 0.4, active: 0.05, recovery: 0.3, reach: 9, ahead: 5.5, blast: 2.1, lasts: 2.1 }),
  a_long: knack('Long shot', 'Arrows do 15% more to foes seven metres away or further.'),
  a_swift: small('Light feet', 'swift', 8),
  a_wind: small('Deep breath', 'wind', 10),
  a_nimble: small('Sure footing', 'nimble', 10),
  a_run: knack('Loose on the run', 'Shooting slows you much less.'),
  a_spring: ability('Spring back', 'Leap backwards out of reach and loose an arrow as you go.', {
    kind: 'spring', pad: 'SPRING', stamina: 24, rest: 9, windup: 0.08, active: 0.26, recovery: 0.14, damage: 26, ranged: 19, reach: 13, knockback: 4, poise: 40, dash: { speed: 13, from: 0.02, to: 0.32, back: true, safe: true },
  }),
  a_slip: knack('Slip away', 'For two seconds after a kill you run 20% faster.'),
  a_recall: small('Ready boot', 'recall', 10),
  a_balm: small('Field dressing', 'balm', 10),
  a_tough: small('Hard leather', 'stout', 8),
  a_boot: knack('Boot and bow', 'The first shot within two seconds of a kick that lands does 30% more.'),
  a_snare: ability('Snare', 'Set iron jaws at your feet. The first foe to tread there is held fast.', { kind: 'snare', pad: 'SNARE', stamina: 22, rest: 14, windup: 0.3, active: 0.05, recovery: 0.25, damage: 22, blast: 0.6, lasts: 25 }),
  a_reel: knack('Off balance', 'Foes your kick staggers stay so for half a second longer.'),

  // Warlock
  w_bond: small('Strong bones', 'bond', 10),
  w_recall: small('Ready grave', 'recall', 10),
  w_health: small('Hardy', 'vigour', 8),
  w_burst: knack('Parting gift', 'When one of your dead falls, its bones fly out and hurt foes close by.'),
  w_frenzy: ability('Frenzy', 'For six seconds your dead move faster and strike nearly twice as often. Raises one if you have none.', { kind: 'frenzy', pad: 'FRENZY', stamina: 28, rest: 20, windup: 0.3, active: 0.05, recovery: 0.3, lasts: 6 }),
  w_loyal: knack('Loyal dead', 'While one of your dead stands near, you take 15% less damage.'),
  w_thrift: small('Easy casting', 'thrift', 8),
  w_quick: small('Quick hands', 'quick', 10),
  w_wind: small('Deep breath', 'wind', 10),
  w_deep: knack('Deep draught', 'A full shadow bolt gives back a third more of what it drinks.'),
  w_harvest: ability('Harvest', 'Draw life out of every foe close around you: 4 health for each, up to 16.', { kind: 'harvest', pad: 'HARVEST', stamina: 32, rest: 14, windup: 0.32, active: 0.05, recovery: 0.34, damage: 16, reach: 3.5, arc: Math.PI * 2, gives: 4 }),
  w_weak: knack('Weakness', 'Foes struck by a full shadow bolt do 15% less damage for five seconds.'),
  w_swift: small('Light feet', 'swift', 8),
  w_nimble: small('Easy step', 'nimble', 10),
  w_tough: small('Grave cloth', 'stout', 8),
  w_last: knack('Last resort', 'Below a third of your health, a step costs half as much.'),
  w_dread: ability('Dread', 'Foes close around you run from you for two and a half seconds. Captains do not.', { kind: 'dread', pad: 'DREAD', stamina: 30, rest: 18, windup: 0.28, active: 0.05, recovery: 0.3, reach: 4.5, arc: Math.PI * 2, lasts: 2.5 }),
  w_tithe: knack('Tithe', 'Every foe your dead bring down mends you by 4.'),
} satisfies Record<string, Entry>;

/** Append-only within each class: these follow the legacy entries in save codes. */
const CAPSTONES = {
  k_unbroken: knack('Unbroken', 'Once a room, a killing blow leaves you standing.'),
  k_iron_wall: knack('Iron wall', 'Blocking covers companions behind you.'),
  k_executioner: knack('Executioner', 'Heavy blows finish badly wounded foes.'),
  k_whirlwind: knack('Whirlwind', 'Full heavy blows strike all around you.'),
  k_warlord: knack('Warlord', 'Your shout also strengthens the party.'),
  k_juggernaut: knack('Juggernaut', 'Rushing knocks every foe flat.'),
  p_aegis: knack('Aegis', 'A parry shields the whole party.'),
  p_retribution: knack('Retribution', 'Blocked harm is dealt back.'),
  p_earthbreaker: knack('Earthbreaker', 'Heavy blows leave a shockwave.'),
  p_sunmace: knack('Sunmace', 'Every strike burns.'),
  p_miracle: knack('Miracle', 'Your prayer can raise the fallen.'),
  p_sanctuary: knack('Sanctuary', 'Prayer leaves healing ground.'),
  m_meteor: knack('Meteor', 'A full charge falls from above.'),
  m_wildfire: knack('Wildfire', 'Burning spreads between foes.'),
  m_deep_winter: knack('Deep winter', 'Frozen foes shatter.'),
  m_ice_armour: knack('Ice armour', 'Your ward also protects you.'),
  m_blink_twice: knack('Blink twice', 'Two steps before resting.'),
  m_far_sight: knack('Far sight', 'Far hits do much more.'),
  a_heartseeker: knack('Heartseeker', 'Full draws pierce everything.'),
  a_volley: knack('Volley', 'Full draws loose three arrows.'),
  a_ghost: knack('Ghost', 'Stepping leaves a decoy.'),
  a_windrunner: knack('Windrunner', 'Moving builds damage.'),
  a_trapper: knack('Trapper', 'Kicks leave snares.'),
  a_point_blank: knack('Point blank', 'Close shots stagger.'),
  w_army: knack('Army', 'One more servant at your side.'),
  w_champion: knack('Champion', 'One servant becomes a giant.'),
  w_soul_drinker: knack('Soul drinker', 'Bolts heal the whole party.'),
  w_black_sun: knack('Black sun', 'Full bolts burst.'),
  w_terror: knack('Terror', 'Weakened foes flee.'),
  w_doom: knack('Doom', 'Cursed foes die in a blast.'),
} satisfies Record<string, Entry>;

const ENTRIES = { ...LEGACY, ...CAPSTONES };
export type CapstoneId = keyof typeof CAPSTONES;
export const CAPSTONE_IDS: readonly CapstoneId[] = Object.keys(CAPSTONES) as CapstoneId[];
export type SkillId = keyof typeof ENTRIES;
export interface SkillEntry extends Entry {
  id: SkillId;
  classId: ClassId;
  branch: number;
  /** Zero-based tier within the branch. */
  needs: number;
  ranks: number;
}

export const SKILLS_PER_BRANCH = 8;
/** Legacy export for consumers that slice the contiguous branches. */
export const SIX = SKILLS_PER_BRANCH;
export const BRANCHES: Record<ClassId, readonly [string, string, string]> = {
  knight: ['Bulwark', 'Blade', 'Vanguard'],
  paladin: ['Shield', 'Mace', 'Prayer'],
  mage: ['Fire', 'Cold', 'Distance'],
  archer: ['Bow', 'Feet', 'Close quarters'],
  warlock: ['The dead', 'Shadow', 'Dread'],
};

type PickTwo = readonly [SkillId, SkillId];
type BranchTiers = readonly [PickTwo, PickTwo, readonly [SkillId], readonly [SkillId], readonly [CapstoneId, CapstoneId]];

/** Branches and tiers follow the approved pitch, including the order of alternatives. */
export const SKILL_TIERS: Record<ClassId, readonly [BranchTiers, BranchTiers, BranchTiers]> = {
  knight: [
    [['k_health', 'k_brace'], ['k_jar', 'k_tough'], ['k_rush'], ['k_rise'], ['k_unbroken', 'k_iron_wall']],
    [['k_thrift', 'k_quick'], ['k_riposte', 'k_cruel'], ['k_lunge'], ['k_third'], ['k_executioner', 'k_whirlwind']],
    [['k_swift', 'k_wind'], ['k_shoulder', 'k_nimble'], ['k_shout'], ['k_challenge'], ['k_warlord', 'k_juggernaut']],
  ],
  paladin: [
    [['p_health', 'p_brace'], ['p_steady', 'p_tough'], ['p_shelter'], ['p_rebuke'], ['p_aegis', 'p_retribution']],
    [['p_thrift', 'p_heft'], ['p_ringing', 'p_bane'], ['p_judge'], ['p_wide'], ['p_earthbreaker', 'p_sunmace']],
    [['p_balm', 'p_breath'], ['p_quiet', 'p_swift'], ['p_hands'], ['p_linger'], ['p_miracle', 'p_sanctuary']],
  ],
  mage: [
    [['m_quick', 'm_thrift'], ['m_wide', 'm_ambush'], ['m_flame'], ['m_wind'], ['m_meteor', 'm_wildfire']],
    [['m_recall', 'm_lasting'], ['m_numb', 'm_health'], ['m_freeze'], ['m_again'], ['m_deep_winter', 'm_ice_armour']],
    [['m_swift', 'm_breath'], ['m_free', 'm_nimble'], ['m_stride'], ['m_far'], ['m_blink_twice', 'm_far_sight']],
  ],
  archer: [
    [['a_quick', 'a_range'], ['a_steady', 'a_cruel'], ['a_rain'], ['a_long'], ['a_heartseeker', 'a_volley']],
    [['a_swift', 'a_wind'], ['a_run', 'a_nimble'], ['a_spring'], ['a_slip'], ['a_ghost', 'a_windrunner']],
    [['a_recall', 'a_balm'], ['a_boot', 'a_tough'], ['a_snare'], ['a_reel'], ['a_trapper', 'a_point_blank']],
  ],
  warlock: [
    [['w_bond', 'w_recall'], ['w_burst', 'w_health'], ['w_frenzy'], ['w_loyal'], ['w_army', 'w_champion']],
    [['w_thrift', 'w_quick'], ['w_deep', 'w_wind'], ['w_harvest'], ['w_weak'], ['w_soul_drinker', 'w_black_sun']],
    [['w_swift', 'w_nimble'], ['w_last', 'w_tough'], ['w_dread'], ['w_tithe'], ['w_terror', 'w_doom']],
  ],
};

const ORDER: readonly ClassId[] = ['knight', 'paladin', 'mage', 'archer', 'warlock'];
export const SKILL_IDS = Object.keys(ENTRIES) as SkillId[];
export const SKILLS = Object.fromEntries(
  ORDER.flatMap((classId) => SKILL_TIERS[classId].flatMap((tiers, branch) =>
    tiers.flatMap((ids, needs) => ids.map((id) => [id, { ...ENTRIES[id], id, classId, branch, needs, ranks: 1 }])))),
) as Record<SkillId, SkillEntry>;

const LISTS = Object.fromEntries(ORDER.map((c) => [c, SKILL_TIERS[c].flat(2)])) as Record<ClassId, SkillId[]>;
/** All of a class's skills, grouped by branch in ascending tier order. */
export const skillsFor = (classId: ClassId): readonly SkillId[] => LISTS[classId];

const CODE_LISTS = Object.fromEntries(ORDER.map((c) => [c, SKILL_IDS.filter((id) => SKILLS[id].classId === c)])) as Record<ClassId, SkillId[]>;
/** Save-code positions are independent of the displayed tier order. */
export const skillCodeOrder = (classId: ClassId): readonly SkillId[] => CODE_LISTS[classId];

/** What the single rank does, in words. The second argument remains for existing callers. */
export function skillNote(id: SkillId, _rank = 1): string {
  const { small, note, classId } = SKILLS[id];
  if (!small) return note;
  const say = Object.hasOwn(TRAITS, small.stat) ? TRAITS[small.stat as TraitId].text : SMALL_NOTES[small.stat as Exclude<SmallId, TraitId>];
  const called: Partial<Record<ClassId, string>> = { mage: 'Your ward', archer: 'Your kick', warlock: 'Raising the dead' };
  return `${say(small.each).replace('{skill}', called[classId] ?? '')}.`;
}
