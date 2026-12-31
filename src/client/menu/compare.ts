/** The panel beside the Armory: what a thing does, set against what is worn now. */
import { BASES, type BaseId } from '../../sim/data/arms';
import { RAISES, SUITS, type RaiseId, type SuitId, type Worn } from '../../sim/data/worn';
import type { ClassId, Slot } from '../../sim/types';
import { el } from './el';
import { armArt, picture } from './stand';

export type Piece = 'suit' | 'raise' | Slot;
/** label, value, the value that fills the bar, unit */
type Stat = [string, number, number, string];

export function statsOf(classId: ClassId, piece: Piece, id: string): Stat[] {
  if (piece === 'raise') {
    const r = RAISES[id as RaiseId];
    return [['Count', r.most, 2, ''], ['Health', r.health * 100, 250, '%'], ['Damage', r.damage * 100, 220, '%'], ['Speed', r.speed * 100, 110, '%']];
  }
  if (piece === 'suit') {
    const { small = {}, stats = {}, step = 1 } = SUITS[id as SuitId];
    return [['Health', 100 + (small.vigour ?? 0), 140, ''], ['Speed', 100 + (small.swift ?? 0), 120, '%'], ['Dodge', 100 + (small.nimble ?? 0), 120, '%'], ['Armour', small.stout ?? 0, 10, '%'],
      ...(classId === 'mage' ? [['Step', step * 100, 130, '%'], ['Spell power', (stats.might ?? 1) * 100, 110, '%']] as Stat[] : []),
      ...(classId === 'warlock' ? [['Dead power', 100 + (small.bond ?? 0), 115, '%']] as Stat[] : [])];
  }
  const { stats } = BASES[id as BaseId];
  const of = (label: string, key: keyof typeof stats): Stat => [label, (stats[key] ?? 1) * 100, 180, '%'];
  if (piece === 'weapon') return [of('Damage', 'might'), of('Speed', 'pace'), of('Stagger', 'stagger'), of('Reach', 'reach')];
  if (classId === 'knight' || classId === 'paladin') return [of('Block', 'guard'), of('Parry window', 'timing'), of('Cover', 'cover')];
  if (classId === 'archer') return [of('Damage', 'might'), of('Speed', 'pace'), ['Pierce', (stats.bore ?? 0) * 100, 60, '%']];
  return classId === 'mage' ? [of('Ward size', 'ward'), of('Chill', 'cold'), of('Ready speed', 'recall')] : [of('Servants', 'ward'), of('Ready speed', 'recall')];
}

export function comparePanel(classId: ClassId, arms: Record<Slot, BaseId>, worn: Pick<Worn, 'suit' | 'raise'>) {
  const node = el('aside', { class: 'compare', 'aria-live': 'polite' });
  const mine: Record<Piece, string> = { weapon: arms.weapon, offhand: arms.offhand, suit: worn.suit, raise: worn.raise ?? '' };
  const show = (piece: Piece = 'weapon', id: string = mine[piece]): void => {
    const thing = piece === 'suit' ? SUITS[id as SuitId] : piece === 'raise' ? RAISES[id as RaiseId] : BASES[id as BaseId];
    const art = piece === 'suit' ? picture(`suit-${id}`) : piece === 'raise' ? picture(`summon-${id}`) : armArt(classId, id as BaseId);
    const now = statsOf(classId, piece, mine[piece]);
    const same = id === mine[piece];
    node.replaceChildren(art, el('h3', {}, thing.name), el('p', {}, thing.note), ...statsOf(classId, piece, id).map(([label, value, full, unit], i) => {
      const d = Math.round(value - now[i][1]);
      return el('div', { class: 'stat' }, el('span', {}, label),
        el('span', { class: 'track' }, el('i', { style: `width:${Math.min(100, (value / full) * 100)}%` }), ...(same ? [] : [el('u', { style: `left:${Math.min(99, (now[i][1] / full) * 100)}%` })])),
        el('em', { class: d > 0 ? 'up' : d < 0 ? 'down' : '' }, d ? `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}${unit}` : `${Math.round(value)}${unit}`));
    }), el('p', { class: 'note' }, same ? 'You are wearing this.' : 'The white line is what you wear now.'));
  };
  show();
  return { node, show };
}
