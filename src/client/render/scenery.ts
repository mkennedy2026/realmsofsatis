/** Furniture, hangings, fires and the pine wood. */
import Phaser from 'phaser';
import { type Dungeon, type Prop, Tile, isFloor, tileAt } from '../../sim/dungeon/types';
import { DEPTH, SPRITE_SCALE, TILE } from '../config';
import { Lighting } from './lighting';

const FLAT = new Set(['bones', 'rubble', 'bedroll']);
const HUNG = new Set(['banner', 'chains']);
/** Things tall enough to hide someone standing behind them. */
const TALL = new Set(['pillar', 'throne', 'pine', 'deadtree', 'sarcophagus', 'weaponrack']);

interface Flame {
  sprite: Phaser.GameObjects.Sprite;
  glow: Phaser.GameObjects.Image;
  size: number;
  phase: number;
}

export interface Scenery {
  /** Fades anything standing in front of the given point, then animates the fires. */
  update(seconds: number, focus: { x: number; y: number }): void;
}

/** A soft round spot, used for glows and shadows. */
export function makeSpot(scene: Phaser.Scene, key: string, size: number, inner: string, outer: string): void {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  scene.textures.addCanvas(key, canvas);
}

/** Stable pseudo-random number for a tile, so the wood looks the same every visit. */
function hash(x: number, y: number, k: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

export function addScenery(scene: Phaser.Scene, d: Dungeon): Scenery {
  makeSpot(scene, 'glow', 128, 'rgba(255,150,60,0.55)', 'rgba(255,110,30,0)');
  if (!scene.anims.exists('burn')) {
    scene.anims.create({ key: 'burn', frames: scene.anims.generateFrameNumbers('flame', { start: 0, end: 9 }), frameRate: 14, repeat: -1 });
  }

  const tall: Phaser.GameObjects.Image[] = [];
  const flames: Flame[] = [];
  const frames = scene.textures.get('props');

  const place = (frame: string, x: number, y: number, depth: number, scale = 1) =>
    scene.add
      .image(x, y, 'props', frame)
      .setOrigin(0.5, 0.75)
      .setScale(SPRITE_SCALE * scale)
      .setDepth(depth);

  const frameFor = (p: Prop) => {
    if (p.kind === 'pillar') return 'pillar';
    const wanted = `${p.kind}${p.variant}`;
    return frames.has(wanted) ? wanted : `${p.kind}0`;
  };

  const fire = (x: number, y: number, depth: number, size: number) => {
    const glow = scene.add.image(x, y - 34 * size, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setScale(size * 1.3);
    const sprite = scene.add.sprite(x, y, 'flame').setOrigin(0.5, 0.94).setScale(size).setDepth(depth + 0.5);
    sprite.play({ key: 'burn', startFrame: flames.length % 10 });
    flames.push({ sprite, glow, size, phase: flames.length * 1.93 });
  };

  for (const p of d.props) {
    const x = p.x * TILE;
    const y = p.y * TILE;
    const depth = FLAT.has(p.kind) ? DEPTH.flat : HUNG.has(p.kind) ? DEPTH.wallDecor : y;
    const image = place(frameFor(p), x, y, depth);
    if (TALL.has(p.kind)) tall.push(image);
    if (p.kind === 'brazier') {
      fire(x - 5, y - 33, y + 0.1, 0.42);
      fire(x + 6, y - 32, y + 0.2, 0.32);
    }
    if (p.kind === 'campfire') {
      fire(x - 8, y - 2, y + 0.1, 0.4);
      fire(x + 5, y, y + 0.2, 0.55);
      fire(x + 1, y - 8, y + 0.05, 0.35);
    }
  }

  for (const light of d.lights) {
    if (light.kind !== 'torch') continue;
    const x = light.x * TILE;
    const y = (light.y - 0.12) * TILE;
    place('sconce0', x, y, DEPTH.wallDecor);
    fire(x, y - 56, DEPTH.wallDecor + 1, 0.36);
  }

  // The wood: thick away from the road, thinner where crowns would cover it.
  for (let ty = 0; ty < d.height; ty++) {
    for (let tx = 0; tx < d.width; tx++) {
      if (tileAt(d, tx, ty) !== Tile.Forest) continue;
      let shading = 0; // how close open ground lies to the north
      for (let dy = 1; dy <= 4 && !shading; dy++) {
        if (isFloor(d, tx - 1, ty - dy) || isFloor(d, tx, ty - dy) || isFloor(d, tx + 1, ty - dy)) shading = dy;
      }
      const pick = hash(tx, ty, 1);
      const x = (tx + 0.5 + (hash(tx, ty, 2) - 0.5) * 0.7) * TILE;
      const y = (ty + 0.5 + (hash(tx, ty, 3) - 0.5) * 0.7) * TILE;
      if (shading && shading < 4) {
        if (pick < 0.07) place(`rock${pick < 0.035 ? 0 : 1}`, x, y, y, 0.7);
        continue;
      }
      if (pick > 0.5) continue;
      const kind = hash(tx, ty, 4);
      const frame = kind > 0.96 ? 'deadtree0' : `pine${Math.floor(kind * 3.1) % 3}`;
      const tree = place(frame, x, y, y, 0.85 + hash(tx, ty, 5) * 0.3);
      const tone = 150 + Math.floor(hash(tx, ty, 6) * 90);
      tree.setTint(Phaser.Display.Color.GetColor(tone, tone, tone));
      tall.push(tree);
    }
  }

  return {
    update(seconds, focus) {
      for (const image of tall) {
        const w = (image.width * image.scaleX) / 2;
        const h = image.height * image.scaleY;
        // The frame is a generous virtual canvas, so test against the middle of it.
        const hides =
          image.depth > focus.y && Math.abs(focus.x - image.x) < w * 0.22 && focus.y > image.y - h * 0.5 && focus.y - image.y < 0;
        const target = hides ? 0.42 : 1;
        if (image.alpha !== target) image.setAlpha(Phaser.Math.Linear(image.alpha, target, 0.15));
      }
      for (const f of flames) {
        const w = Lighting.flicker(seconds, f.phase);
        f.sprite.setScale(f.size * (1 + w * 0.05), f.size * (1 + w * 0.14));
        f.glow.setAlpha(0.42 + w * 0.12);
      }
    },
  };
}
