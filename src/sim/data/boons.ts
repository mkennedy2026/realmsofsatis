/**
 * What changes the way someone fights, until the run ends.
 *
 * Gifts are small and plain: chests hold them. Powers are won in the harder fights, and
 * each hangs on something you already do: a blow, a heavy blow, a parry (or a skill), a
 * dodge, a kill. They come in four families that feed one another, and a pair needs both
 * of its families before it is ever offered.
 */
import type { ClassId } from '../types';

export type Family = 'fire' | 'cold' | 'blood' | 'storm';
export const FAMILIES: Record<Family, string> = { fire: 'Fire', cold: 'Cold', blood: 'Blood', storm: 'Storm' };

export type GiftId = 'heart' | 'lungs' | 'edge' | 'timing' | 'flask' | 'brew' | 'boots' | 'plate' | 'leech' | 'riposte';
export type PowerId =
  | 'pitch' | 'scorch' | 'backdraft' | 'cinders' | 'pyre'
  | 'bite' | 'hardfrost' | 'blackice' | 'coldwake' | 'shatter'
  | 'wounds' | 'butcher' | 'bloodprice' | 'roused' | 'fury'
  | 'third' | 'thunderhead' | 'answer' | 'quick' | 'gathering'
  | 'quench' | 'boil' | 'wildfire' | 'brittle' | 'frostbite' | 'conduit'
  | 'wave' | 'whirl' | 'relentless'
  | 'hallow' | 'wrath' | 'iron'
  | 'embers' | 'parting' | 'hungry'
  | 'ricochet' | 'firstblood' | 'volley'
  | 'legion' | 'gravebound' | 'siphon';
export type BoonId = GiftId | PowerId;

export interface BoonDef {
  id: BoonId;
  name: string;
  note: string;
  /** For classes that have a skill where others have a shield, if it reads differently for them. */
  skilled?: string;
  kind: 'gift' | 'power';
  family?: Family;
  /** Offered only to someone who already has a power of each. */
  pair?: readonly [Family, Family];
  /** Belongs to one class. */
  only?: ClassId;
}

const gift = (id: GiftId, name: string, note: string): BoonDef => ({ id, name, note, kind: 'gift' });
const power = (family: Family, id: PowerId, name: string, note: string, skilled?: string): BoonDef => ({ id, name, note, kind: 'power', family, ...(skilled ? { skilled } : {}) });
const pair = (a: Family, b: Family, id: PowerId, name: string, note: string): BoonDef => ({ id, name, note, kind: 'power', pair: [a, b] });
const own = (only: ClassId, id: PowerId, name: string, note: string): BoonDef => ({ id, name, note, kind: 'power', only });

