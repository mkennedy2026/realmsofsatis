/**
 * The border control of the simulation. Input will one day arrive from other
 * people's machines, so whatever comes in, only a sane PlayerInput goes through.
 */
import { TAU, clamp } from './math';
import type { Order, PlayerInput } from './types';

const axis = (v: unknown): number => (typeof v === 'number' && !Number.isNaN(v) ? clamp(v, -1, 1) : 0);

function cleanOrder(raw: unknown): Order | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { act, item } = raw as Record<string, unknown>;
  return (act === 'equip' || act === 'drop') && Number.isSafeInteger(item) ? { act, item: item as number } : null;
}

/** facing: where the player already looks, used when the aim makes no sense. */
export function cleanInput(raw: unknown, facing: number): PlayerInput {
  const i = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    moveX: axis(i.moveX),
    moveY: axis(i.moveY),
    aim: typeof i.aim === 'number' && Number.isFinite(i.aim) ? i.aim % TAU : facing,
    attack: i.attack === true,
    block: i.block === true,
    dodge: i.dodge === true,
    drink: i.drink === true,
    ability: i.ability === true,
    use: i.use === true,
    choose: i.choose === 0 || i.choose === 1 || i.choose === 2 || i.choose === 3 ? i.choose : -1,
    order: cleanOrder(i.order),
  };
}
