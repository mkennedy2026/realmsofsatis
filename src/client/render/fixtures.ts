/** The parts of the level that move or change: chests, gates, the hatch, traps, things on the floor, cannonballs and the anchor. */
import Phaser from 'phaser';
import { anchorAt, attackOf } from '../../sim/combat';
import { RARITY_IDS } from '../../sim/data/arms';
import { NOTES, type NoteId } from '../../sim/data/notes';
import { type Barrier, type Dungeon, Tile, inSecret } from '../../sim/dungeon/types';
import { TAU } from '../../sim/math';
import { bladeAt, spikesAt } from '../../sim/traps';
import type { Chest, ClassId, Drop, Entity, WorldState } from '../../sim/types';
import { ART_PPM, DEPTH, RARITY_COLORS, RISE, SPRITE_SCALE, TILE, WALL_H, armsPicture } from '../config';

/** Where a prop's feet are in its frame. */
const FEET = 0.75;
/** How high the blade hangs from, in metres. */
const PIVOT = 2.4;
/** Seconds before landing at which a cannonball comes into view. */
const BALL_SEEN = 0.32;

/** Someone to draw, and where on the screen they are. */
export interface Shown {
  e: Entity;
  x: number;
  y: number;
}

interface Standing {
  image: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
}

/** What falls across one doorway of a room that locks. */
interface Bars {
  roomId: number;
  images: Phaser.GameObjects.Image[];
  /** 0 when up out of sight, 1 when down. */
  down: number;
  falling: number;
  y: number[];
}
/** Seconds the bars take to come down, and to be hauled up; and how far up they go, in pixels. */
const FALL = 0.24;
const HAUL = 1.3;
const HUNG = 104;

/** Something on the floor: its picture, the light it catches, and the shaft that marks the better sorts from across a room. */
interface Lying {
  parts: Phaser.GameObjects.Image[];
  glint: Phaser.GameObjects.Image;
  shaft: Phaser.GameObjects.Image | null;
  worth: number;
}

