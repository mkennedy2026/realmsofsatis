/** One actor on screen: its animated figure and the shadow at its feet. */
import Phaser from 'phaser';
import { FADE_TIME, RISE_TIME } from '../../sim/ai';
import { CLASSES } from '../../sim/data/classes';
import { dist } from '../../sim/math';
import type { Entity } from '../../sim/types';
import { RISE, SPRITE_SCALE, TILE } from '../config';
import { frameName, sheetOf } from './frames';

/** Rough height of each figure in metres, for placing health bars. */
export const HEIGHT: Record<string, number> = { knight: 1.9, paladin: 1.9, mage: 1.85, archer: 1.8, skeleton: 1.75, bandit: 1.75, crossbow: 1.75, armored: 2.15, warlord: 2.6, mimic: 1.35, sailor: 1.75, dutchman: 2.5 };

export function headHeight(e: Entity): number {
  return HEIGHT[sheetOf(e)] * RISE * TILE + 16;
}

/** Pixels of leg that wading hides. */
const WADE = 9;

export class ActorView {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly ring?: Phaser.GameObjects.Ellipse;
  /** The cold light that hangs about the Dutchman. */
  private readonly aura?: Phaser.GameObjects.Image;
  /** 0 when faded into the fog, 1 when all there. */
  private solid = 1;
  /** Pixels hidden under water at the moment. */
  private wet = -1;
  private flash = 0;
  private lastFrame = '';

  constructor(scene: Phaser.Scene, e: Entity, isLocal: boolean) {
    this.shadow = scene.add.image(0, 0, 'shadow').setDisplaySize(e.radius * TILE * 2.7, e.radius * TILE * 1.7);
    this.sprite = scene.add.sprite(0, 0, sheetOf(e)).setOrigin(0.5, 0.75).setScale(SPRITE_SCALE);
    if (e.kind === 'enemy' && e.type === 'dutchman') {
      this.aura = scene.add.image(0, 0, 'mist').setBlendMode(Phaser.BlendModes.ADD).setTint(0x3f8f8c).setScale(0.75, 0.85);
    }
    if (isLocal) {
      // Find yourself in a dark room.
      this.ring = scene.add.ellipse(0, 0, e.radius * TILE * 2.5, e.radius * TILE * 1.7).setStrokeStyle(1.5, 0xc9b27a, 0.5);
    }
  }

  hit(): void {
    this.flash = 0.09;
  }

  update(e: Entity, pos: { x: number; y: number }, seconds: number, dt: number, inWater = false): void {
    const x = pos.x * TILE;
    const y = pos.y * TILE;
    const frame = frameName(e, seconds);
    if (frame !== this.lastFrame) {
      this.sprite.setFrame(frame);
      this.lastFrame = frame;
    }
    const dead = e.action === 'dead';
    // Bodies lie flat: the living walk over them.
    const stepping = e.kind === 'player' && e.action === 'roll' && CLASSES[e.classId].roll.step === true;
    this.solid = stepping ? 0.12 : e.action === 'vanish' ? Math.max(0, 1 - e.actionTime / FADE_TIME) : Math.min(1, this.solid + dt * (e.kind === 'player' ? 9 : 5));
    const under = e.action === 'sunk' ? 1 : e.action === 'rise' ? 1 - Math.min(1, e.actionTime / RISE_TIME) ** 0.7 : 0;
    // Water hides the feet: draw the figure lower, and cut off what is below the surface.
    const sink = Math.round(under * HEIGHT[sheetOf(e)] * RISE * TILE + (inWater && !dead && e.action !== 'roll' ? WADE : 0));
    if (sink !== this.wet) {
      this.wet = sink;
      if (sink) this.sprite.setCrop(0, 0, 512, Math.max(1, 388 - sink / SPRITE_SCALE));
      else this.sprite.setCrop();
    }
    this.sprite.setAlpha(this.solid).setVisible(e.action !== 'sunk' && this.solid > 0);
    this.sprite.setPosition(x, y + sink).setDepth(dead ? y - TILE : y);
    this.shadow.setPosition(x, y + 2).setDepth(dead ? y - TILE - 1 : y - 1);
    this.shadow.setAlpha(dead ? Math.max(0, 0.6 - e.actionTime) : 0.8 * this.solid * (1 - under));
    this.aura
      ?.setPosition(x, y - 44)
      .setDepth(y - 0.4)
      .setAlpha(dead ? Math.max(0, 0.6 - e.actionTime * 0.4) : this.solid * (0.52 + 0.1 * Math.sin(seconds * 2.4)));
    this.ring?.setPosition(x, y + 2).setDepth(y - 0.5).setVisible(!dead);

    this.flash -= dt;
    if (this.flash > 0) this.sprite.setTint(0x541c12).setTintMode(Phaser.TintModes.ADD);
    else {
      const worn = dead ? Math.max(130, 255 - Math.max(0, e.actionTime - 2) * 60) : 255;
      const cold = e.kind === 'enemy' && e.chill > 0 && !dead;
      this.sprite.setTint(cold ? 0x8fa9c4 : Phaser.Display.Color.GetColor(worn, worn, worn)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  near(x: number, y: number): number {
    return dist(this.sprite.x, this.sprite.y, x, y);
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.aura?.destroy();
    this.ring?.destroy();
  }
}
