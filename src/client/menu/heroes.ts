/** The hero slots, the making of a new hero, and the character pages before and during the run. */
import { LOOKS, LOOK_KEYS, MAX_HEROES, NAME_LENGTH, defaultLook, heldBy, keyOf, nameOf, type Character, type Look } from '../../meta/characters';
import { heroPrice } from '../../meta/profile';
import { CURSES } from '../../sim/data/hazards';
import { CLASSES, CLASS_IDS } from '../../sim/data/classes';
import { standing, type Standing } from '../../sim/data/xp';
import { BASES } from '../../sim/data/arms';
import { SKILLS, skillNote } from '../../sim/data/skills';
import type { ClassId, PlayerState } from '../../sim/types';
import { progress } from '../progress';
import { settings } from '../settings';
import { hasLivePortrait, portrait, portraitFrame } from './portrait';
import { boonList } from './camp';
import { wornPanel } from './gear';
import { el } from './el';

/** A hero being made. */
export interface Draft {
  name: string;
  look: Look;
  classId: ClassId;
}
export const freshDraft = (): Draft => ({ name: '', look: defaultLook('knight'), classId: 'knight' });

const LOOK_NAMES: Record<keyof Look, string> = { face: 'Face', hair: 'Hair', beard: 'Beard', skin: 'Skin', hairColour: 'Hair colour', cloth: 'Cloth colour' };
const isColour = (v: string): boolean => v.startsWith('#');
const swatch = (colour?: string): HTMLElement => el('i', { 'aria-hidden': 'true', ...(colour ? { class: 'swatch', style: `background:${colour}` } : { class: 'swatch original' }) });
const COLOUR_NAMES: Partial<Record<keyof Look, readonly string[]>> = {
  skin: ['Fair', 'Warm', 'Tan', 'Brown', 'Deep'],
  hairColour: ['Blond', 'Chestnut', 'Dark brown', 'Black', 'Grey', 'Auburn'],
  cloth: ['Crimson', 'Navy', 'Forest', 'Violet', 'Charcoal', 'Gold', 'Crimson'],
};
const levelLine = (c: Character): string => `${CLASSES[c.classId].name} · Level ${standing(c.xp).level}`;
const face = (c: Character): HTMLElement => portrait(c.classId, heldBy(c), c.look);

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
  const preview = portraitFrame(draft.classId, settings.loadouts[draft.classId], draft.look);
  const original = defaultLook(draft.classId);
  const rows = LOOK_KEYS.map((key) => {
    const choices = LOOKS[key].map((value: string, i: number) => {
      const choose = () => {
        if (draft.look[key] === i) return;
        choices[draft.look[key]]?.setAttribute('aria-checked', 'false');
        draft.look[key] = i;
        choices[i].setAttribute('aria-checked', 'true');
        preview.update(draft.look);
      };
      const colour = isColour(value);
      const isOriginal = original[key] === i;
      const label = colour ? (isOriginal ? 'Original' : COLOUR_NAMES[key]?.[i] ?? value) : value;
      return el('button', { type: 'button', role: 'radio', 'aria-checked': String(draft.look[key] === i), 'aria-label': `${LOOK_NAMES[key]} ${label}`, 'data-key': `${key}-${i}`, ...(colour ? { title: label } : {}), click: choose }, colour && !isOriginal ? swatch(value) : label);
    });
    return el('div', { class: 'pick', role: 'radiogroup', 'aria-label': LOOK_NAMES[key] }, el('span', { class: 'label' }, LOOK_NAMES[key]), ...choices);
  });
  const price = heroPrice(progress);
  const classes = CLASS_IDS.map((id) => {
    const choose = () => {
      if (draft.classId === id) return;
      draft.classId = id;
      on.redraw();
    };
    const button = el('button', { type: 'button', role: 'radio', 'aria-checked': String(draft.classId === id), 'data-key': `make-${id}`, click: choose }, portrait(id, settings.loadouts[id]), el('span', {}, CLASSES[id].name));
    return button;
  });
  return el(
    'section',
    { class: 'wide heroes creator' },
    el('h2', {}, 'New hero'),
    name,
    el('p', { class: 'label' }, 'Class. It can never be changed.'),
    el('p', { class: 'note' }, price ? `Another hero costs ${price} coins, whatever the class. You have ${progress.coins}.` : 'Your first hero is free, whatever the class.'),
    el('div', { class: 'classes', role: 'radiogroup', 'aria-label': 'Class' }, ...classes),
    el('p', { class: 'note' }, CLASSES[draft.classId].note),
    el('div', { class: 'look-workbench' },
      el('figure', { class: 'look-preview', 'aria-label': 'Hero preview' }, preview.node,
        el('figcaption', {}, `${CLASSES[draft.classId].name} preview`,
          hasLivePortrait(draft.classId)
            ? el('small', { class: 'preview-fallback' }, 'Live preview unavailable. Your choices are saved.')
            : el('small', {}, 'Class artwork only. Your choices are saved.'))),
      el('div', { class: 'look-options' }, ...rows)),
    el('p', { class: 'said', role: 'status' }, said),
    el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'make', click: on.make }, `Make this ${CLASSES[draft.classId].name.toLowerCase()}${price ? ` for ${price} coins` : ''}`), el('button', { type: 'button', 'data-key': 'back', click: on.back }, 'Back')),
  );
}

