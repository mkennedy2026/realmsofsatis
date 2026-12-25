/**
 * The outlines a room can have. Each one fills its rectangle as far as every side,
 * and is flat for at least five tiles somewhere along each, so that a door fits.
 */
import type { Dice } from '../dice';

export type Shape = 'plain' | 'cut' | 'round' | 'ell' | 'cross' | 'tee' | 'bays' | 'cave' | 'ring';

export interface Outline {
  w: number;
  h: number;
  /** Row major: 1 where there is floor. */
  floor: Uint8Array;
}

/** The least that is left of a room beside a corner that has been taken out of it. */
const ARM = 6;

export function outline(shape: Shape, w: number, h: number, dice: Dice): Outline {
  const floor = new Uint8Array(w * h).fill(1);
  const remove = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) floor[y * w + x] = 0;
  };
  /** Takes a rectangle out of one corner. */
  const corner = (east: boolean, south: boolean, cw: number, ch: number) => remove(east ? w - cw : 0, south ? h - ch : 0, east ? w - 1 : cw - 1, south ? h - 1 : ch - 1);
  const keep = (test: (x: number, y: number) => boolean) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!test(x, y)) floor[y * w + x] = 0;
  };

  if (shape === 'cut') {
    const c = Math.min(dice.whole(2, 4), Math.floor((Math.min(w, h) - 6) / 2));
    keep((x, y) => Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) >= c);
  } else if (shape === 'round') {
    const n = 2.5;
    keep((x, y) => Math.abs((x + 0.5) / (w / 2) - 1) ** n + Math.abs((y + 0.5) / (h / 2) - 1) ** n <= 1);
  } else if (shape === 'ell') {
    corner(dice.chance(0.5), dice.chance(0.5), Math.min(w - ARM, dice.whole(Math.floor(w * 0.38), Math.floor(w * 0.52))), Math.min(h - ARM, dice.whole(Math.floor(h * 0.36), Math.floor(h * 0.5))));
  } else if (shape === 'cross') {
    const cw = Math.min(Math.floor((w - ARM) / 2), dice.whole(3, Math.floor(w * 0.3)));
    const ch = Math.min(Math.floor((h - ARM) / 2), dice.whole(3, Math.floor(h * 0.3)));
    for (const east of [false, true]) for (const south of [false, true]) corner(east, south, cw, ch);
  } else if (shape === 'tee') {
    const south = dice.chance(0.5);
    const cw = Math.min(Math.floor((w - ARM) / 2), dice.whole(3, Math.floor(w * 0.32)));
    const ch = Math.min(h - ARM, dice.whole(4, Math.floor(h * 0.5)));
    for (const east of [false, true]) corner(east, south, cw, ch);
  } else if (shape === 'bays') {
    // A hall with recesses down its long sides.
    const deep = 3;
    const wide = w >= h;
    const long = wide ? w : h;
    const step = 9;
    const first = Math.floor(((long - 5) % step) / 2);
    keep((x, y) => {
      const [along, across, breadth] = wide ? [x, y, h] : [y, x, w];
      if (across >= deep && across < breadth - deep) return true;
      const k = along - first;
      return k >= 0 && k % step < 5 && k - (k % step) + 5 <= long - first;
    });
  } else if (shape === 'cave') {
    const swing = [dice.between(0, 6), dice.between(0, 6), dice.between(0, 6), dice.between(0, 6)];
    // How far the rock leans in along each side: nothing for a stretch in the middle of it.
    const lean = (at: number, long: number, k: number) => {
      const off = Math.abs(at + 0.5 - long / 2) - 3;
      if (off <= 0) return 0;
      const wave = 0.5 + 0.5 * Math.sin(at * 0.9 + swing[k]) * Math.cos(at * 0.37 + swing[(k + 1) % 4]);
      return Math.round(Math.min(1, off / 3) * (wave * 1.6 + (off / (long / 2)) ** 2 * 2.4));
    };
    keep((x, y) => y >= lean(x, w, 0) && h - 1 - y >= lean(x, w, 1) && x >= lean(y, h, 2) && w - 1 - x >= lean(y, h, 3));
  } else if (shape === 'ring') {
    const cw = Math.max(4, Math.floor(w * 0.3));
    const ch = Math.max(4, Math.floor(h * 0.3));
    const [x, y] = [Math.floor((w - cw) / 2), Math.floor((h - ch) / 2)];
    remove(x, y, x + cw - 1, y + ch - 1);
  }
  return { w, h, floor };
}

export type Side = 'n' | 's' | 'e' | 'w';

/** Where along a side a passage this wide could open: the first tile of each place, counted from the corner of the rectangle. */
export function openings(o: Outline, side: Side, width: number): number[] {
  const long = side === 'n' || side === 's' ? o.w : o.h;
  const at = (k: number) => o.floor[side === 'n' ? k : side === 's' ? (o.h - 1) * o.w + k : k * o.w + (side === 'w' ? 0 : o.w - 1)];
  const out: number[] = [];
  for (let k = 0; k + width <= long; k++) {
    let clear = true;
    for (let i = 0; i < width && clear; i++) clear = at(k + i) === 1;
    if (clear) out.push(k);
  }
  return out;
}
