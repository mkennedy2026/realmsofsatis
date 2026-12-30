/** The hero slots, the making of a new hero, and the character pages before and during the run. */
import { LOOKS, LOOK_KEYS, MAX_HEROES, NAME_LENGTH, heldBy, keyOf, nameOf, type Character, type Look } from '../../meta/characters';
import { heroPrice } from '../../meta/profile';
import { CURSES } from '../../sim/data/hazards';
import { CLASSES, CLASS_IDS } from '../../sim/data/classes';
import { standing } from '../../sim/data/xp';
import { BASES } from '../../sim/data/arms';
import { SKILLS, skillNote } from '../../sim/data/skills';
import type { ClassId, PlayerState } from '../../sim/types';
import { progress } from '../progress';
import { settings } from '../settings';
import { portrait } from './portrait';
import { boonList } from './camp';
import { wornPanel } from './gear';
import { el } from './el';

/** A hero being made. */
export interface Draft {
  name: string;
  look: Look;
  classId: ClassId;
}
export const freshDraft = (): Draft => ({ name: '', look: { face: 0, hair: 1, beard: 0, skin: 1, hairColour: 2, cloth: 0 }, classId: 'knight' });

const LOOK_NAMES: Record<keyof Look, string> = { face: 'Face', hair: 'Hair', beard: 'Beard', skin: 'Skin', hairColour: 'Hair colour', cloth: 'Cloth colour' };
const isColour = (v: string): boolean => v.startsWith('#');
const swatch = (colour: string): HTMLElement => el('i', { class: 'swatch', style: `background:${colour}` });
const levelLine = (c: Character): string => `${CLASSES[c.classId].name} · Level ${standing(c.xp).level}`;
const face = (c: Character): HTMLElement => portrait(c.classId, heldBy(c));

export function heroSlots(picked: Character | undefined, pick: (hero: Character) => void, make: () => void): HTMLElement {
  const group = el('div', { class: 'classes slots', role: 'group', 'aria-label': 'Your heroes' });
  for (const hero of progress.characters) {
    group.append(el('button', { type: 'button', role: 'radio', 'aria-checked': String(hero === picked), 'data-key': `hero-${keyOf(hero)}`, click: () => pick(hero) }, face(hero), el('span', {}, nameOf(hero), el('small', {}, levelLine(hero)))));
  }
  for (let i = progress.characters.length; i < MAX_HEROES; i++) group.append(el('button', { type: 'button', class: 'empty', 'data-key': `new-${i}`, click: make }, el('b', { 'aria-hidden': 'true' }, '+'), el('span', {}, 'New hero')));
  return group;
}

export function creatorPage(draft: Draft, said: string, on: { redraw(): void; make(): void; back(): void }): HTMLElement {
  const name = el('input', { type: 'text', maxlength: String(NAME_LENGTH), 'aria-label': 'Name', placeholder: 'Name', autocomplete: 'off', 'data-key': 'hero-name' });
  name.value = draft.name;
  name.addEventListener('input', () => (draft.name = name.value));
  name.addEventListener('keydown', (e) => e.key === 'Enter' && on.make());
  const rows = LOOK_KEYS.map((key) => {
    const choices = LOOKS[key].map((value: string, i: number) => {
      const choose = () => {
        draft.look[key] = i;
        on.redraw();
      };
      return el('button', { type: 'button', role: 'radio', 'aria-checked': String(draft.look[key] === i), 'aria-label': `${LOOK_NAMES[key]} ${isColour(value) ? i + 1 : value}`, 'data-key': `${key}-${i}`, click: choose }, isColour(value) ? swatch(value) : value);
    });
    return el('div', { class: 'pick', role: 'radiogroup', 'aria-label': LOOK_NAMES[key] }, el('span', { class: 'label' }, LOOK_NAMES[key]), ...choices);
  });
  const price = heroPrice(progress);
  const classes = CLASS_IDS.map((id) => {
    const choose = () => {
      draft.classId = id;
      on.redraw();
    };
    const button = el('button', { type: 'button', role: 'radio', 'aria-checked': String(draft.classId === id), 'data-key': `make-${id}`, click: choose }, portrait(id, settings.loadouts[id]), el('span', {}, CLASSES[id].name));
    return button;
  });
  return el(
    'section',
    { class: 'wide heroes' },
    el('h2', {}, 'New hero'),
    name,
    ...rows,
    el('p', { class: 'label' }, 'Class. It can never be changed.'),
    el('p', { class: 'note' }, price ? `Another hero costs ${price} coins, whatever the class. You have ${progress.coins}.` : 'Your first hero is free, whatever the class.'),
    el('div', { class: 'classes', role: 'radiogroup', 'aria-label': 'Class' }, ...classes),
    el('p', { class: 'note' }, CLASSES[draft.classId].note),
    el('p', { class: 'said', role: 'status' }, said),
    el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'make', click: on.make }, `Make this ${CLASSES[draft.classId].name.toLowerCase()}${price ? ` for ${price} coins` : ''}`), el('button', { type: 'button', 'data-key': 'back', click: on.back }, 'Back')),
  );
}

