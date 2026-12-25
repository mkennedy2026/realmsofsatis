/** What is used, bought, struck or stood on: relics, wares, the altar and the spring, the parts of the puzzles, the trades of the camp, and ground that burns, freezes or heals. */
import Phaser from 'phaser';
import { type BoonId, GIFT_IDS } from '../../sim/data/boons';
import { type Dungeon, type PuzzleSpot, inSecret } from '../../sim/dungeon/types';
import { SHOWN } from '../../sim/puzzles';
import { begun } from '../../sim/things';
import type { Patch, PlayerState, Thing, Ware, WorldState } from '../../sim/types';
import { DEPTH, FAMILY_COLORS, RARITY_COLORS, SPRITE_SCALE, TILE, armsPicture, familiesOf } from '../config';
import { SIGNS } from '../signs';
import { near, type View } from './slices';

/** Where a picture's feet are in its frame. */
const FEET = 0.75;
/** How high the top of a merchant's box is, in pixels. */
const COUNTER = 22;
/** Seconds the spikes stay up after they have bitten. */
const BITTEN = 0.6;
/** How quickly a block slides to where it has been pushed, in pixels a second. */
const SLIDE = 260;
/** Where in front of a bell its mark is chalked on the floor, and how large. */
const CHALK = { y: 50, r: 17 };

const FLAT = new Set<Thing['kind']>(['plate']);
const SHADOWS: Partial<Record<Thing['kind'], [number, number]>> = { relic: [40, 20], ware: [66, 34], lamp: [44, 26], bell: [86, 34], block: [84, 60], tablet: [72, 30], station: [78, 34], altar: [120, 62] };
const GOLD = 0xe8c27a;

interface Shown {
  image: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image | null;
  /** Light about it. */
  glow: Phaser.GameObjects.Image | null;
  flame: Phaser.GameObjects.Sprite | null;
  /** What lies on a merchant's box. */
  goods: Phaser.GameObjects.GameObject[];
  selling: Ware | null;
  /** Marks cut or chalked, and whether they were drawn as lit. */
  marks: Phaser.GameObjects.Graphics | null;
  bright: boolean | null;
  /** Seconds it goes on shaking. */
  shake: number;
}

interface Burning {
  flames: Phaser.GameObjects.Sprite[];
}

export interface Light {
  x: number;
  y: number;
  size: number;
}

/** Draws a mark, `r` pixels from its middle to its edge. */
export function drawSign(g: Phaser.GameObjects.Graphics, mark: number, x: number, y: number, r: number, width: number, color: number, alpha = 1): void {
  g.lineStyle(width, color, alpha);
  for (const line of SIGNS[mark].lines) {
    g.beginPath();
    line.forEach(([px, py], i) => (i ? g.lineTo(x + px * r, y + py * r) : g.moveTo(x + px * r, y + py * r)));
    g.strokePath();
  }
}

/** A cut stone in the colours of what it stands for: gold for a gift, and those of its families for a power. */
export function drawGem(g: Phaser.GameObjects.Graphics, id: BoonId, x: number, y: number, r: number): void {
  const colors = (GIFT_IDS as readonly BoonId[]).includes(id) ? [GOLD] : familiesOf(id).map((f) => FAMILY_COLORS[f]);
  const [a, b] = [colors[0] ?? GOLD, colors[1] ?? colors[0] ?? GOLD];
  g.fillStyle(0x0b0807, 0.9).fillPoints(diamond(x, y, r + 2.5), true);
  g.fillStyle(a, 1).fillTriangle(x, y - r, x - r * 0.78, y, x, y + r);
  g.fillStyle(b, 1).fillTriangle(x, y - r, x + r * 0.78, y, x, y + r);
  g.fillStyle(0xffffff, 0.32).fillTriangle(x, y - r, x - r * 0.78, y, x, y - r * 0.1);
  g.lineStyle(1, 0xf3e6c8, 0.6).strokePoints(diamond(x, y, r), true);
}
const diamond = (x: number, y: number, r: number) => [new Phaser.Math.Vector2(x, y - r), new Phaser.Math.Vector2(x + r * 0.78, y), new Phaser.Math.Vector2(x, y + r), new Phaser.Math.Vector2(x - r * 0.78, y)];

