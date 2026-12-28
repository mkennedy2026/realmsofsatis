/** What the inventory page knows: what is held and carried, and what has been decided about it. No page, so it can be tested without one. */
import { BASES, RARITIES, type Make, TRAITS } from '../../sim/data/arms';
import { kitOf, type Kit } from '../../sim/items';
import type { ClassId, Gear, Item, Order, Slot } from '../../sim/types';

const SLOTS: readonly Slot[] = ['weapon', 'offhand'];

/** Changes made while the game waits. It hears of them all together, when the page closes. */
export class Pack {
  gear: Gear;
  bag: Item[];
  private readonly before: Gear;
  private readonly dropped: Item[] = [];

  constructor(
    readonly classId: ClassId,
    now: { gear: Gear; bag: readonly Item[] },
  ) {
    this.gear = this.before = now.gear;
    this.bag = [...now.bag];
  }

  holds(item: Item): boolean {
    return SLOTS.some((s) => this.gear[s] === item);
  }

  usable(item: Item): boolean {
    return BASES[item.base].for.includes(this.classId);
  }

  equip(item: Item): void {
    if (!this.bag.includes(item) || !this.usable(item)) return;
    const { slot } = BASES[item.base];
    this.bag = this.bag.map((i) => (i === item ? this.gear[slot] : i));
    this.gear = { ...this.gear, [slot]: item };
  }

  drop(item: Item): void {
    if (!this.bag.includes(item)) return;
    this.bag = this.bag.filter((i) => i !== item);
    this.dropped.push(item);
  }

  /** What to ask of the game: hands first, since what they let go of may be on its way to the floor. */
  orders(): Order[] {
    const changed = SLOTS.filter((s) => this.gear[s] !== this.before[s]).map((s): Order => ({ act: 'equip', item: this.gear[s].id }));
    return [...changed, ...this.dropped.map((i): Order => ({ act: 'drop', item: i.id }))];
  }
}

export interface Row {
  label: string;
  value: string;
  /** What is in your hands gives. */
  now: string;
  /** How far from what is in your hands now, or empty if it is the same. */
  change: string;
  better: -1 | 0 | 1;
}

interface Line {
  label: string;
  of(k: Kit): number;
  show(v: number): string;
  /** Less of it is better. */
  less?: boolean;
  /** Not worth a line when there is none of it either way. */
  rare?: boolean;
}
const whole = (v: number) => String(Math.round(v));
const tenth = (v: number) => v.toFixed(1);
const metres = (v: number) => `${v.toFixed(1)} m`;
const seconds = (v: number) => `${v.toFixed(2)} s`;
const percent = (v: number) => `${Math.round(v * 100)}%`;

const STRIKES: Line[] = [
  { label: 'Damage', of: (k) => k.attack.damage, show: whole },
  { label: 'Held blow', of: (k) => k.heavyAttack.damage, show: whole },
  { label: 'Blows a second', of: (k) => 1 / (k.attack.windup + k.attack.active + k.attack.recovery), show: (v) => v.toFixed(2) },
  { label: 'Armour ignored', of: (k) => k.attack.crush ?? 0, show: percent, rare: true },
];
const ARM: Line[] = [
  ...STRIKES,
  { label: 'Stagger', of: (k) => k.attack.poise, show: whole },
  { label: 'Reach', of: (k) => k.attack.reach, show: metres },
  { label: 'Stamina a blow', of: (k) => k.attackStamina, show: tenth, less: true },
];
const SHIELD: Line[] = [
  { label: 'Stamina to block', of: (k) => k.guard, show: percent, less: true },
  { label: 'Time to parry', of: (k) => k.parryWindow, show: seconds },
  { label: 'Cover', of: (k) => (k.shieldArc * 180) / Math.PI, show: (v) => `${Math.round(v)}°` },
];
const FOCUS: Line[] = [
  { label: 'Ring of cold', of: (k) => k.skill?.reach ?? 0, show: metres },
  { label: 'Slows for', of: (k) => k.skill?.chill ?? 0, show: seconds },
  { label: 'Ready again in', of: (k) => k.skill?.rest ?? 0, show: seconds, less: true },
];
/** A warlock's focus is for commanding the dead, not for cold. */
const COMMAND: Line[] = [
  { label: 'Servants\' strength', of: (k) => k.command, show: percent },
  { label: 'Ready again in', of: (k) => k.skill?.rest ?? 0, show: seconds, less: true },
];
const LINES: Record<Make, Line[]> = { blade: ARM, blunt: ARM, staff: ARM, bow: ARM, shield: SHIELD, focus: FOCUS, quiver: STRIKES };
/** What the weight of it does to you. */
const BODY: Line[] = [
  { label: 'Walking', of: (k) => k.speed, show: (v) => `${v.toFixed(2)} m/s` },
  { label: 'Stamina to dodge', of: (k) => k.roll.stamina, show: tenth, less: true },
  { label: 'Stamina regained', of: (k) => k.staminaRegen, show: (v) => `${v.toFixed(1)}/s` },
];

