/** Furniture, hangings, fires and the pine wood. */
import Phaser from 'phaser';
import { type Dungeon, type Prop, Tile, inSecret, isFloor, tileAt } from '../../sim/dungeon/types';
import { DEPTH, SPRITE_SCALE, TILE } from '../config';
import { Lighting } from './lighting';
import { near, type View } from './slices';

const FLAT = new Set(['bones', 'rubble', 'bedroll', 'ropecoil']);
const HUNG = new Set(['banner', 'chains']);
/** Things tall enough to hide someone standing behind them. */
const TALL = new Set(['pillar', 'throne', 'pine', 'deadtree', 'sarcophagus', 'weaponrack', 'mast', 'ribs', 'helm']);

interface Flame {
  sprite: Phaser.GameObjects.Sprite;
  glow: Phaser.GameObjects.Image;
  size: number;
  phase: number;
}

type Drawn = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

/** Everything that stands on one patch of the map. Only what is near the screen is drawn or thought about. */
interface Plot {
  x: number;
  y: number;
  shown: boolean;
  things: Drawn[];
  tall: Drawn[];
  flames: Flame[];
  ripples: { image: Phaser.GameObjects.Image; phase: number }[];
  mists: { image: Phaser.GameObjects.Image; x: number; phase: number }[];
}

const PLOT = 8 * TILE;
/** How far the largest of them reaches beyond the plot its foot is on. */
const OVERHANG = 5 * TILE;

export interface Scenery {
  /** Shows what is near the screen, fades anything standing in front of the given point, and animates the fires. */
  update(seconds: number, view: View, focus: { x: number; y: number }): void;
  /** Shows or hides whatever stands in a secret room. */
  reveal(on: boolean): void;
  destroy(): void;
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

/** A few bright strokes, for light moving on water. */
function makeRipple(scene: Phaser.Scene): void {
  if (scene.textures.exists('ripple')) return;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = 'rgba(190,220,220,0.9)';
  ctx.lineCap = 'round';
  for (const [x, y, w, thick] of [
    [8, 9, 26, 1.6],
    [28, 17, 30, 2],
    [12, 25, 18, 1.3],
  ]) {
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w / 2, y - 4, x + w, y);
    ctx.stroke();
  }
  scene.textures.addCanvas('ripple', canvas);
}

