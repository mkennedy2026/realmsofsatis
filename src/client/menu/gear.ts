import { heldBy, keyOf, useOf, wornOf, type Character, type Wear } from '../../meta/characters';
import { has, priceOf, refusal, type Profile, type Unlock } from '../../meta/profile';
import { BASES, choices, type BaseId } from '../../sim/data/arms';
import { MARKS, RAISES, RAISE_IDS, RANK_AT, SUITS, rankAt, suitsFor, type Mark, type MarkKind, type Worn, type WornId } from '../../sim/data/worn';
import type { ClassId, PlayerState, Slot } from '../../sim/types';
import { el } from './el';
import { armArt, icon, picture, type Dress } from './stand';

export type GearMark = { id: WornId; rank: 2 | 3; pick: Mark };
export interface GearActions {
  wear(hero: string, choice: Wear, purchase?: Unlock): void;
  mark(hero: string, choice: GearMark): void;
}

interface Make { id: WornId; name: string; note: string; choice: Wear; unlock: Unlock }
interface Column { title: string; kind: MarkKind; slot: keyof Worn['marks']; chosen: Make; makes: Make[] }

function columns(classId: ClassId, arms: ReturnType<typeof heldBy>, worn: Worn): Column[] {
  const column = (title: string, kind: MarkKind, slot: Column['slot'], id: WornId, makes: Make[]): Column => ({ title, kind, slot, chosen: makes.find((m) => m.id === id)!, makes });
  const hand = (title: string, kind: MarkKind, slot: Slot) => column(title, kind, slot, arms[slot], choices(classId, slot).map((id) => ({ ...BASES[id], choice: { [slot]: id }, unlock: `arm:${id}` })));
  const weapon = classId === 'archer' ? 'Bow' : classId === 'mage' || classId === 'warlock' ? 'Staff' : 'Weapon';
  const offhand = classId === 'archer' ? 'quiver' : classId === 'mage' ? 'focus' : 'shield';
  return [
    column('Suit', 'suit', 'suit', worn.suit, suitsFor(classId).map((id) => ({ ...SUITS[id], choice: { suit: id }, unlock: `suit:${id}` }))),
    hand(weapon, 'weapon', 'weapon'),
    worn.raise ? column('What you raise', 'raise', 'raise', worn.raise, RAISE_IDS.map((id) => ({ ...RAISES[id], choice: { raise: id }, unlock: `raise:${id}` })))
      : hand(offhand === 'quiver' ? 'Quiver' : offhand === 'focus' ? 'Focus' : 'Shield', offhand, 'offhand'),
  ];
}

const ROMAN = ['I', 'II', 'III'];

function rankLine(name: string, xp: number): HTMLElement {
  const rank = rankAt(xp);
  const from = rank === 1 ? 0 : RANK_AT[0];
  const max = (rank === 1 ? RANK_AT[0] : RANK_AT[1]) - from;
  const into = Math.min(xp - from, max);
  return el('div', { class: 'gear-rank' }, el('small', {}, `Rank ${ROMAN[rank - 1]}`),
    el('div', { class: 'gauge', role: 'progressbar', 'aria-label': `${name}: experience in use`, 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(into), 'aria-valuetext': rank === 3 ? 'Highest rank' : `${xp} XP in use` }, el('i', { style: `width:${100 * into / max}%` })));
}

function marksFor(col: Column, xp: number, marks: readonly Mark[], hero: string, on: GearActions): HTMLElement {
  return el('div', { class: 'gear-marks' }, ...([2, 3] as const).map((rank) => {
    const i = rank - 2;
    const left = RANK_AT[i] - xp;
    const label = `Rank ${ROMAN[rank - 1]} marks`;
    return el('div', { class: 'gear-tier', role: 'group', 'aria-label': `${col.chosen.name}: ${label}` },
      el('p', { class: 'label' }, label), ...(left > 0 ? [el('small', {}, `${left} more XP`)] : []),
      ...MARKS[col.kind][i].map(({ name, note }, pick) => {
        const picked = marks[i] === pick;
        const words = [el('strong', {}, name), el('small', {}, note), ...(picked ? [el('small', { class: 'gear-state' }, 'Picked')] : [])];
        return left > 0 ? el('div', { class: 'gear-mark' }, ...words)
          : el('button', { type: 'button', class: 'gear-mark', 'aria-pressed': String(picked), 'data-key': `mark-${col.chosen.id}-${rank}-${pick}`, click: () => on.mark(hero, { id: col.chosen.id, rank, pick: pick as Mark }) }, ...words);
      }));
  }));
}

const WEIGHTS = ['Light', 'Medium', 'Heavy'] as const;
/** Which tiers of marks are folded out, so that picking one does not fold them away again. */
const unfolded = new Set<string>();

