/** The hero portrait, layered from the class and what is held. */
import { choices, type BaseId } from '../../sim/data/arms';
import { CLASS_IDS } from '../../sim/data/classes';
import { el } from './el';
import type { ClassId, Slot } from '../../sim/types';

/** Someone with things in their hands. portraits.webp has a column for each class: bare-handed, then its weapons, then its offhands, all drawn to be laid over one another. */
export function portrait(classId: ClassId, arms: Record<Slot, BaseId>): HTMLElement {
  const [weapons, offhands] = [choices(classId, 'weapon'), choices(classId, 'offhand')];
  const rows = [1 + weapons.length + offhands.indexOf(arms.offhand), 1 + weapons.indexOf(arms.weapon), 0];
  const x = (CLASS_IDS.indexOf(classId) / (CLASS_IDS.length - 1)) * 100;
  const at = rows.map((row) => `${x}% ${(row / (weapons.length + offhands.length)) * 100}%`);
  return el('span', { class: 'face', 'aria-hidden': 'true', style: `background-position: ${at.join(', ')}` });
}
