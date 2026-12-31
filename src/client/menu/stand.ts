/** The hero as dressed, and the small pictures and icons the Armory and Skills pages share. */
import type { BaseId } from '../../sim/data/arms';
import { BASE_IDS, BASES } from '../../sim/data/arms';
import { RAISES, SUITS, type RaiseId, type SuitId, type Worn } from '../../sim/data/worn';
import type { ClassId, Slot } from '../../sim/types';
import { assetHref } from '../assets';
import { el } from './el';
import { ICONS } from './icons';

/** Tests run without a page to be relative to. */
const href = (file: string): string => (typeof document.baseURI === 'string' ? assetHref(file) : file);

export function icon(name: string, extra = ''): HTMLElement {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><path d='${ICONS[name]}'/></svg>`;
  return el('i', { class: `icon ${extra}`.trim(), 'aria-hidden': 'true', style: `--i:url("data:image/svg+xml,${encodeURIComponent(svg)}")` });
}

/** arms.webp is seven to a row in the order of BASES, with the paladin's own heater after them. */
export function armArt(classId: ClassId, id: BaseId): HTMLElement {
  const at = classId === 'paladin' && id === 'heater' ? BASE_IDS.length : BASE_IDS.indexOf(id);
  return el('span', { class: 'art arm', 'aria-hidden': 'true', style: `background-image:url("${href('arms.webp')}");background-position:${((at % 7) / 6) * 100}% ${(Math.floor(at / 7) / 3) * 100}%` });
}

export const picture = (name: string): HTMLElement => el('img', { class: 'art', alt: '', loading: 'lazy', src: href(`wardrobe/${name}.webp`) });

export interface Dress {
  suit: SuitId;
  weapon: BaseId;
  offhand: BaseId;
  raise?: RaiseId;
}
export const dressOf = (worn: Pick<Worn, 'suit' | 'raise'>, arms: Record<Slot, BaseId>): Dress => ({ suit: worn.suit, weapon: arms.weapon, offhand: arms.offhand, ...(worn.raise ? { raise: worn.raise } : {}) });

/** The hero in a given kit. show() tries something on without changing what is worn. */
export function heroStand(classId: ClassId, worn: Dress) {
  const figure = el('img', { class: 'figure', alt: '' });
  const pet = el('img', { class: 'pet', alt: '' });
  const caption = el('figcaption', {});
  const node = el('figure', { class: 'stand', 'aria-label': 'Your hero' }, figure, ...(worn.raise ? [pet] : []), caption);
  const show = (change: Partial<Dress> = {}): void => {
    const d = { ...worn, ...change };
    figure.setAttribute('src', href(`wardrobe/${classId}-${d.suit}-${d.weapon}-${d.offhand}.webp`));
    figure.setAttribute('alt', SUITS[d.suit].name);
    if (d.raise) pet.setAttribute('src', href(`wardrobe/summon-${d.raise}.webp`));
    const trying = Object.entries(change).some(([k, v]) => worn[k as keyof Dress] !== v);
    const tried = change.weapon ?? change.offhand;
    const name = trying && tried ? BASES[tried].name : trying && change.raise ? RAISES[change.raise].name : `${SUITS[d.suit].name}${d.raise ? ` · ${RAISES[d.raise].name}` : ''}`;
    caption.textContent = `${trying ? 'Trying on: ' : ''}${name}`;
  };
  show();
  return { node, show };
}