/** The wardrobe: a row for each thing worn, a column for each weight. */
export function gearPanel(hero: Character, profile: Profile, on: GearActions, tryOn: (change?: Partial<Dress>) => void = () => {}): HTMLElement {
  const worn = wornOf(hero);
  const key = keyOf(hero);
  const head = el('div', { class: 'weight-head', 'aria-hidden': 'true' }, el('span', {}), ...WEIGHTS.map((w) => el('span', {}, icon(w.toLowerCase()), w)));
  return el('div', { class: 'gear-panel armory' }, head, ...columns(hero.classId, heldBy(hero), worn).map((col) =>
    el('section', { class: 'gear-column', 'aria-label': col.title }, el('h3', {}, icon(col.slot), el('span', {}, col.title), ...(col.slot === 'raise' ? [el('small', {}, '(no weight)')] : [])),
      ...col.makes.map(({ id, name, note, choice, unlock }, i) => {
        const picked = col.chosen.id === id;
        const purchase = has(profile, unlock) ? undefined : unlock;
        const label = picked ? 'Worn' : purchase ? `${priceOf(purchase)} coins` : 'Wear';
        const focus = { 'data-key': `wear-${id}` };
        const state = picked || (purchase && refusal(profile, purchase))
          ? el('span', { ...focus, ...(picked ? { tabindex: '-1' } : {}), class: 'gear-state' }, label)
          : el('button', { ...focus, type: 'button', class: 'buy gear-wear', 'aria-label': purchase ? `Buy and wear ${name} for ${label}` : `Wear ${name}`, click: () => on.wear(key, choice, purchase) }, label);
        const art = col.slot === 'suit' ? picture(`suit-${id}`) : col.slot === 'raise' ? picture(`summon-${id}`) : armArt(hero.classId, id as BaseId);
        const weighed = col.slot !== 'raise';
        const card = el('article', { class: `gear-card${picked ? ' worn' : ''}`, 'data-gear': id }, art,
          el('div', {}, el('h4', {}, name), ...(weighed ? [el('span', { class: 'weight' }, icon(WEIGHTS[i].toLowerCase()), WEIGHTS[i])] : []), el('p', {}, note), rankLine(name, useOf(hero, id)), state));
        const on_ = () => tryOn({ [col.slot]: id } as Partial<Dress>);
        const off = () => tryOn();
        card.addEventListener('pointerenter', on_);
        card.addEventListener('pointerleave', off);
        card.addEventListener('focusin', on_);
        card.addEventListener('focusout', off);
        return card;
      }),
      rankups(col, useOf(hero, col.chosen.id), worn.marks[col.slot] ?? [], key, on),
    )));
}

function rankups(col: Column, xp: number, marks: readonly Mark[], hero: string, on: GearActions): HTMLElement {
  const fold = `${hero}-${col.slot}`;
  const open = [0, 1].filter((i) => xp >= RANK_AT[i] && marks[i] === undefined).length;
  const summary = el('summary', { 'data-key': `marks-${col.slot}` }, `${col.chosen.name}: rank marks${open ? ` · ${open} to pick` : ''}`);
  const details = el('details', { class: 'gear-rankups', ...(unfolded.has(fold) ? { open: '' } : {}) }, summary, marksFor(col, xp, marks, hero, on));
  details.addEventListener('toggle', () => void (details.open ? unfolded.add(fold) : unfolded.delete(fold)));
  return details;
}

/** Read the actual run kit, not the next kit saved at camp. */
export function wornPanel(me: Pick<PlayerState, 'classId' | 'gear' | 'worn'>): HTMLElement {
  const arms = { weapon: me.gear.weapon.base, offhand: me.gear.offhand.base };
  return el('div', { class: 'gear-panel' }, ...columns(me.classId, arms, me.worn).map((col) => {
    const { name, note } = col.chosen;
    const marks = (me.worn.marks[col.slot] ?? []).flatMap((pick, rank) => {
      const mark = MARKS[col.kind][rank]?.[pick];
      return mark ? [el('li', {}, el('strong', {}, mark.name), ` · ${mark.note}`)] : [];
    });
    return el('section', { class: 'gear-column', 'aria-label': col.title }, el('h3', {}, col.title),
      el('article', { class: 'gear-card worn' }, el('h4', {}, name), el('p', {}, note),
        marks.length ? el('ul', { class: 'gear-chosen-marks' }, ...marks) : el('p', { class: 'note' }, 'No marks picked.')));
  }));
}
export function wornNames(hero: Character): string[] {
  return columns(hero.classId, heldBy(hero), wornOf(hero)).map(({ chosen }) => chosen.name);
}
