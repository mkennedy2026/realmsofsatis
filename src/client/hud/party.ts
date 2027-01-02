/** What a party sees besides: everyone's likeness and health, who you are watching, and a companion being raised. */
import { defaultLook, LOOK_KEYS, type Look } from '../../meta/characters';
import { choices } from '../../sim/data/arms';
import { CLASS_IDS } from '../../sim/data/classes';
import { raiseNeeds } from '../../sim/revive';
import type { ClassId, PlayerState } from '../../sim/types';
import { ASSETS, HERO_MODEL_CLASSES, assetName } from '../assets';
import type { Member } from '../../net/protocol';
import type { Game } from '../game';
import { type Pen, Words } from './pen';
import { heroPortrait } from '../world/heroPortrait';

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  act(): void;
}

const inside = (s: Spot, x: number, y: number): boolean => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;

interface Bust {
  classId: ClassId;
  look?: Look;
  image?: HTMLImageElement;
}

export class PartyView {
  private readonly sheet = new Image();
  private readonly busts = new Map<PlayerState['id'], Bust>();
  /** Words kept between frames, by what they are for. */
  private readonly words = new Map<string, Words>();
  /** What on the screen answers to a tap, as last drawn. */
  private spots: Spot[] = [];

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly pen: Pen,
    private readonly world: Game,
    private readonly font: string,
  ) {
    this.sheet.src = new URL(ASSETS + assetName('portraits.webp'), document.baseURI).href;
  }

  /** True if the tap was on something here. */
  tap(x: number, y: number): boolean {
    const spot = this.spots.find((s) => inside(s, x, y));
    spot?.act();
    return !!spot;
  }

  private write(key: string, text: string, size: number, color: string, x: number, y: number, ox = 0.5, oy = 0.5, max = Infinity): void {
    let words = this.words.get(key);
    if (!words) this.words.set(key, (words = new Words(this.ctx, size, color, this.font, 700)));
    words.setFontSize(Math.round(size)).setColor(color).setOrigin(ox, oy).setPosition(x, y).setText(text);
    for (let n = text.length - 1; n > 0 && words.width > max; n--) words.setText(`${text.slice(0, n)}…`);
    words.draw();
  }

  private memberOf(p: PlayerState): Member | undefined {
    return this.world.online!.members.find((m) => m.id === p.playerId);
  }

  private member(p: PlayerState): string {
    return this.memberOf(p)?.name ?? '';
  }

  private playerBust(p: PlayerState): HTMLImageElement | undefined {
    if (!HERO_MODEL_CLASSES.includes(p.classId)) return;
    const { look, classId } = p;
    const previous = this.busts.get(p.id);
    if (previous?.classId === classId && (look ? previous.look && LOOK_KEYS.every((k) => previous.look![k] === look[k]) : !previous.look)) return previous.image;

    const bust: Bust = { classId, look: look && { ...look } };
    this.busts.set(p.id, bust);
    // Render once for this snapshot, not once per frame. A failed render leaves the sprite in place.
    void heroPortrait(classId, bust.look ?? defaultLook(classId)).then((src) => {
      if (!src || this.busts.get(p.id) !== bust) return;
      const image = new Image();
      image.src = src;
      bust.image = image;
    }, () => {});
  }

  /** The assembled model bust or, while it loads, figure and equipment cut from the old sheet. */
  private face(p: PlayerState, x: number, y: number, w: number, h: number): void {
    const bust = this.playerBust(p);
    if (bust?.complete && bust.naturalWidth) {
      const { naturalWidth: cw, naturalHeight: ch } = bust;
      const sw = Math.min(cw, ch * w / h);
      const sh = Math.min(ch, cw * h / w);
      this.ctx.drawImage(bust, (cw - sw) / 2, 0, sw, sh, x, y, w, h);
      return;
    }
    if (!this.sheet.complete || !this.sheet.naturalWidth) return;
    const [weapons, offhands] = [choices(p.classId, 'weapon'), choices(p.classId, 'offhand')];
    const rows = [0, 1 + weapons.indexOf(p.gear.weapon.base), 1 + weapons.length + offhands.indexOf(p.gear.offhand.base)];
    const [cw, ch] = [this.sheet.naturalWidth / CLASS_IDS.length, this.sheet.naturalHeight / (1 + weapons.length + offhands.length)];
    for (const row of rows) this.ctx.drawImage(this.sheet, CLASS_IDS.indexOf(p.classId) * cw, row * ch, cw, ch, x, y, w, h);
  }

  /** A row of everyone in the run, top left. Returns how much height it took. */
  row(x: number, y: number, wide: number, u: number): number {
    this.spots = [];
    const { players } = this.world.session.state;
    for (const id of this.busts.keys()) if (!players.some((p) => p.id === id)) this.busts.delete(id);
    const me = this.world.me();
    const watched = this.world.watchedPlayer();
    const step = Math.min(46 * u, (wide + 4 * u) / 5);
    const w = step - 4 * u;
    const h = w * 1.18;
    players.forEach((p, i) => {
      const left = x + i * step;
      const down = p.action === 'dead';
      const g = this.pen;
      g.fillStyle(0x0c0908, 0.88).fillRect(left, y, w, h + 7 * u);
      this.ctx.save();
      if (down) this.ctx.filter = 'grayscale(1) brightness(0.45)';
      this.face(p, left, y, w, h);
      this.ctx.restore();
      g.fillStyle(0x2a100e, 1).fillRect(left + u, y + h + u, w - 2 * u, 5 * u);
      // Green while they are well, red once they are not.
      const share = Math.max(0, p.hp / p.maxHp);
      if (!down) g.fillStyle(share > 0.35 ? 0x3f7d33 : 0x9a2318, 1).fillRect(left + u, y + h + u, (w - 2 * u) * share, 5 * u);
      const level = p === me ? this.world.standing().level : this.memberOf(p)?.level;
      if (level) {
        g.fillStyle(0x0c0908, 0.85).fillRect(left + w - 14 * u, y, 14 * u, 13 * u);
        this.write(`level${i}`, String(level), 10 * u, '#d9cba6', left + w - 7 * u, y + 7 * u);
      }
      const edge = p === watched ? 0xf2ead6 : p === me ? 0xc79a45 : 0x6d6253;
      g.lineStyle((p === watched ? 2 : 1.5) * u, edge, 1).strokeRect(left, y, w, h + 7 * u);
      this.write(`row${i}`, down ? 'Fallen' : this.member(p), 10 * u, down ? '#d9705c' : p === me ? '#f0e2bf' : '#c5b9a1', left + w / 2, y + h + 15 * u, 0.5, 0.5, step - 2 * u);
      if (me.action === 'dead' && !down) this.spots.push({ x: left, y, w, h: h + 20 * u, act: () => this.world.watch(p.id) });
    });
    return h + 26 * u;
  }

  /** Once fallen: whom you are watching, with a way to the others. */
  watching(width: number, height: number, u: number, touch: boolean): void {
    const watched = this.world.watchedPlayer();
    if (!watched) return;
    const wide = Math.min(280 * u, width - 24 * u);
    const [x, y, side] = [width / 2 - wide / 2, height * (touch && width < height ? 0.64 : 0.86) - 22 * u, 44 * u];
    const g = this.pen;
    g.fillStyle(0x0c0908, 0.9).fillRect(x, y, wide, side);
    g.lineStyle(1.5 * u, 0x6d6253, 1).strokeRect(x, y, wide, side);
    for (const way of [-1, 1]) {
      const cx = way < 0 ? x + side / 2 : x + wide - side / 2;
      const cy = y + side / 2;
      g.fillStyle(0xd8ccb2, 1).fillTriangle(cx + way * 9 * u, cy, cx - way * 6 * u, cy - 10 * u, cx - way * 6 * u, cy + 10 * u);
      this.spots.push({ x: cx - side / 2, y, w: side, h: side, act: () => this.world.watchNext(way) });
    }
    this.write('watch', `Watching ${this.member(watched)}`, 14 * u, '#e3d7bd', width / 2, y + 15 * u, 0.5, 0.5, wide - 2 * side);
    this.write('watchHow', touch ? 'Tap an arrow or a portrait' : 'Left and right to switch', 10 * u, '#a89d87', width / 2, y + 32 * u, 0.5, 0.5, wide - 2 * side);
  }

  /** How far along a raising is, for whoever is doing it and whoever it is being done to. */
  raising(width: number, height: number, u: number): void {
    const me = this.world.me();
    const { state } = this.world.session;
    const { players } = state;
    const helper = me.raising ? me : players.find((p) => p.raising?.id === me.id);
    if (!helper?.raising) return;
    const other = players.find((p) => p.id === (helper === me ? me.raising!.id : helper.id));
    if (!other) return;
    const wide = Math.min(240 * u, width - 40 * u);
    const [x, y] = [width / 2 - wide / 2, height * 0.58];
    const g = this.pen;
    g.fillStyle(0x0c0908, 0.9).fillRect(x - 3 * u, y - 3 * u, wide + 6 * u, 14 * u);
    const needed = raiseNeeds(helper, state);
    g.fillStyle(0xd9b765, 1).fillRect(x, y, wide * Math.min(1, needed > 0 ? helper.raising.time / needed : 1), 8 * u);
    this.write('raise', helper === me ? `Bringing back ${this.member(other)}. Stay still.` : `${this.member(other)} is bringing you back`, 13 * u, '#e3d7bd', width / 2, y - 16 * u);
  }
}
