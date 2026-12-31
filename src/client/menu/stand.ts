/** The hero as dressed, and the small pictures and icons the Armory and Skills pages share. */
import { defaultLook, type Look } from '../../meta/characters';
import type { BaseId } from '../../sim/data/arms';
import { BASE_IDS, BASES } from '../../sim/data/arms';
import { RAISES, SUITS, type RaiseId, type SuitId, type Worn } from '../../sim/data/worn';
import type { ClassId, Slot } from '../../sim/types';
import { assetHref } from '../assets';
import { showStandingHero } from '../world/heroPortrait';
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

const mounts = new WeakMap<HTMLElement, () => void>();
let mounted: HTMLElement | null = null;

/** Menu redraws replace the stand's DOM, not the renderer or its canvas. */
export function syncHeroStand(node: HTMLElement | null): void {
  mounted = node;
  const mount = node && mounts.get(node);
  if (mount) mount();
  else showStandingHero(null);
}

/** The hero in a given kit. show() tries something on without changing what is worn. */
export function heroStand(classId: ClassId, worn: Dress, look: Look = defaultLook(classId)) {
  const still = el('img', { class: 'stand-still', alt: '' });
  const figure = el('div', { class: 'figure' }, still);
  const pet = el('img', { class: 'pet', alt: '' });
  const caption = el('figcaption', {});
  const node = el('figure', { class: 'stand', 'aria-label': 'Your hero' }, figure, pet, caption);
  let dressed = worn;
  const mount = () => showStandingHero(figure, { classId, look, ...dressed });
  mounts.set(node, mount);
  const show = (change: Partial<Dress> = {}): void => {
    const d = dressed = { ...worn, ...change };
    still.setAttribute('src', href(`wardrobe/${classId}-${d.suit}-${d.weapon}-${d.offhand}.webp`));
    still.setAttribute('alt', SUITS[d.suit].name);
    pet.hidden = !d.raise;
    if (d.raise) pet.setAttribute('src', href(`wardrobe/summon-${d.raise}.webp`));
    else pet.removeAttribute('src');
    if (mounted === node) mount();
    const trying = Object.entries(change).some(([k, v]) => worn[k as keyof Dress] !== v);
    const tried = change.weapon ?? change.offhand;
    const name = trying && tried ? BASES[tried].name : trying && change.raise ? RAISES[change.raise].name : `${SUITS[d.suit].name}${d.raise ? ` · ${RAISES[d.raise].name}` : ''}`;
    caption.textContent = `${trying ? 'Trying on: ' : ''}${name}`;
  };
  show();
  return { node, show };
}