/** Name, looks and leaving, for a hero already made. locked: why nothing can be changed just now. */
export function appearancePage(hero: Character, locked: string, retiring: boolean, on: { restyle(change: { look?: Look; name?: string }): void; retire(): void }): HTMLElement {
  const original = defaultLook(hero.classId);
  const look = { ...original, ...hero.look };
  const off: Record<string, string> = locked ? { disabled: '' } : {};
  const name = el('input', { type: 'text', maxlength: String(NAME_LENGTH), 'aria-label': 'Name', autocomplete: 'off', 'data-key': 'rename', ...off });
  name.value = nameOf(hero);
  name.addEventListener('change', () => on.restyle({ name: name.value }));
  const rows = LOOK_KEYS.map((key) => el('div', { class: 'pick', role: 'radiogroup', 'aria-label': LOOK_NAMES[key] }, el('span', { class: 'label' }, LOOK_NAMES[key]),
    ...LOOKS[key].map((value: string, i: number) => {
      const colour = isColour(value);
      const isOriginal = original[key] === i;
      const label = colour ? (isOriginal ? 'Original' : COLOUR_NAMES[key]?.[i] ?? value) : value;
      return el('button', { type: 'button', role: 'radio', 'aria-checked': String(look[key] === i), 'aria-label': `${LOOK_NAMES[key]} ${label}`, 'data-key': `${key}-${i}`, ...(colour ? { title: label } : {}), ...off, click: () => on.restyle({ look: { ...look, [key]: i } }) }, colour && !isOriginal ? swatch(value) : label);
    })));
  return el('div', { class: 'appearance' },
    ...(locked ? [el('p', { class: 'short' }, locked)] : []),
    el('div', { class: 'pick' }, el('span', { class: 'label' }, 'Name'), name),
    ...rows,
    el('p', { class: 'note' }, `Class cannot be changed: ${CLASSES[hero.classId].name}.`),
    ...(locked ? [] : [el('button', { type: 'button', class: 'retire', 'data-key': 'retire', click: on.retire }, retiring ? `Retire ${nameOf(hero)} for good? Level and skills are lost. Press again.` : 'Retire this hero')]));
}
export type RunSummary = Pick<PlayerState, 'hp' | 'maxHp' | 'flasks' | 'flaskCap' | 'coins'> & { xp: Pick<Standing, 'level' | 'into' | 'next'>; banked: number };

function runStats({ hp, maxHp, flasks, flaskCap, coins, xp, banked }: RunSummary): HTMLElement {
  const row = (label: string, value: string) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
  return el('dl', { class: 'run-stats', 'aria-label': 'Run summary' },
    row('Health', `${Math.ceil(hp)} / ${maxHp} HP`),
    row('Flasks', `${flasks} / ${flaskCap}`),
    row('Hero XP', `Level ${xp.level} · ${xp.next ? `${xp.into} / ${xp.next} XP` : 'Highest level'}`),
    row('Run purse', `${coins.toLocaleString()} gold`),
    row('Banked', `${banked.toLocaleString()} gold`));
}

/** The kit and gifts actually in use; changes must wait until camp. */
export function runCharacterPage(me: Pick<PlayerState, 'classId' | 'gear' | 'worn' | 'boons' | 'skills' | 'ability' | 'look'> & Partial<Pick<PlayerState, 'curse'>>, back: () => void, summary?: RunSummary): HTMLElement {
  return el('section', { class: 'wide run-character' },
    el('h2', {}, `Run summary · ${CLASSES[me.classId].name}`),
    ...(summary ? [runStats(summary)] : []),
    el('h3', { class: 'label' }, 'Gifts and powers'), me.boons.length ? boonList(me.boons, me.classId) : el('p', {}, 'None yet.'),
    ...(me.curse ? [el('p', { class: 'short' }, `${CURSES[me.curse.id].name}: ${CURSES[me.curse.id].note}. Rooms left: ${me.curse.rooms}.`)] : []),
    el('h3', { class: 'label' }, 'Equipped gear'),
    el('div', { class: 'sheet' }, portrait(me.classId, { weapon: me.gear.weapon.base, offhand: me.gear.offhand.base }, me.look)),
    el('p', { class: 'note' }, 'Gear is fixed until the run ends.'),
    wornPanel(me),
    ...(me.classId === 'warlock' ? [el('p', { class: 'note' }, `In your other hand: ${BASES[me.gear.offhand.base].name}.`)] : []),
    el('h3', { class: 'label' }, 'Skills'),
    me.skills.length ? el('ul', { class: 'run-skills' }, ...[...new Set(me.skills)].map((id) => el('li', {}, el('strong', {}, SKILLS[id].name), ` · ${skillNote(id)}${me.ability === id ? ' (On your ability button)' : ''}`))) : el('p', {}, 'None learned.'),
    el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'back', click: back }, 'Back')));
}