export class Things {
  private readonly views = new Map<number, Shown>();
  private readonly fires = new Map<number, Burning>();
  private readonly ground: Phaser.GameObjects.Graphics;
  /** The spiked floors, tile by tile. */
  private readonly floors: { spot: PuzzleSpot; tiles: { image: Phaser.GameObjects.Image; holds: boolean; x: number; y: number; key: string }[] }[] = [];
  /** Tiles that have just bitten someone, and for how much longer they show it. */
  private readonly bitten = new Map<string, number>();
  private lamps: Light[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly d: Dungeon,
  ) {
    this.ground = scene.add.graphics().setDepth(DEPTH.flat + 1);
    for (const spot of d.puzzles) {
      if (!spot.grid) continue;
      const { x0, y0, x1, y1, path } = spot.grid;
      const tiles = [];
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const [x, y] = [(tx + 0.5) * TILE, (ty + 0.5) * TILE];
          const image = scene.add.image(x, y, 'props', 'spikes0').setOrigin(0.5, FEET).setScale(SPRITE_SCALE).setDepth(DEPTH.flat);
          tiles.push({ image, holds: path.some((p) => p.x === tx && p.y === ty), x, y, key: `${tx},${ty}` });
        }
      }
      this.floors.push({ spot, tiles });
    }
  }

  private light(x: number, y: number, tint: number, scale: number): Phaser.GameObjects.Image {
    return this.scene.add.image(x, y, 'shine').setBlendMode(Phaser.BlendModes.ADD).setTint(tint).setDepth(DEPTH.overlay - 6).setScale(scale);
  }

  private flameAt(x: number, y: number, depth: number, id: number): Phaser.GameObjects.Sprite {
    const flame = this.scene.add.sprite(x, y, 'flame').setOrigin(0.5, 0.94).setDepth(depth);
    flame.play({ key: 'burn', startFrame: id % 10 });
    return flame;
  }

  private make(t: Thing): Shown {
    const [x, y] = [t.x * TILE, t.y * TILE];
    const flat = FLAT.has(t.kind);
    const size = SHADOWS[t.kind];
    const image = this.scene.add
      .image(x, y, 'relics', t.kind === 'station' ? `station${t.mark}` : t.kind === 'lamp' || t.kind === 'plate' ? `${t.kind}0` : t.kind)
      .setOrigin(0.5, FEET)
      .setScale(SPRITE_SCALE * (t.kind === 'relic' ? 1.35 : 1))
      .setDepth(flat ? DEPTH.flat : y);
    const view: Shown = {
      image,
      shadow: size ? this.scene.add.image(x, y + 2, 'shadow').setDisplaySize(...size).setDepth(flat ? DEPTH.flat - 1 : y - 1) : null,
      glow: null, flame: null, goods: [], selling: null, marks: null, bright: null, shake: 0,
    };
    if (t.kind === 'relic') {
      view.glow = this.light(x, y - 30, 0xffd08a, 0.9);
      view.marks = this.scene.add.graphics().setDepth(DEPTH.flat);
      view.marks.lineStyle(2, GOLD, 0.5).strokeCircle(x, y, 24).lineStyle(1, GOLD, 0.35).strokeCircle(x, y, 30);
    } else if (t.kind === 'altar') view.glow = this.light(x, y - 30, 0xc23a22, 1.25);
    else if (t.kind === 'fountain') view.glow = this.light(x, y - 20, 0x8fd0d4, 1.5);
    else if (t.kind === 'lamp') view.flame = this.flameAt(x, y - 38, y + 0.5, t.id).setVisible(false);
    else if (t.kind === 'station') view.glow = this.light(x, y - 30, 0xffd9a0, 0.95);
    if (t.kind === 'bell' || t.kind === 'tablet') view.marks = this.scene.add.graphics().setDepth(t.kind === 'bell' ? DEPTH.decal + 1 : y + 0.5);
    this.views.set(t.id, view);
    return view;
  }

  private drop(id: number): void {
    const v = this.views.get(id);
    if (!v) return;
    for (const part of [v.image, v.shadow, v.glow, v.flame, v.marks, ...v.goods]) part?.destroy();
    this.views.delete(id);
  }

  /** What is on a merchant's box, laid out afresh whenever it changes. */
  private setOut(v: Shown, t: Thing, viewer: PlayerState): void {
    for (const part of v.goods) part.destroy();
    v.goods = [];
    v.selling = t.ware;
    const [x, y] = [t.x * TILE, t.y * TILE];
    const top = y - COUNTER;
    if (!t.ware) return;
    if (t.ware.kind === 'flask') v.goods.push(this.scene.add.image(x, top + 2, 'relics', 'flask').setOrigin(0.5, FEET).setScale(SPRITE_SCALE * 1.4).setDepth(y + 0.5));
    else if (t.ware.kind === 'item') {
      const { item } = t.ware;
      v.goods.push(this.light(x, top, RARITY_COLORS[item.rarity], 0.6).setDepth(y + 0.4).setAlpha(0.5), this.scene.add.image(x, top, 'arms', armsPicture(item.base, viewer.classId)).setScale(0.36, 0.32).setDepth(y + 0.5));
    } else {
      const g = this.scene.add.graphics().setDepth(y + 0.5);
      drawGem(g, t.ware.id, x, top - 7, 11);
      v.goods.push(g);
    }
  }

  private drawMarks(v: Shown, t: Thing, state: WorldState): void {
    const [x, y] = [t.x * TILE, t.y * TILE];
    const lit = t.kind === 'bell' ? t.on : state.puzzles[this.d.puzzles[t.mark].id].known;
    if (v.bright === lit) return;
    v.bright = lit;
    const g = v.marks!.clear();
    if (t.kind === 'bell') {
      const cy = y + CHALK.y;
      if (lit) g.fillStyle(GOLD, 0.14).fillCircle(x, cy, CHALK.r + 9);
      g.lineStyle(1.6, lit ? GOLD : 0xcfc6b2, lit ? 0.9 : 0.4).strokeCircle(x, cy, CHALK.r + 9);
      drawSign(g, t.mark, x, cy, CHALK.r, 3, lit ? 0xffdf9c : 0xd9d0bc, lit ? 1 : 0.72);
    } else if (lit) this.d.puzzles[t.mark].order.forEach((mark, i) => drawSign(g, mark, x - 9 + (i % 2) * 18, y - 34 + Math.floor(i / 2) * 15, 5.5, 1.6, GOLD, 0.9));
  }

  /** Something has struck this, or stepped on it. */
  jolt(id: number): void {
    const v = this.views.get(id);
    if (v) v.shake = 0.7;
  }

  misstep(x: number, y: number): void {
    this.bitten.set(`${Math.floor(x)},${Math.floor(y)}`, BITTEN);
  }

  reset(): void {
    for (const id of [...this.views.keys()]) this.drop(id);
    for (const id of [...this.fires.keys()]) this.putOut(id);
    this.bitten.clear();
    this.lamps = [];
    this.ground.clear();
  }

  destroy(): void {
    this.reset();
    this.ground.destroy();
    for (const f of this.floors) for (const t of f.tiles) t.image.destroy();
  }

  /** Lights for the room, from the last update. */
  get lights(): readonly Light[] {
    return this.lamps;
  }

  update(state: WorldState, seconds: number, dt: number, view: View, viewer: PlayerState): void {
    this.lamps = [];
    this.ground.clear();
    const there = new Set(state.things.map((t) => t.id));
    for (const id of [...this.views.keys()]) if (!there.has(id)) this.drop(id);
    const secretOpen = this.d.barriers.some((b) => b.kind === 'cracked' && state.opened.includes(b.id));
    for (const t of state.things) this.show(t, state, seconds, dt, view, viewer, secretOpen);
    this.showFloors(state, seconds, dt);
    this.showPatches(state.patches, seconds, view);
  }

  private show(t: Thing, state: WorldState, seconds: number, dt: number, view: View, viewer: PlayerState, secretOpen: boolean): void {
    const v = this.views.get(t.id) ?? this.make(t);
    const [x, y] = [t.x * TILE, t.y * TILE];
    v.shake = Math.max(0, v.shake - dt);
    const seen = near(view, x, y, x, y, 3 * TILE);
    const had = t.used.includes(viewer.id);
    const breath = 0.5 + 0.5 * Math.sin(seconds * 2.2 + t.id);
    if (t.kind === 'relic') {
      const up = 15 + Math.sin(seconds * 1.9 + t.id) * 3.5;
      v.image.setY(y - up).setAlpha(had ? 0.35 : 1);
      v.glow!.setY(y - up - 14).setAlpha(had ? 0.1 : 0.5 + 0.25 * breath);
      v.marks!.setAlpha(had ? 0.2 : 0.55 + 0.45 * breath);
      if (seen && !had) this.lamps.push({ x, y: y - 10, size: 0.8 + 0.08 * breath });
    } else if (t.kind === 'ware') {
      if (v.selling !== t.ware || (!v.goods.length && t.ware)) this.setOut(v, t, viewer);
    } else if (t.kind === 'altar') {
      v.image.setTint(had ? 0x9a9184 : 0xffffff);
      v.glow!.setAlpha(had ? 0.06 : 0.2 + 0.16 * breath);
      if (seen) this.lamps.push({ x, y: y - 26, size: 0.75 });
    } else if (t.kind === 'fountain') {
      v.image.setTint(had ? 0xa8a29a : 0xffffff);
      v.glow!.setAlpha(had ? 0.04 : 0.16 + 0.12 * breath);
      if (seen && !had) this.lamps.push({ x, y: y - 10, size: 0.7 });
    } else if (t.kind === 'lamp') {
      const spot = this.d.puzzles.find((p) => p.roomId === t.roomId);
      const done = spot ? state.puzzles[spot.id].solved : false;
      // It burns down as you watch, so that you can see how long you have.
      const left = !t.on ? 0 : done || !spot ? 1 : Math.max(0, t.left / spot.seconds);
      v.image.setFrame(t.on ? 'lamp1' : 'lamp0');
      const guttering = left > 0 && left < 0.25 ? 0.75 + 0.25 * Math.sin(seconds * 34) : 1;
      v.flame!.setVisible(t.on).setScale((0.2 + 0.42 * left) * guttering);
      if (t.on && seen) this.lamps.push({ x, y: y - 30, size: (0.35 + 0.9 * left) * guttering });
    } else if (t.kind === 'plate') {
      v.image.setFrame(t.on ? 'plate1' : 'plate0').setTint(t.on ? 0xffe2ac : 0xffffff);
    } else if (t.kind === 'block') {
      const go = SLIDE * dt;
      const to = (from: number, end: number) => (Math.abs(end - from) <= go ? end : from + Math.sign(end - from) * go);
      // Far off its mark, it has been put back rather than pushed.
      const far = Math.hypot(v.image.x - x, v.image.y - y) > TILE * 1.5;
      const [bx, by] = far ? [x, y] : [to(v.image.x, x), to(v.image.y, y)];
      const strain = t.push > 0 ? Math.sin(seconds * 70) * 0.8 : 0;
      v.image.setPosition(bx + strain, by).setDepth(by);
      v.shadow!.setPosition(bx, by + 2).setDepth(by - 1);
      if (bx === x && by === y) v.image.setX(x + strain);
    } else if (t.kind === 'bell') {
      this.drawMarks(v, t, state);
      v.image.setX(x + Math.sin(v.shake * 46) * 3.2 * v.shake);
    } else if (t.kind === 'tablet') {
      this.drawMarks(v, t, state);
    } else if (t.kind === 'station') {
      const open = !begun(state);
      v.glow!.setAlpha(open ? 0.14 + 0.12 * breath : 0);
      v.image.setTint(open ? 0xffffff : 0x8d857a);
      if (open && seen) this.lamps.push({ x, y: y - 20, size: 0.55 });
    }
    if (inSecret(this.d, t.x, t.y)) for (const part of [v.image, v.shadow, v.glow, v.marks]) part?.setVisible(secretOpen);
  }

  private showFloors(state: WorldState, seconds: number, dt: number): void {
    for (const [key, left] of this.bitten) {
      if (left <= dt) this.bitten.delete(key);
      else this.bitten.set(key, left - dt);
    }
    for (const { spot, tiles } of this.floors) {
      const now = state.puzzles[spot.id];
      const showing = now.left > 0;
      // The spikes come up, are held, and go down: what stays flat is the way.
      const strength = showing ? Math.min(1, now.left / 0.35, (SHOWN - now.left) / 0.15) : 0;
      for (const t of tiles) {
        const up = this.bitten.has(t.key) || (showing && !t.holds);
        t.image.setFrame(up ? 'spikes1' : 'spikes0').setDepth(up ? t.y + 10 : DEPTH.flat);
        t.image.setTint(now.solved ? 0x8d857a : up ? 0xffb9a4 : 0xd0d0d0);
        if (!showing || !t.holds) continue;
        this.ground.fillStyle(GOLD, (0.3 + 0.08 * Math.sin(seconds * 9)) * strength).fillRect(t.x - TILE / 2 + 2, t.y - TILE / 2 + 2, TILE - 4, TILE - 4);
        this.ground.lineStyle(2, 0xffe8b8, 0.75 * strength).strokeRect(t.x - TILE / 2 + 3, t.y - TILE / 2 + 3, TILE - 6, TILE - 6);
      }
      if (!showing && !now.solved) {
        // A worn line at the southern edge says where to stand to be shown.
        const { x0, x1, y1 } = spot.grid!;
        this.ground.fillStyle(GOLD, 0.1 + 0.06 * Math.sin(seconds * 2.4)).fillRect(x0 * TILE + 6, (y1 + 1) * TILE + 4, (x1 - x0 + 1) * TILE - 12, 7);
      }
    }
  }

  private putOut(id: number): void {
    for (const f of this.fires.get(id)?.flames ?? []) f.destroy();
    this.fires.delete(id);
  }

  private showPatches(patches: readonly Patch[], seconds: number, view: View): void {
    const g = this.ground;
    const there = new Set(patches.map((p) => p.id));
    for (const id of [...this.fires.keys()]) if (!there.has(id)) this.putOut(id);
    for (const p of patches) {
      const [x, y, r] = [p.x * TILE, p.y * TILE, p.r * TILE];
      const strength = Math.min(1, p.left / 0.6, (p.total - p.left) / 0.2 + 0.2);
      if (p.kind === 'fire') {
        g.fillStyle(0x1a0c06, 0.42 * strength).fillCircle(x, y, r).fillStyle(0xd9601c, 0.16 * strength).fillCircle(x, y, r * 0.94).fillStyle(0xffb060, 0.12 * strength).fillCircle(x, y, r * 0.55);
        let fire = this.fires.get(p.id);
        if (!fire) {
          const n = Math.max(3, Math.min(8, Math.round(p.r * 5)));
          fire = { flames: [] };
          for (let i = 0; i < n; i++) {
            const [a, far] = [i * 2.4 + p.id, Math.sqrt((i + 0.4) / n) * r * 0.86];
            const fy = y + Math.sin(a) * far;
            fire.flames.push(this.flameAt(x + Math.cos(a) * far, fy, fy, i * 3 + p.id));
          }
          this.fires.set(p.id, fire);
        }
        fire.flames.forEach((f, i) => f.setScale((0.3 + 0.12 * Math.sin(seconds * 5 + i * 2.1)) * strength, (0.4 + 0.16 * Math.sin(seconds * 7 + i * 1.3)) * strength).setAlpha(0.9));
        if (near(view, x, y, x, y, 3 * TILE)) this.lamps.push({ x, y, size: (0.5 + p.r * 0.35) * strength });
      } else if (p.kind === 'ice') {
        g.fillStyle(0x9fc4d6, 0.24 * strength).fillCircle(x, y, r).lineStyle(2, 0xdcecf2, 0.5 * strength).strokeCircle(x, y, r * 0.97);
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9 + p.id;
          const bend = a + 0.35 * Math.sin(i * 5.1 + p.id);
          g.lineStyle(1.3, 0xeef6fa, 0.42 * strength).lineBetween(x + Math.cos(a) * r * 0.12, y + Math.sin(a) * r * 0.12, x + Math.cos(bend) * r * 0.55, y + Math.sin(bend) * r * 0.55);
          g.lineBetween(x + Math.cos(bend) * r * 0.55, y + Math.sin(bend) * r * 0.55, x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
        }
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(seconds * 3 + p.id);
        g.fillStyle(GOLD, (0.1 + 0.07 * pulse) * strength).fillCircle(x, y, r).lineStyle(2.4, 0xf3dfa8, 0.6 * strength).strokeCircle(x, y, r * 0.97).lineStyle(1.2, 0xf3dfa8, 0.4 * strength).strokeCircle(x, y, r * 0.8);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          g.lineBetween(x - Math.cos(a) * r * 0.8, y - Math.sin(a) * r * 0.8, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
        }
        if (near(view, x, y, x, y, 3 * TILE)) this.lamps.push({ x, y, size: 0.6 * strength });
      }
    }
  }
}