export class Fixtures {
  /** Called every frame for each set of spikes, so that they can be heard before they rise. */
  onWarn: (id: number, on: boolean, where: { x: number; y: number }) => void = () => {};
  private readonly chests = new Map<number, Standing>();
  /** The breath about each chest that is cursed. */
  private readonly curses = new Map<number, Phaser.GameObjects.Image>();
  private readonly gates = new Map<number, Phaser.GameObjects.Image>();
  private readonly bars: Bars[] = [];
  /** All that was put up when the level was, and comes down with it. */
  private readonly fixed: Phaser.GameObjects.GameObject[] = [];
  private readonly cracks: Phaser.GameObjects.Graphics;
  private readonly hatch: Phaser.GameObjects.Image | null = null;
  private readonly hatchGlow: Phaser.GameObjects.Image | null = null;
  private readonly notes: { id: NoteId; image: Phaser.GameObjects.Image; glint: Phaser.GameObjects.Image; secret: boolean }[] = [];
  private readonly plates: { trap: number; image: Phaser.GameObjects.Image; x: number; y: number }[] = [];
  private readonly blades = new Map<number, Standing>();
  private readonly drops = new Map<number, Lying>();
  /** The class of whoever is looking. */
  viewer: ClassId = 'knight';
  private readonly balls: Phaser.GameObjects.Graphics;
  private readonly chain: Phaser.GameObjects.Graphics;
  private readonly anchors = new Map<number, Standing>();
  /** When each wader may next leave a ripple. */
  private readonly wakes = new Map<number, number>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly d: Dungeon,
  ) {
    for (const b of d.barriers) {
      if (b.kind === 'gate') this.gates.set(b.id, this.prop('gate0', ((b.x0 + b.x1 + 1) / 2) * TILE, (b.y1 + 0.62) * TILE));
    }
    for (const b of d.barriers) if (b.kind === 'bars') this.hangBars(b);
    this.cracks = this.fix(scene.add.graphics().setDepth(DEPTH.wallDecor));
    this.drawCracks();

    if (d.exit) {
      const [x, y] = [d.exit.x * TILE, d.exit.y * TILE];
      this.hatch = this.prop('hatch0', x, y).setDepth(DEPTH.flat);
      this.hatchGlow = this.fix(
        scene.add
          .image(x, y - 4, 'mist')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0x4f9aa0)
          .setDepth(DEPTH.overlay - 5)
          .setScale(0.8, 0.5)
          .setVisible(false),
      );
    }

    for (const n of d.notes) {
      const [x, y] = [n.x * TILE, n.y * TILE];
      const image = this.fix(scene.add.image(x, y, 'writings', `${NOTES[n.id].look}0`).setOrigin(0.5, FEET).setScale(SPRITE_SCALE * 1.15).setDepth(DEPTH.flat + 1));
      const glint = this.fix(scene.add.image(x, y - 6, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe6b0).setScale(0.7, 0.5).setDepth(DEPTH.overlay - 6));
      this.notes.push({ id: n.id, image, glint, secret: inSecret(d, n.x, n.y) });
    }

    for (const t of d.traps) {
      if (t.kind === 'spikes') {
        for (let ty = t.y0; ty <= t.y1; ty++) {
          for (let tx = t.x0; tx <= t.x1; tx++) {
            const [x, y] = [(tx + 0.5) * TILE, (ty + 0.5) * TILE];
            this.plates.push({ trap: t.id, image: this.prop('spikes0', x, y).setDepth(DEPTH.flat), x, y });
          }
        }
        continue;
      }
      const [x, y] = [((t.x0 + t.x1) / 2) * TILE, t.y0 * TILE];
      // The groove it has worn in the floor says where not to stand.
      this.fix(scene.add.rectangle(x, y, (t.x1 - t.x0 + 0.9) * TILE, 5, 0x050403, 0.55).setDepth(DEPTH.decal));
      const image = this.prop('blade3', x, y - PIVOT * RISE * TILE)
        .setOrigin(0.5, (512 * FEET - PIVOT * RISE * ART_PPM) / 512)
        .setDepth(y + 1);
      const shadow = this.fix(scene.add.image(x, y, 'shadow').setDisplaySize(62, 18).setDepth(DEPTH.decal + 1));
      this.blades.set(t.id, { image, shadow });
    }

    this.balls = this.fix(scene.add.graphics().setDepth(DEPTH.overlay - 2));
    this.chain = this.fix(scene.add.graphics());
  }

  private fix<T extends Phaser.GameObjects.GameObject>(thing: T): T {
    this.fixed.push(thing);
    return thing;
  }

  private prop(frame: string, x: number, y: number): Phaser.GameObjects.Image {
    return this.fix(this.scene.add.image(x, y, 'props', frame).setOrigin(0.5, FEET).setScale(SPRITE_SCALE).setDepth(y));
  }

  /** Takes the whole lot down, for another level to be put up. */
  destroy(): void {
    this.clear();
    for (const id of [...this.drops.keys()]) this.lift(id);
    for (const view of this.anchors.values()) {
      view.image.destroy();
      view.shadow.destroy();
    }
    for (const thing of this.fixed) {
      this.scene.tweens.killTweensOf(thing);
      thing.destroy();
    }
  }

  private hangBars(b: Barrier): void {
    const across = b.x1 > b.x0;
    const bars: Bars = { roomId: b.roomId!, images: [], down: 0, falling: 0, y: [] };
    for (let ty = b.y0; ty <= b.y1; ty++) {
      for (let tx = b.x0; tx <= b.x1; tx++) {
        const [x, y] = [(tx + 0.5) * TILE, (ty + 0.5) * TILE];
        // The slot they drop into is there for anyone who looks where they are going.
        this.fix(this.scene.add.rectangle(x, y, across ? TILE : 7, across ? 7 : TILE, 0x050403, 0.7).setDepth(DEPTH.decal));
        for (let i = 0; i < 4; i++) {
          const off = (i - 1.5) * 14;
          this.fix(this.scene.add.ellipse(x + (across ? off : 0), y + (across ? 0 : off), 6, 5, 0x000000, 0.9).setStrokeStyle(1, 0x5d5346, 0.55).setDepth(DEPTH.decal));
        }
        bars.images.push(this.fix(this.scene.add.image(x, y, 'ironwork', across ? 0 : 1).setOrigin(0.5, FEET).setScale(SPRITE_SCALE).setDepth(y).setVisible(false)));
        bars.y.push(y);
      }
    }
    this.bars.push(bars);
  }

  private moveBars(state: WorldState, dt: number): void {
    for (const b of this.bars) {
      const locked = state.rooms[b.roomId].locked;
      if (b.down === (locked ? 1 : 0)) continue;
      if (locked) {
        b.falling += dt / FALL;
        b.down = Math.min(1, b.falling ** 2);
      } else {
        b.falling = 0;
        b.down = Math.max(0, b.down - dt / HAUL);
      }
      b.images.forEach((image, i) => image.setVisible(b.down > 0).setY(b.y[i] - (1 - b.down) * HUNG).setAlpha(Math.min(1, b.down * 1.8)));
    }
  }

  private drawCracks(): void {
    const g = this.cracks;
    for (const b of this.d.barriers) {
      if (b.kind !== 'cracked') continue;
      const foot = (b.y1 + 1) * TILE;
      const x = ((b.x0 + b.x1 + 1) / 2) * TILE;
      // Points are pixels across and a fraction of the way up. Each crack has a pale edge to catch the light.
      const crack = (points: [number, number][], width: number) => {
        for (const [off, color, alpha] of [
          [1.6, 0xa59a82, 0.3],
          [0, 0x040303, 0.95],
        ]) {
          g.lineStyle(width, color, alpha).beginPath();
          points.forEach(([dx, up], i) => (i ? g.lineTo(x + dx + off, foot - WALL_H * up + off) : g.moveTo(x + dx + off, foot - WALL_H * up + off)));
          g.strokePath();
        }
      };
      crack([[-6, 1], [3, 0.8], [-8, 0.62], [6, 0.44], [-3, 0.26], [9, 0.1], [5, 0]], 3.4);
      crack([[-8, 0.62], [-22, 0.52], [-27, 0.34], [-40, 0.25]], 2.2);
      crack([[6, 0.44], [19, 0.55], [30, 0.5], [41, 0.66]], 2.2);
      crack([[-3, 0.26], [-15, 0.13], [-13, 0]], 1.8);
      crack([[19, 0.55], [23, 0.76], [34, 0.86]], 1.6);
      g.fillStyle(0x040303, 0.9).fillTriangle(x - 9, foot - WALL_H * 0.62, x + 7, foot - WALL_H * 0.44, x - 12, foot - WALL_H * 0.42);
      // Crumbs of mortar on the floor below.
      for (let i = 0; i < 12; i++) g.fillStyle(0x7e7460, 0.6).fillRect(x - 40 + ((i * 37) % 84), foot + 3 + ((i * 13) % 11), 2 + (i % 3) * 1.6, 2.4);
    }
  }

  private clear(): void {
    for (const c of this.chests.values()) {
      c.image.destroy();
      c.shadow.destroy();
    }
    this.chests.clear();
    for (const glow of this.curses.values()) glow.destroy();
    this.curses.clear();
  }

  /** Puts everything back as the given state has it. */
  reset(state: WorldState): void {
    this.clear();
    for (const b of this.bars) {
      b.down = b.falling = 0;
      for (const image of b.images) image.setVisible(false);
    }
    for (const [id, gate] of this.gates) {
      this.scene.tweens.killTweensOf(gate);
      const b = this.d.barriers[id];
      gate
        .setPosition(((b.x0 + b.x1 + 1) / 2) * TILE, (b.y1 + 0.62) * TILE)
        .setCrop()
        .setAlpha(1)
        .setVisible(!state.opened.includes(id));
    }
    this.cracks.setVisible(!this.d.barriers.some((b) => b.kind === 'cracked' && state.opened.includes(b.id)));
    for (const id of [...this.drops.keys()]) this.lift(id);
    for (const c of state.chests) this.chestView(c);
    for (const n of this.notes) this.showNote(n, state, 0);
  }

  /** What has not been read yet catches the light. */
  private showNote(n: (typeof this.notes)[number], state: WorldState, seconds: number): void {
    const there = !n.secret || this.d.barriers.some((b) => b.kind === 'cracked' && state.opened.includes(b.id));
    const unread = !state.read.includes(n.id);
    n.image.setVisible(there).setTint(unread ? 0xffffff : 0x9a9184);
    n.glint.setVisible(there && unread).setAlpha(0.3 + 0.16 * Math.sin(seconds * 2 + n.image.x));
  }

  private lift(id: number): void {
    const view = this.drops.get(id);
    if (!view) return;
    for (const part of view.parts) {
      this.scene.tweens.killTweensOf(part);
      part.destroy();
    }
    this.drops.delete(id);
  }

  private showDrops(state: WorldState, seconds: number): void {
    const there = new Set(state.drops.map((d) => d.item.id));
    for (const id of [...this.drops.keys()]) if (!there.has(id)) this.lift(id);
    for (const d of state.drops) {
      const view = this.drops.get(d.item.id) ?? this.lay(d);
      const breath = Math.sin(seconds * 2 + d.item.id);
      view.glint.setAlpha(0.2 + view.worth * 0.09 + 0.08 * breath);
      view.shaft?.setAlpha(0.16 + view.worth * 0.05 + 0.05 * breath);
    }
  }

  private lay({ item, x: mx, y: my }: Drop): Lying {
    const worth = RARITY_IDS.indexOf(item.rarity);
    const color = RARITY_COLORS[item.rarity];
    // Two in one place lie side by side.
    const x = mx * TILE + ((item.id * 7) % 5) * 5 - 10;
    const y = my * TILE + ((item.id * 11) % 5) * 3 - 6;
    const shadow = this.scene.add.image(x, y + 3, 'shadow').setDisplaySize(44, 20).setDepth(DEPTH.flat + 1);
    const picture = this.scene.add.image(x, y, 'arms', armsPicture(item.base, this.viewer)).setScale(0.36, 0.32).setDepth(DEPTH.flat + 2);
    const light = () => this.scene.add.image(x, y, 'shine').setBlendMode(Phaser.BlendModes.ADD).setTint(color).setDepth(DEPTH.overlay - 6);
    const glint = light().setScale(0.7 + worth * 0.12, 0.5 + worth * 0.08);
    const shaft = worth >= 2 ? light().setScale(0.13, 1.5 + (worth - 2) * 0.5).setY(y - 44 - (worth - 2) * 16) : null;
    // It is flung up, and lands.
    this.scene.tweens.add({ targets: picture, y: { from: y - 34, to: y }, angle: { from: -70, to: 0 }, duration: 420, ease: 'Bounce.Out' });
    const view: Lying = { parts: [shadow, picture, glint, ...(shaft ? [shaft] : [])], glint, shaft, worth };
    this.drops.set(item.id, view);
    return view;
  }

  /** A gate sinks into the floor. A cracked wall is simply gone: the ground is redrawn without it. */
  open(id: number): void {
    const gate = this.gates.get(id);
    if (!gate) {
      if (this.d.barriers[id].kind === 'cracked') this.cracks.setVisible(false);
      return;
    }
    const y = gate.y;
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 2100,
      ease: 'Sine.In',
      onUpdate: (tween) => {
        const down = (tween.getValue() ?? 1) * 80;
        gate.setCrop(0, 0, 512, 390 - down / SPRITE_SCALE).setY(y + down);
      },
      onComplete: () => gate.setVisible(false),
    });
  }

  private chestView(c: Chest): Standing {
    let view = this.chests.get(c.id);
    if (!view) {
      const [x, y] = [c.x * TILE, c.y * TILE];
      view = {
        image: this.scene.add.image(x, y + 8, 'props', 'chest0').setOrigin(0.5, FEET).setScale(SPRITE_SCALE).setDepth(y + 8),
        shadow: this.scene.add.image(x, y + 6, 'shadow').setDisplaySize(76, 34).setDepth(y - 1),
      };
      this.chests.set(c.id, view);
    }
    return view;
  }

  update(state: WorldState, seconds: number, dt: number, shown: Shown[]): void {
    this.moveBars(state, dt);
    for (const c of state.chests) {
      const { image } = this.chestView(c);
      const frame = c.kind === 'fragment' ? (c.open ? 'chest1' : 'chest0') : c.open ? 'chest3' : 'chest2';
      if (image.frame.name !== frame) image.setFrame(frame);
      // A mimic breathes, now and then, for those who look.
      const breath = c.kind === 'mimic' ? Math.max(0, Math.sin(seconds * 1.7)) ** 6 * 0.055 : 0;
      image.setScale(SPRITE_SCALE * (1 + breath * 0.4), SPRITE_SCALE * (1 + breath));
      if (c.kind === 'cursed') this.showCurse(c, seconds);
    }
    if (this.chests.size > state.chests.length) {
      for (const [id, view] of this.chests) {
        if (state.chests.some((c) => c.id === id)) continue;
        view.image.destroy();
        view.shadow.destroy();
        this.chests.delete(id);
      }
    }

    for (const n of this.notes) this.showNote(n, state, seconds);
    this.showDrops(state, seconds);

    const now = state.tick / 60;
    for (const t of this.d.traps) {
      if (t.kind === 'spikes') {
        const { state: spikes, progress } = spikesAt(t, now);
        this.onWarn(t.id, spikes === 'warn', { x: (t.x0 + t.x1 + 1) / 2, y: (t.y0 + t.y1 + 1) / 2 });
        const up = spikes === 'up' && progress < 0.88;
        for (const plate of this.plates) {
          if (plate.trap !== t.id) continue;
          plate.image.setFrame(up ? 'spikes1' : 'spikes0').setDepth(up ? plate.y + 10 : DEPTH.flat);
          plate.image.setX(plate.x + (spikes === 'warn' ? Math.sin(seconds * 90 + plate.x) * 1.6 : 0));
          plate.image.setTint(spikes === 'warn' ? 0xffa48c : up ? 0xffffff : 0xd0d0d0);
        }
      } else {
        const view = this.blades.get(t.id)!;
        const at = bladeAt(t, now);
        const arm = (PIVOT - 0.14) * RISE * TILE;
        view.image.setRotation(-Math.asin(Phaser.Math.Clamp((at.x * TILE - view.image.x) / arm, -1, 1)));
        view.shadow.setX(at.x * TILE);
      }
    }

    if (this.hatch) {
      this.hatch.setFrame(state.exitOpen ? 'hatch1' : 'hatch0');
      this.hatchGlow!.setVisible(state.exitOpen).setAlpha(0.5 + 0.18 * Math.sin(seconds * 2.2));
    }
    this.drawShells(state);
    this.drawAnchors(shown);
    this.drawWakes(shown, seconds);
  }

  /** A cursed chest says so: dark wood, and a red breath about it until someone has been fool enough. */
  private showCurse(c: Chest, seconds: number): void {
    const { image } = this.chestView(c);
    image.setTint(c.open ? 0x8a7078 : 0xb0687a);
    let glow = this.curses.get(c.id);
    if (!glow) this.curses.set(c.id, (glow = this.scene.add.image(image.x, image.y - 18, 'shine').setBlendMode(Phaser.BlendModes.ADD).setTint(0xb01c30).setScale(1.15, 0.9).setDepth(DEPTH.overlay - 6)));
    glow.setAlpha(c.open ? 0 : 0.34 + 0.2 * Math.sin(seconds * 2.6));
  }

  private drawShells(state: WorldState): void {
    const g = this.balls;
    g.clear();
    for (const s of state.shells) {
      if (s.body || s.left > BALL_SEEN) continue; // the dead burst where they lie
      const up = (s.left / BALL_SEEN) ** 1.2 * 520;
      const [x, y] = [s.x * TILE, s.y * TILE - up];
      g.lineStyle(9, 0xffb468, 0.14).lineBetween(x, y - 90, x, y);
      g.fillStyle(0x0d0b0b, 1).fillCircle(x, y, 9).fillStyle(0x8d8478, 0.8).fillCircle(x - 3, y - 3, 2.6);
    }
  }

  private drawAnchors(shown: Shown[]): void {
    this.chain.clear();
    for (const { e, x, y } of shown) {
      if (e.kind !== 'enemy' || e.type !== 'dutchman') continue;
      const at = e.action === 'attack' ? anchorAt(e, attackOf(e), e.actionTime) : null;
      let view = this.anchors.get(e.id);
      if (!at) {
        view?.image.setVisible(false);
        view?.shadow.setVisible(false);
        continue;
      }
      if (!view) {
        view = {
          image: this.scene.add.image(0, 0, 'anchor').setOrigin(0.5, FEET).setScale(SPRITE_SCALE),
          shadow: this.scene.add.image(0, 0, 'shadow').setDisplaySize(64, 34),
        };
        this.anchors.set(e.id, view);
      }
      const [ax, ay] = [at.x * TILE + x - e.x * TILE, at.y * TILE + y - e.y * TILE];
      const angle = Math.atan2(ay - y, ax - x);
      const facing = ((Math.round((angle / TAU) * 16) % 16) + 16) % 16;
      view.image
        .setVisible(true)
        .setFrame(`fly_${facing}_0`)
        .setPosition(ax, ay - 40)
        .setDepth(ay + 1);
      view.shadow
        .setVisible(true)
        .setPosition(ax, ay)
        .setDepth(DEPTH.decal + 7);

      // The chain, link by link from his hand, sagging when it is short.
      const g = this.chain.setDepth(Math.max(y, ay) - 0.5);
      const [hx, hy] = [x + Math.cos(angle) * 20, y + Math.sin(angle) * 14 - 58];
      const length = Math.hypot(ax - hx, ay - 40 - hy);
      const links = Math.max(2, Math.round(length / 9));
      for (let i = 0; i < links; i++) {
        const k = (i + 0.5) / links;
        const sag = Math.sin(k * Math.PI) * Math.max(0, 16 - length * 0.03);
        const [lx, ly] = [hx + (ax - hx) * k, hy + (ay - 40 - hy) * k + sag];
        g.lineStyle(i % 2 ? 2.4 : 4, i % 2 ? 0x2a2320 : 0x5c4c40, 1).lineBetween(
          lx - (Math.cos(angle) * length) / links / 1.8,
          ly - (Math.sin(angle) * length) / links / 1.8,
          lx + (Math.cos(angle) * length) / links / 1.8,
          ly + (Math.sin(angle) * length) / links / 1.8,
        );
      }
    }
  }

  /** Rings behind anyone wading, and bubbles over anyone lying in wait. */
  private drawWakes(shown: Shown[], seconds: number): void {
    for (const { e, x, y } of shown) {
      if (e.action === 'dead' || !this.inWater(e)) continue;
      const sunk = e.action === 'sunk';
      if ((!sunk && !e.moving) || seconds < (this.wakes.get(e.id) ?? 0)) continue;
      this.wakes.set(e.id, seconds + (sunk ? 1.1 + ((e.id * 0.37 + seconds) % 0.8) : 0.24));
      const ring = this.scene.add
        .ellipse(x + (sunk ? Math.sin(seconds * 9) * 9 : 0), y, 26, 17)
        .setStrokeStyle(1.6, 0xa9c4c4, sunk ? 0.5 : 0.4)
        .setDepth(DEPTH.decal + 2)
        .setScale(0.4);
      this.scene.tweens.add({ targets: ring, scale: sunk ? 1.5 : 2, alpha: 0, duration: sunk ? 1100 : 700, onComplete: () => ring.destroy() });
      if (!sunk) continue;
      for (let i = 0; i < 3; i++) {
        const bubble = this.scene.add
          .circle(x - 6 + i * 6, y + (i % 2) * 4, 1.6 + (i % 2))
          .setStrokeStyle(1, 0xc6dada, 0.7)
          .setDepth(DEPTH.decal + 3);
        this.scene.tweens.add({ targets: bubble, y: bubble.y - 7, alpha: 0, delay: i * 130, duration: 600, onComplete: () => bubble.destroy() });
      }
    }
  }

  inWater(e: { x: number; y: number }): boolean {
    return this.d.tiles[Math.floor(e.y) * this.d.width + Math.floor(e.x)] === Tile.Water;
  }
}