const LIST: BoonDef[] = [
  // The ones that change a number once do so in loot.ts; the rest are read where they matter.
  gift('heart', 'Oxheart', '20 more health.'),
  gift('lungs', "Diver's Lungs", '20 more stamina.'),
  gift('edge', 'Whetted Edge', 'Everything you strike with does 10% more damage.'),
  gift('timing', 'Steady Hand', 'Parrying is a little easier to time.'),
  gift('flask', 'Spare Flask', 'Carry one more flask, or prayer, and have one now.'),
  gift('brew', 'Strong Rum', 'Flasks and prayers heal 25% more.'),
  gift('boots', "Deckhand's Boots", 'Getting out of the way costs less stamina.'),
  gift('plate', 'Riveted Plate', 'You take 8% less damage.'),
  gift('leech', 'Blood Tithe', 'Every kill gives back 3 health.'),
  gift('riposte', 'Riposte', 'Staggered foes take 25% more damage.'),

  power('fire', 'pitch', 'Pitch and Flame', 'Your ordinary blows set foes alight.'),
  power('fire', 'scorch', 'Scorched Earth', 'Heavy blows leave the ground burning where they land.'),
  power('fire', 'backdraft', 'Backdraft', 'A parry throws a ring of fire out around you.', 'Your ward, kick or raising throws a ring of fire out around you.'),
  power('fire', 'cinders', 'Trail of Cinders', 'You leave fire behind you when you dodge.'),
  power('fire', 'pyre', 'Pyre', 'Foes you kill burst into flame, and set light to those beside them.'),

  power('cold', 'bite', "Winter's Bite", 'Your ordinary blows chill, and the chilled do everything at half speed.'),
  power('cold', 'hardfrost', 'Hard Frost', 'Heavy blows chill everyone near whoever they hit.'),
  power('cold', 'blackice', 'Black Ice', 'A parry leaves the ground around you frozen, and it chills whoever crosses it.', 'Your ward, kick or raising leaves the ground around you frozen, and it chills whoever crosses it.'),
  power('cold', 'coldwake', 'Cold Wake', 'When you dodge, everyone you leave behind is chilled.'),
  power('cold', 'shatter', 'Shatter', 'Foes you kill break apart, and the shards cut and chill those beside them.'),

  power('blood', 'wounds', 'Open Wounds', 'Your ordinary blows leave wounds that bleed, up to three at once.'),
  power('blood', 'butcher', "Butcher's Stroke", 'Heavy blows open two wounds, and do 6 more damage for each wound already there.'),
  power('blood', 'bloodprice', 'Blood Price', 'A parry gives you back 5 health.', 'Your ward, kick or raising gives you back 2 health for each foe it strikes.'),
  power('blood', 'roused', 'Roused', 'The first blow you land after a dodge does 35% more damage.'),
  power('blood', 'fury', 'Fury', 'For three seconds after a kill you are faster, and strike 15% harder.'),

  power('storm', 'third', 'Third Stroke', 'Every third ordinary blow you land looses lightning that jumps to one more foe.'),
  power('storm', 'thunderhead', 'Thunderhead', 'Heavy blows call lightning down on whoever they hit, and those beside them.'),
  power('storm', 'answer', 'Thunderous Answer', 'A parry sends lightning through the one who struck at you and one more.', 'Your ward, kick or raising sends lightning through the nearest foe and one more.'),
  power('storm', 'quick', 'Quick as Lightning', 'As you come out of a dodge, lightning strikes the nearest foe.'),
  power('storm', 'gathering', 'Gathering Storm', 'A kill gives back 18 stamina, and lightning goes looking for the next foe.'),

  pair('fire', 'cold', 'quench', 'Quenching', 'Fire and frost on the same foe burst into scalding steam.'),
  pair('fire', 'blood', 'boil', 'Boiling Blood', 'Burns and wounds both hurt twice as much on a foe who has both.'),
  pair('fire', 'storm', 'wildfire', 'Wildfire', 'Your lightning sets whoever it strikes alight.'),
  pair('cold', 'storm', 'brittle', 'Brittle', 'Your lightning does twice the damage to the chilled, and staggers them.'),
  pair('cold', 'blood', 'frostbite', 'Frostbite', 'You strike the chilled 15% harder, and every such blow opens a wound.'),
  pair('blood', 'storm', 'conduit', 'Red Conduit', 'Your lightning also jumps to every bleeding foe near it, and gives you back 2 health for each foe it strikes.'),

  own('knight', 'wave', 'Cutting Wind', 'A parry sends a cutting wave out ahead of you, through everyone in its way.'),
  own('knight', 'whirl', 'Full Circle', 'Your heavy blow goes all the way round you.'),
  own('knight', 'relentless', 'Relentless', 'Every third ordinary blow you land does 60% more damage.'),
  own('paladin', 'hallow', 'Hallowed Ground', 'When your smite strikes a foe, it leaves holy ground that mends you and burns foes.'),
  own('paladin', 'wrath', 'Wrath', 'Your prayer also strikes every foe near you.'),
  own('paladin', 'iron', 'Iron Answer', 'Whoever strikes your shield takes 8 damage, and blocking costs a third less stamina.'),
  own('mage', 'embers', 'Three Embers', 'You throw three small embers at a time, in a fan.'),
  own('mage', 'parting', 'Parting Gift', 'You leave a blast behind where you stepped from.'),
  own('mage', 'hungry', 'Hungry Flame', 'Your embers and fireballs bend towards foes.'),
  own('warlock', 'legion', 'Legion', 'You can hold one more servant.'),
  own('warlock', 'gravebound', 'Grave Bond', 'Your servants have half again as much health, and hit harder.'),
  own('warlock', 'siphon', 'Siphon', 'Every shadow bolt that wounds gives you back 2 health.'),
  own('archer', 'ricochet', 'Ricochet', 'Your ordinary arrows go on from the first foe they hit to one more.'),
  own('archer', 'firstblood', 'First Blood', 'A full draw does half as much again to a foe who has not been hurt yet.'),
  own('archer', 'volley', 'Volley', 'The first shot after a roll looses three arrows.'),
];

export const BOONS = Object.fromEntries(LIST.map((b) => [b.id, b])) as Record<BoonId, BoonDef>;
export const BOON_IDS = LIST.map((b) => b.id);
export const GIFT_IDS = LIST.filter((b) => b.kind === 'gift').map((b) => b.id) as GiftId[];
export const POWER_IDS = LIST.filter((b) => b.kind === 'power').map((b) => b.id) as PowerId[];

/** What it does, in words that suit this class. */
export const boonNote = (id: BoonId, skilled: boolean): string => (skilled && BOONS[id].skilled) || BOONS[id].note;
