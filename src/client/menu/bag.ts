/** The inventory page, and the row of arms to start with on the title screen. */
import { BASES, choices, type BaseId } from '../../sim/data/arms';
import { CLASS_IDS } from '../../sim/data/classes';
import { BAG } from '../../sim/gear';
import { kitOf, outfit, plain } from '../../sim/items';
import type { ClassId, Gear, Item, Slot } from '../../sim/types';
import { ARMS_COLUMNS, ARMS_ROWS, armsPicture } from '../config';
import { el } from './el';
import { abilities, burden, burdenNote, compare, gives, kindOf, type Pack } from './pack';

/** Its picture, from the sheet the floor uses too. */
export function icon(base: BaseId, classId: ClassId): HTMLElement {
  const i = armsPicture(base, classId);
  const [x, y] = [(i % ARMS_COLUMNS) / (ARMS_COLUMNS - 1), Math.floor(i / ARMS_COLUMNS) / (ARMS_ROWS - 1)];
  return el('span', { class: 'icon', 'aria-hidden': 'true', style: `background-size: ${ARMS_COLUMNS * 100}% ${ARMS_ROWS * 100}%; background-position: ${x * 100}% ${y * 100}%` });
}

/** Someone with things in their hands. portraits.webp has a column for each class: bare-handed, then its weapons, then its offhands, all drawn to be laid over one another. */
export function portrait(classId: ClassId, arms: Record<Slot, BaseId>): HTMLElement {
  const [weapons, offhands] = [choices(classId, 'weapon'), choices(classId, 'offhand')];
  const rows = [1 + weapons.length + offhands.indexOf(arms.offhand), 1 + weapons.indexOf(arms.weapon), 0];
  const x = (CLASS_IDS.indexOf(classId) / (CLASS_IDS.length - 1)) * 100;
  const at = rows.map((row) => `${x}% ${(row / (weapons.length + offhands.length)) * 100}%`);
  return el('span', { class: 'face', 'aria-hidden': 'true', style: `background-position: ${at.join(', ')}` });
}

const OFFHAND: Partial<Record<ClassId, string>> = { mage: 'Focus', warlock: 'Focus', archer: 'Quiver' };
export const slotName = (classId: ClassId, slot: Slot): string => (slot === 'weapon' ? 'Weapon' : (OFFHAND[classId] ?? 'Shield'));

/** "Heavy, 13.5. 6% slower on your feet, ..." */
function load(classId: ClassId, gear: Gear): HTMLElement {
  const kit = kitOf({ classId, gear });
  const note = burdenNote(kit, kitOf({ classId, gear: outfit(classId) }));
  return el('p', { class: 'load' }, el('strong', {}, `${burden(kit)}, weight ${kit.weight.toFixed(1)}`), note ? `: ${note}.` : '. The usual load for you.');
}

export interface BagActions {
  pick(item: Item): void;
  equip(item: Item): void;
  drop(item: Item): void;
}

/** useKey: the name of the key that equips, or empty where there are no keys. */
export function bagPage(pack: Pack, picked: Item | null, useKey: string, on: BagActions): HTMLElement {
  const cell = (item: Item, wide: string | null) => {
    const about = `${item.name}, ${kindOf(item)}${gives(item)}`;
    const props = { type: 'button', class: `cell ${item.rarity}`, title: about, 'aria-pressed': String(item === picked), 'aria-label': about, 'data-key': `item${item.id}`, click: () => on.pick(item) };
    return el('button', props, icon(item.base, pack.classId), ...(wide === null ? [] : [el('span', { class: 'words' }, el('small', {}, wide), el('b', {}, item.name))]));
  };
  const { classId, gear, bag } = pack;
  const cells = el('div', { class: 'cells' }, ...bag.map((i) => cell(i, null)));
  for (let i = bag.length; i < BAG; i++) cells.append(el('span', { class: 'cell none', 'aria-hidden': 'true' }));
  const carried = el(
    'div',
    {},
    el('p', { class: 'label' }, 'In your hands'),
    el('div', { class: 'hands' }, portrait(classId, { weapon: gear.weapon.base, offhand: gear.offhand.base }), cell(gear.weapon, slotName(classId, 'weapon')), cell(gear.offhand, slotName(classId, 'offhand'))),
    load(classId, gear),
    el('p', { class: 'label' }, `Bag, ${bag.length} of ${BAG}`),
    cells,
  );
  const detail = picked ? card(pack, picked, useKey, on) : el('article', { class: 'item' }, el('p', {}, 'Nothing in your bag yet. The dead sometimes leave something behind.'));
  return el('section', { class: 'bag' }, el('h2', {}, 'Inventory'), el('div', { class: 'pair' }, carried, detail));
}

