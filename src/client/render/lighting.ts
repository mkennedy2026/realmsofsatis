/**
 * Torchlight. Each fixed light is worked out once, the first time anyone comes near it,
 * with walls and pillars casting shadows. Every frame the lights in view are added together,
 * flickering, into a small picture of the screen that is then multiplied over the world.
 */
import Phaser from 'phaser';
import { type Dungeon, type LightSource, Tile, inSecret, tileAt } from '../../sim/dungeon/types';
import { DEPTH, TILE, WALL_H } from '../config';
import { isOpen, veiled, wallHeight } from './ground';
import { continueUntil, finish, near, type View, type Work } from './slices';

/** Light map pixels per world pixel. */
const LM = 1 / 6;
/** Light map pixels beyond the edge of the screen, for when it shakes. */
const EDGE = 5;
/** How far beyond its reach a light is worked out in good time, and how many milliseconds a frame that may take. */
const SOON = 8 * TILE;
const SPARE = 1.5;

interface Kind {
  radius: number;
  color: [number, number, number];
  flicker: number;
}

const KINDS: Record<LightSource['kind'], Kind> = {
  torch: { radius: 6.4, color: [318, 196, 118], flicker: 0.13 },
  brazier: { radius: 6.2, color: [312, 176, 96], flicker: 0.11 },
  campfire: { radius: 6.8, color: [312, 164, 82], flicker: 0.16 },
  lantern: { radius: 5.2, color: [286, 198, 122], flicker: 0.05 },
  moon: { radius: 9.5, color: [96, 122, 172], flicker: 0 },
};

/** What can be seen where no flame reaches: dim and cold, never pitch black. */
const AMBIENT = 0x3c3a46;

interface Pillar {
  x: number;
  y: number;
  r: number;
}

interface Lamp {
  key: string;
  /** World pixels. */
  x: number;
  y: number;
  r: number;
  flicker: number;
  phase: number;
  secret: boolean;
  /** What is left to do before it can be shown. */
  work: Work | null;
}

type Surface = { x: number; y: number; factor: number; shadowed: boolean } | null;

export class Lighting {
  private rt: Phaser.GameObjects.RenderTexture | null = null;
  private readonly lights: Lamp[] = [];
  /** Whether the lights in secret rooms are to be seen. */
  revealed = false;
  private readonly occluders: Pillar[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    dungeon: Dungeon,
  ) {
    for (const p of dungeon.props) {
      if (p.kind === 'pillar' || p.kind === 'mast') this.occluders.push({ x: p.x, y: p.y, r: 0.36 });
    }
    const outside = veiled(dungeon);
    dungeon.lights.forEach((light, i) => {
      const kind = KINDS[light.kind];
      const secret = inSecret(dungeon, light.x, light.y);
      const lamp: Lamp = { key: `light_${i}`, x: light.x * TILE, y: light.y * TILE, r: kind.radius * TILE, flicker: kind.flicker, phase: i * 2.399, secret, work: null };
      // The known lights must not show that there is a room behind the wall.
      lamp.work = this.bake(light, lamp.key, secret ? dungeon : outside);
      this.lights.push(lamp);
    });
    this.playerGlow('glow_player', 5.6, [196, 180, 160]);
    this.playerGlow('glow_spark', 3.2, [235, 130, 60]);
  }

  destroy(): void {
    this.rt?.destroy();
    for (const l of this.lights) if (this.scene.textures.exists(l.key)) this.scene.textures.remove(l.key);
  }

  /** The picture of the light on the screen, made anew when the screen changes size. */
  private sheet(view: View): Phaser.GameObjects.RenderTexture {
    const w = Math.ceil(view.width * LM) + EDGE * 2 + 1;
    const h = Math.ceil(view.height * LM) + EDGE * 2 + 1;
    if (this.rt?.width === w && this.rt.height === h) return this.rt;
    this.rt?.destroy();
    this.rt = this.scene.add.renderTexture(0, 0, w, h).setOrigin(0).setScale(1 / LM).setDepth(DEPTH.light);
    this.rt.setBlendMode(Phaser.BlendModes.MULTIPLY);
    return this.rt;
  }

  /** What is seen at a point of the screen, and where in the world it stands. */
  private surface(d: Dungeon, px: number, py: number): Surface {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    // Raised walls further south are drawn over whatever is behind them.
    for (let r = ty + 2; r >= ty; r--) {
      const h = wallHeight(d, tx, r);
      if (!h) continue;
      const capTop = r * TILE - h;
      const faceTop = capTop + TILE;
      const bottom = (r + 1) * TILE;
      if (py >= faceTop && py < bottom && isOpen(d, tx, r + 1)) {
        return { x: px / TILE, y: r + 1 + 0.08, factor: 0.55 + 0.45 * Math.min(1, (py - faceTop) / WALL_H + 0.25), shadowed: true };
      }
      if (py >= capTop && py < faceTop) return { x: px / TILE, y: (py + h) / TILE, factor: 0.42, shadowed: false };
    }
    const t = tileAt(d, tx, ty);
    if (t === Tile.Void || t === Tile.Wall) return null;
    return { x: px / TILE, y: py / TILE, factor: 1, shadowed: true };
  }

  private sees(d: Dungeon, ax: number, ay: number, bx: number, by: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    let tx = Math.floor(ax);
    let ty = Math.floor(ay);
    const ex = Math.floor(bx);
    const ey = Math.floor(by);
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const ddx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const ddy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    let mx = dx !== 0 ? (dx > 0 ? tx + 1 - ax : ax - tx) * ddx : Infinity;
    let my = dy !== 0 ? (dy > 0 ? ty + 1 - ay : ay - ty) * ddy : Infinity;
    for (let guard = 0; guard < 64; guard++) {
      if (!isOpen(d, tx, ty)) return false;
      if (tx === ex && ty === ey) return true;
      if (mx < my) {
        mx += ddx;
        tx += sx;
      } else {
        my += ddy;
        ty += sy;
      }
    }
    return false;
  }