function row({ label, of, show, less, rare }: Line, mine: Kit, theirs: Kit): Row | null {
  const [now, then] = [of(mine), of(theirs)];
  if (rare && !now && !then) return null;
  // Only what can be seen counts as a difference.
  if (show(now) === show(then)) return { label, now: show(now), value: show(then), change: '', better: 0 };
  const up = then > now;
  return { label, now: show(now), value: show(then), change: `${up ? '+' : '−'}${show(Math.abs(then - now))}`, better: up === Boolean(less) ? -1 : 1 };
}

/** An item's numbers in your own hands, against what is in them now. */
export function compare(classId: ClassId, gear: Gear, item: Item): Row[] {
  const { slot, make } = BASES[item.base];
  const mine = kitOf({ classId, gear });
  const theirs = kitOf({ classId, gear: { ...gear, [slot]: item } });
  const weight = row({ label: 'Weight', of: (k) => k.weight, show: tenth, less: true }, mine, theirs)!;
  return [...(classId === 'warlock' && make === 'focus' ? COMMAND : LINES[make]).map((l) => row(l, mine, theirs)), { ...weight, now: tenth(gear[slot].weight), value: tenth(item.weight) }, ...BODY.map((l) => row(l, mine, theirs))].filter((r) => r !== null);
}

/** Such as "Rare shortsword". */
/** Everything a thing gives beyond its figures. */
export const abilities = (item: Item): string[] => item.traits.map((t) => TRAITS[t.id].text(t.value));
/** The same after a name, on one line: ". Every kill gives back 4 health. ..." */
export const gives = (item: Item): string => abilities(item).map((a) => `. ${a}`).join('');

export const kindOf = (item: Item): string => `${RARITIES[item.rarity].name} ${BASES[item.base].name.toLowerCase()}`;

/** The one line shown over something on the floor. */
export function glance(classId: ClassId, gear: Gear, item: Item): string {
  if (!BASES[item.base].for.includes(classId)) return `${kindOf(item)}${gives(item)}`;
  const rows = compare(classId, gear, item);
  const brief = [rows[0], rows.find((r) => r.label === 'Weight')!].map((r) => `${r.label.toLowerCase()} ${r.value}${r.change ? ` (${r.change})` : ''}`);
  return `${[kindOf(item), ...brief].join(', ')}${gives(item)}`;
}

/** How the whole load feels, in a word. */
export function burden({ load }: Kit): string {
  return load < -0.4 ? 'Very light' : load < -0.1 ? 'Light' : load <= 0.1 ? 'Steady' : load <= 0.5 ? 'Heavy' : 'Very heavy';
}

/** The same in numbers, against the class's usual load. Empty when that is what it is. */
export function burdenNote(kit: Kit, usual: Kit): string {
  const off = (a: number, b: number) => Math.round((a / b - 1) * 100);
  const parts = [
    { by: off(kit.speed, usual.speed), more: 'faster on your feet', less: 'slower on your feet' },
    { by: off(kit.roll.stamina, usual.roll.stamina), more: 'more stamina to dodge', less: 'less stamina to dodge' },
    { by: off(kit.staminaRegen, usual.staminaRegen), more: 'quicker to recover', less: 'slower to recover' },
  ];
  return parts.filter((p) => p.by).map((p) => `${Math.abs(p.by)}% ${p.by > 0 ? p.more : p.less}`).join(', ');
}
