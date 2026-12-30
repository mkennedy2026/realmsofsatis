/** The game-model bust, with the original equipped class art as a fallback. */
import { defaultLook, type Look } from '../../meta/characters';
import { choices, type BaseId } from '../../sim/data/arms';
import { CLASS_IDS } from '../../sim/data/classes';
import { HERO_MODEL_CLASSES } from '../assets';
import { heroPortrait } from '../world/heroPortrait';
import { el } from './el';
import type { ClassId, Slot } from '../../sim/types';

export const hasLivePortrait = (classId: ClassId): boolean => HERO_MODEL_CLASSES.includes(classId);

/** Someone with things in their hands. portraits.webp has a column for each class: bare-handed, then its weapons, then its offhands, all drawn to be laid over one another. */
function legacyPortrait(classId: ClassId, arms: Record<Slot, BaseId>): HTMLElement {
  const [weapons, offhands] = [choices(classId, 'weapon'), choices(classId, 'offhand')];
  const rows = [1 + weapons.length + offhands.indexOf(arms.offhand), 1 + weapons.indexOf(arms.weapon), 0];
  const x = (CLASS_IDS.indexOf(classId) / (CLASS_IDS.length - 1)) * 100;
  const at = rows.map((row) => `${x}% ${(row / (weapons.length + offhands.length)) * 100}%`);
  return el('span', { class: 'face', 'aria-hidden': 'true', style: `background-position: ${at.join(', ')}` });
}

/** Keep the last successful bust visible while a new look is rendered. */
export function portraitFrame(classId: ClassId, arms: Record<Slot, BaseId>, look = defaultLook(classId)) {
  const node = legacyPortrait(classId, arms);
  if (!hasLivePortrait(classId)) return { node, update: (_look: Look) => {} };
  const image = el('img', { class: 'portrait-image', alt: '', decoding: 'async' });
  node.append(image);
  let request = 0;
  const fallback = () => node.setAttribute('data-portrait', 'fallback');
  image.addEventListener('error', fallback);
  const update = (next: Look) => {
    const current = ++request;
    void heroPortrait(classId, { ...next }).then((src) => {
      if (current !== request) return;
      if (!src) return fallback();
      image.setAttribute('src', src);
      node.setAttribute('data-portrait', 'live');
    }, () => { if (current === request) fallback(); });
  };
  update(look);
  return { node, update };
}

export function portrait(classId: ClassId, arms: Record<Slot, BaseId>, look?: Look): HTMLElement {
  return portraitFrame(classId, arms, look).node;
}