export function heroPage(hero: Character, gear: HTMLElement, spoken: string, free: number, retiring: boolean, on: { skills(): void; retire(): void; back(): void }): HTMLElement {
  const { level, into, next } = standing(hero.xp);
  const looks = hero.look
    ? LOOK_KEYS.flatMap((key) => {
        const value: string = LOOKS[key][hero.look![key]];
        return [el('dt', {}, LOOK_NAMES[key]), el('dd', {}, isColour(value) ? swatch(value) : value)];
      })
    : [];
  return el(
    'section',
    { class: 'wide heroes' },
    el('h2', {}, nameOf(hero)),
    el('p', {}, levelLine(hero)),
    el('div', { class: 'gauge', role: 'progressbar', 'aria-label': 'Experience to the next level', 'aria-valuemin': '0', 'aria-valuemax': String(next || 1), 'aria-valuenow': String(next ? into : 1) }, el('i', { style: `width:${next ? (into / next) * 100 : 100}%` })),
    el('p', { class: 'note' }, next ? `${into} of ${next} XP to level ${level + 1}` : 'This is the highest level there is.'),
    el('div', { class: 'sheet' }, face(hero), ...(looks.length ? [el('dl', { class: 'keys' }, ...looks)] : [])),
    gear,
    el('p', { class: 'said', role: 'status' }, spoken),
    el(
      'div',
      { class: 'list' },
      el('button', { type: 'button', class: 'main', 'data-key': 'back', click: on.back }, 'Done'),
      el('button', { type: 'button', 'data-key': 'skills', click: on.skills }, free ? `Skills (${free} to spend)` : 'Skills'),
      el('button', { type: 'button', 'data-key': 'retire', click: on.retire }, retiring ? `Retire ${nameOf(hero)} for good? Level and skills are lost. Press again.` : 'Retire this hero'),
    ),
  );
}
/** The kit and gifts actually in use; changes must wait until camp. */
export function runCharacterPage(me: Pick<PlayerState, 'classId' | 'gear' | 'worn' | 'boons' | 'skills' | 'ability'> & Partial<Pick<PlayerState, 'curse'>>, back: () => void): HTMLElement {
  return el('section', { class: 'wide run-character' },
    el('h2', {}, CLASSES[me.classId].name),
    el('p', { class: 'note' }, 'Gear is fixed until the run ends.'),
    wornPanel(me),
    ...(me.classId === 'warlock' ? [el('p', { class: 'note' }, `In your other hand: ${BASES[me.gear.offhand.base].name}.`)] : []),
    el('h3', { class: 'label' }, 'Gifts and powers'), me.boons.length ? boonList(me.boons, me.classId) : el('p', {}, 'None yet.'),
    ...(me.curse ? [el('p', { class: 'short' }, `${CURSES[me.curse.id].name}: ${CURSES[me.curse.id].note}. Rooms left: ${me.curse.rooms}.`)] : []),
    el('h3', { class: 'label' }, 'Skills'),
    me.skills.length ? el('ul', { class: 'run-skills' }, ...[...new Set(me.skills)].map((id) => el('li', {}, el('strong', {}, SKILLS[id].name), ` · ${skillNote(id)}${me.ability === id ? ' (On your ability button)' : ''}`))) : el('p', {}, 'None learned.'),
    el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'back', click: back }, 'Back')));
}