  private blockedByPillar(pillars: Pillar[], ax: number, ay: number, bx: number, by: number): number {
    let light = 1;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    for (const o of pillars) {
      const t = ((o.x - ax) * dx + (o.y - ay) * dy) / len2;
      if (t <= 0 || t >= 1) continue;
      const gap = Math.hypot(ax + dx * t - o.x, ay + dy * t - o.y) - o.r;
      // The pillar itself stays lit; only what lies beyond it falls into shadow.
      if (Math.hypot(bx - o.x, by - o.y) < o.r + 0.2) continue;
      light *= gap < -0.1 ? 0.35 : gap < 0.12 ? 0.35 + ((gap + 0.1) / 0.22) * 0.65 : 1;
    }
    return light;
  }

  private *bake(light: LightSource, key: string, dungeon: Dungeon): Work {
    const kind = KINDS[light.kind];
    const radius = kind.radius * TILE;
    const pillars = this.occluders.filter((o) => Math.hypot(o.x - light.x, o.y - light.y) < kind.radius + 1);
    const size = Math.ceil(radius * 2 * LM);
    const left = light.x * TILE - radius;
    const top = light.y * TILE - radius;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const offsets = [
      [0, 0],
      [-0.22, 0],
      [0.22, 0],
      [0, -0.08],
      [0, 0.22],
    ];
    for (let j = 0; j < size; j++) {
      if (j % 6 === 5) yield;
      for (let i = 0; i < size; i++) {
        const at = (j * size + i) * 4;
        img.data[at + 3] = 255;
        const px = left + (i + 0.5) / LM;
        const py = top + (j + 0.5) / LM;
        const s = this.surface(dungeon, px, py);
        if (!s) continue;
        const off = Math.hypot(s.x - light.x, s.y - light.y) / kind.radius;
        if (off >= 1) continue;
        let v = Math.pow(1 - off * off, 2.1) * s.factor;
        if (s.shadowed) {
          let seen = 0;
          for (const [ox, oy] of offsets) if (this.sees(dungeon, light.x + ox, light.y + oy, s.x, s.y)) seen++;
          v *= seen / offsets.length;
          if (v > 0) v *= this.blockedByPillar(pillars, light.x, light.y, s.x, s.y);
        }
        img.data[at] = Math.min(255, kind.color[0] * v);
        img.data[at + 1] = Math.min(255, kind.color[1] * v);
        img.data[at + 2] = Math.min(255, kind.color[2] * v);
      }
    }
    ctx.putImageData(img, 0, 0);
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    this.scene.textures.addCanvas(key, canvas);
  }

  private playerGlow(key: string, radiusM: number, color: [number, number, number]): void {
    if (this.scene.textures.exists(key)) return;
    const r = Math.ceil(radiusM * TILE * LM);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = r * 2;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, r * 2, r * 2);
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    const rgb = (k: number) => `rgb(${color.map((c) => Math.round(c * k)).join(',')})`;
    g.addColorStop(0, rgb(1));
    g.addColorStop(0.35, rgb(0.62));
    g.addColorStop(0.7, rgb(0.2));
    g.addColorStop(1, rgb(0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
    this.scene.textures.addCanvas(key, canvas);
  }

  /** 0..1 brightness wobble for a light, shared with its flame and glow. */
  static flicker(seconds: number, phase: number): number {
    return (
      0.5 * Math.sin(seconds * 9.1 + phase) + 0.3 * Math.sin(seconds * 17.3 + phase * 2.1) + 0.2 * Math.sin(seconds * 31.7 + phase * 0.7)
    );
  }

  /** sparks: fire on the move, in world pixels; size 1 lights as far as a small lamp. */
  update(seconds: number, view: View, players: { x: number; y: number }[], sparks: { x: number; y: number; size: number }[] = []): void {
    const until = performance.now() + SPARE;
    const rt = this.sheet(view);
    // Moved by whole pixels of its own, or the light would crawl over the floor as you walk.
    const left = Math.floor(view.x * LM) - EDGE;
    const top = Math.floor(view.y * LM) - EDGE;
    rt.setPosition(left / LM, top / LM);
    rt.clear();
    rt.fill(AMBIENT, 1);
    const add = (key: string, x: number, y: number, more: { alpha?: number; scale?: number }) => rt.stamp(key, undefined, x * LM - left, y * LM - top, { ...more, blendMode: Phaser.BlendModes.SCREEN });
    for (const l of this.lights) {
      if (l.secret && !this.revealed) continue;
      const [x0, y0, x1, y1] = [l.x - l.r, l.y - l.r, l.x + l.r, l.y + l.r];
      const seen = near(view, x0, y0, x1, y1, EDGE / LM);
      if (l.work) {
        if (seen) finish(l.work);
        else if (!near(view, x0, y0, x1, y1, SOON) || performance.now() >= until || !continueUntil(l.work, until)) continue;
        l.work = null;
      }
      if (seen) add(l.key, l.x, l.y, { alpha: 1 - l.flicker * (0.5 + 0.5 * Lighting.flicker(seconds, l.phase)) });
    }
    for (const p of players) add('glow_player', p.x, p.y - TILE * 0.4, {});
    for (const s of sparks) add('glow_spark', s.x, s.y - TILE * 0.3, { scale: s.size });
    rt.render();
  }
}
