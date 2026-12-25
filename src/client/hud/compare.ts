/** Over something on the floor or on a merchant's box: everything it would change, beside what is in your hands. */
import { BASES, TRAITS } from '../../sim/data/arms';
import { CLASSES } from '../../sim/data/classes';
import type { Item, PlayerState } from '../../sim/types';
import { RARITY_COLORS } from '../config';
import { compare, kindOf } from '../menu/pack';
import { coins } from '../menu/camp';
import type { Pen, Words } from './pen';

type Make = (size: number, color: string, title?: boolean) => Words;

const PLAIN = '#cbbfa6';
const DIM = '#8f8572';
const BETTER = '#9cc27e';
const WORSE = '#d9705c';
const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export class Compare {
  private readonly pool: Words[] = [];
  private used = 0;

  constructor(
    private readonly pen: Pen,
    private readonly make: Make,
  ) {}

  private word(text: string, size: number, color: string, x: number, y: number, ox = 0, wrap = 0, title = false): Words {
    let w = this.pool[this.used];
    // The first is the name, in the lettering of headings.
    if (!w) this.pool[this.used] = w = this.make(size, color, title);
    this.used++;
    return w.setText(text).setFontSize(Math.round(size)).setColor(color).setOrigin(ox, 0).setWrap(wrap).setPosition(x, y);
  }

  /** Draws the window with its top left corner at x, y, or beside the bars if it would not fit below them. price: what a merchant wants for it. */
  draw(me: PlayerState, item: Item, price: number | undefined, x: number, y: number, u: number): boolean {
    const { g } = this.pen;
    const { width, height } = g.canvas;
    const usable = BASES[item.base].for.includes(me.classId);
    const held = me.gear[BASES[item.base].slot];
    const rows = usable ? compare(me.classId, me.gear, item) : [];
    const traits = item.traits.map((t) => TRAITS[t.id].text(t.value));
    const had = held.traits.map((t) => TRAITS[t.id].text(t.value));
    // How tall it will be, in lines of 17
    const lines = 3.4 + (usable ? rows.length + 1 : 1.6) + (traits.length ? traits.length + 1 : 0) + (had.length ? had.length + 1 : 0);
    const room = height - 8 * u;
    let top = y;
    let left = x;
    if (top + lines * 17 * u > room && width > 640 * u) [left, top] = [x + 250 * u, x];
    const k = u * Math.min(1, Math.max(0.62, (room - top) / (lines * 17 * u)));
    const wide = Math.min(286 * k, width - left - 8 * u);
    const step = 17 * k;
    this.used = 0;
    const tall = (lines - 0.2) * step;
    this.pen.fillStyle(0x0c0908, 0.9).fillRect(left, top, wide, tall);
    this.pen.lineStyle(1.5 * k, RARITY_COLORS[item.rarity], 0.85).strokeRect(left, top, wide, tall);
    const inner = wide - 18 * k;
    const [a, b, c, d] = [left + 9 * k, left + wide * 0.6, left + wide * 0.79, left + wide - 9 * k];
    let at = top + 7 * k;
    const name = this.word(item.name, 14.5 * k, hex(RARITY_COLORS[item.rarity]), a, at, 0, inner, true);
    name.draw();
    at += Math.max(step, name.height);
    this.word(`${kindOf(item)}${price === undefined ? '' : `, for ${coins(price)}`}`, 12 * k, DIM, a, at, 0, inner).draw();
    at += step * 1.15;
    if (usable) {
      this.word('Yours', 11 * k, DIM, b, at, 1).draw();
      this.word('This', 11 * k, DIM, c, at, 1).draw();
      at += step;
      for (const r of rows) {
        const color = r.better > 0 ? BETTER : r.better < 0 ? WORSE : PLAIN;
        this.word(r.label, 11.5 * k, DIM, a, at).draw();
        this.word(r.now, 12 * k, PLAIN, b, at, 1).draw();
        this.word(r.value, 12 * k, color, c, at, 1).draw();
        if (r.change) this.word(r.change, 11 * k, color, d, at, 1).draw();
        at += step;
      }
    } else {
      const no = this.word(`Your ${CLASSES[me.classId].name.toLowerCase()} cannot use this.`, 12 * k, WORSE, a, at, 0, inner);
      no.draw();
      at += step * 1.6;
    }
    for (const [title, list] of [['This also gives', traits], [`Yours also gives (${held.name})`, had]] as const) {
      if (!list.length) continue;
      this.word(title, 11 * k, DIM, a, at, 0, inner).draw();
      at += step;
      for (const t of list) {
        this.word(t, 12 * k, PLAIN, a + 6 * k, at, 0, inner).draw();
        at += step;
      }
    }
    return true;
  }
}