function card(pack: Pack, item: Item, useKey: string, on: BagActions): HTMLElement {
  const { classId, gear } = pack;
  const base = BASES[item.base];
  const held = pack.holds(item);
  const words = el('div', { class: 'words' }, el('h3', { class: item.rarity }, item.name), el('p', {}, kindOf(item)));
  const page = el('article', { class: 'item' }, el('header', {}, icon(item.base, classId), words), el('p', { class: 'note' }, base.note));
  if (item.traits.length) page.append(el('ul', {}, ...abilities(item).map((a) => el('li', {}, a))));
  if (!held) {
    const buttons = el('div', { class: 'acts' });
    if (pack.usable(item)) buttons.append(el('button', { type: 'button', class: 'go', 'data-key': 'equip', click: () => on.equip(item) }, useKey ? `Equip (${useKey})` : 'Equip'));
    buttons.append(el('button', { type: 'button', 'data-key': 'drop', click: () => on.drop(item) }, 'Drop'));
    page.append(buttons);
  }
  if (pack.usable(item)) {
    const table = el('table', {}, el('caption', {}, held ? 'In your hands now' : `Against your ${gear[base.slot].name}`));
    for (const r of compare(classId, gear, item)) {
      const change = el('td', { class: ['worse', '', 'better'][r.better + 1] }, r.change);
      if (r.better) change.append(el('span', { class: 'unseen' }, r.better > 0 ? ', better' : ', worse'));
      table.append(el('tr', {}, el('th', { scope: 'row' }, r.label), el('td', {}, r.value), change));
    }
    page.append(table);
  } else page.append(el('p', {}, 'Not something you know how to use.'));
  return page;
}

export interface PickerActions {
  pick(slot: Slot, id: BaseId): void;
  /** What it costs to unlock, or 0 for what can be had. */
  price(id: BaseId): number;
  /** The locked thing being looked at, and what to say about getting it. */
  eyed: BaseId | null;
  offer(id: BaseId): HTMLElement;
}

/** What to go down with: three weapons and three things for the other hand, all of them common. */
export function loadoutPicker(classId: ClassId, chosen: Record<Slot, BaseId>, on: PickerActions): HTMLElement {
  const box = el('div', { class: 'loadout' });
  for (const slot of ['weapon', 'offhand'] as const) {
    const name = slotName(classId, slot);
    const row = el('div', { class: 'three', role: 'radiogroup', 'aria-label': name });
    for (const id of choices(classId, slot)) {
      const price = on.price(id);
      const button = el('button', { type: 'button', role: 'radio', 'aria-checked': String(chosen[slot] === id), 'data-key': `${slot}-${id}`, click: () => on.pick(slot, id) }, icon(id, classId), el('span', {}, BASES[id].name, ...(price ? [el('small', {}, `Locked, ${price} coins`)] : [])));
      if (price) button.classList.add('locked');
      if (on.eyed === id) button.classList.add('eyed');
      row.append(button);
    }
    const eyed = on.eyed && BASES[on.eyed].slot === slot ? on.eyed : null;
    box.append(el('fieldset', {}, el('p', { class: 'label' }, name), row, el('p', { class: 'note' }, BASES[eyed ?? chosen[slot]].note), ...(eyed ? [on.offer(eyed)] : [])));
  }
  box.append(load(classId, outfit(classId, { weapon: plain(chosen.weapon), offhand: plain(chosen.offhand) })));
  return box;
}