export function addScenery(scene: Phaser.Scene, d: Dungeon): Scenery {
  makeSpot(scene, 'glow', 128, 'rgba(255,150,60,0.55)', 'rgba(255,110,30,0)');
  makeSpot(scene, 'shine', 128, 'rgba(255,255,255,0.5)', 'rgba(255,255,255,0)'); // the same without a colour of its own
  if (!scene.anims.exists('burn')) {
    scene.anims.create({ key: 'burn', frames: scene.anims.generateFrameNumbers('flame', { start: 0, end: 9 }), frameRate: 14, repeat: -1 });
  }

  const plots = new Map<string, Plot>();
  const secret: Drawn[] = [];
  const frames = scene.textures.get('props');
  let fires = 0;

  const plotAt = (x: number, y: number): Plot => {
    const [cx, cy] = [Math.floor(x / PLOT), Math.floor(y / PLOT)];
    const key = `${cx}_${cy}`;
    let plot = plots.get(key);
    if (!plot) plots.set(key, (plot = { x: cx * PLOT, y: cy * PLOT, shown: true, things: [], tall: [], flames: [], ripples: [], mists: [] }));
    return plot;
  };
  /** Notes where something stands, so that it can be put away when nobody is near. */
  const stand = <T extends Drawn>(thing: T): T => {
    plotAt(thing.x, thing.y).things.push(thing);
    return thing;
  };

  const place = (frame: string, x: number, y: number, depth: number, scale = 1, sheet = 'props') =>
    stand(
      scene.add
        .image(x, y, sheet, frame)
        .setOrigin(0.5, 0.75)
        .setScale(SPRITE_SCALE * scale)
        .setDepth(depth),
    );

  const frameFor = (p: Prop) => {
    if (p.kind === 'pillar') return 'pillar';
    const wanted = `${p.kind}${p.variant}`;
    return frames.has(wanted) ? wanted : `${p.kind}0`;
  };

  const fire = (x: number, y: number, depth: number, size: number) => {
    const glow = stand(scene.add.image(x, y - 34 * size, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setScale(size * 1.3));
    const sprite = stand(scene.add.sprite(x, y, 'flame').setOrigin(0.5, 0.94).setScale(size).setDepth(depth + 0.5));
    sprite.play({ key: 'burn', startFrame: fires % 10 });
    if (inSecret(d, x / TILE, y / TILE)) secret.push(glow, sprite);
    plotAt(x, y).flames.push({ sprite, glow, size, phase: fires++ * 1.93 });
  };

  for (const p of d.props) {
    const x = p.x * TILE;
    const y = p.y * TILE;
    const depth = FLAT.has(p.kind) ? DEPTH.flat : HUNG.has(p.kind) ? DEPTH.wallDecor : y;
    const image = p.kind === 'trader' ? place('trader', x, y, depth, 1, 'relics') : place(frameFor(p), x, y, depth);
    if (TALL.has(p.kind)) plotAt(x, y).tall.push(image);
    if (inSecret(d, p.x, p.y)) secret.push(image);
    if (p.kind === 'lantern') stand(scene.add.image(x + 16, y - 40, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 0.1).setScale(0.62).setAlpha(0.6));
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
    const sconce = place('sconce0', x, y, DEPTH.wallDecor);
    if (inSecret(d, light.x, light.y)) secret.push(sconce);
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
      plotAt(x, y).tall.push(tree);
    }
  }

  // Water: light catching on it, and a mist lying over it here and there.
  makeRipple(scene);
  makeSpot(scene, 'mist', 256, 'rgba(176,196,200,0.5)', 'rgba(150,176,184,0)');
  for (let ty = 0; ty < d.height; ty++) {
    for (let tx = 0; tx < d.width; tx++) {
      if (tileAt(d, tx, ty) !== Tile.Water) continue;
      const x = (tx + 0.2 + hash(tx, ty, 7) * 0.6) * TILE;
      const y = (ty + 0.2 + hash(tx, ty, 8) * 0.6) * TILE;
      if (hash(tx, ty, 9) < 0.8) {
        const image = stand(scene.add.image(x, y, 'ripple').setDepth(DEPTH.decal + 1).setScale(0.6 + hash(tx, ty, 10) * 0.7, 0.5));
        plotAt(x, y).ripples.push({ image, phase: hash(tx, ty, 11) * 20 });
      }
      if (hash(tx, ty, 12) < 0.16) {
        const image = stand(scene.add.image(x, y - 20, 'mist').setDepth(DEPTH.light - 20).setScale(1.5 + hash(tx, ty, 13), 0.62));
        plotAt(x, y - 20).mists.push({ image, x, phase: hash(tx, ty, 14) * 20 });
      }
    }
  }

  const reveal = (on: boolean) => {
    for (const image of secret) image.setVisible(on);
  };
  reveal(false);

  return {
    reveal,
    destroy() {
      for (const plot of plots.values()) for (const thing of plot.things) thing.destroy();
      plots.clear();
    },
    update(seconds, view, focus) {
      for (const plot of plots.values()) {
        const shown = near(view, plot.x, plot.y, plot.x + PLOT, plot.y + PLOT, OVERHANG);
        if (shown !== plot.shown) {
          plot.shown = shown;
          for (const thing of plot.things) thing[shown ? 'addToDisplayList' : 'removeFromDisplayList']();
        }
        if (shown) animate(plot, seconds, focus);
      }
    },
  };
}

function animate(plot: Plot, seconds: number, focus: { x: number; y: number }): void {
  for (const image of plot.tall) {
    const w = (image.width * image.scaleX) / 2;
    const h = image.height * image.scaleY;
    // The frame is a generous virtual canvas, so test against the middle of it.
    const hides = image.depth > focus.y && Math.abs(focus.x - image.x) < w * 0.22 && focus.y > image.y - h * 0.5 && focus.y - image.y < 0;
    const target = hides ? 0.42 : 1;
    if (image.alpha !== target) image.setAlpha(Phaser.Math.Linear(image.alpha, target, 0.15));
  }
  for (const r of plot.ripples) {
    r.image.setAlpha(0.05 + 0.2 * Math.max(0, Math.sin(seconds * 0.9 + r.phase)) ** 2).setX(r.image.x + Math.sin(seconds * 0.7 + r.phase) * 0.05);
  }
  for (const m of plot.mists) m.image.setX(m.x + Math.sin(seconds * 0.13 + m.phase) * 70).setAlpha(0.13 + 0.06 * Math.sin(seconds * 0.31 + m.phase * 2));
  for (const f of plot.flames) {
    const w = Lighting.flicker(seconds, f.phase);
    f.sprite.setScale(f.size * (1 + w * 0.05), f.size * (1 + w * 0.14));
    f.glow.setAlpha(0.42 + w * 0.12);
  }
}
