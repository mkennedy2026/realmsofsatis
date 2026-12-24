/** One actor on screen: its animated figure and the shadow at its feet. */
import Phaser from 'phaser';
import { dist } from '../../sim/math';
import type { Entity } from '../../sim/types';
import { RISE, SPRITE_SCALE, TILE } from '../config';
import { frameName, sheetOf } from './frames';

/** Rough height of each figure in metres, for placing health bars. */
export const HEIGHT: Record<string, number> = { knight: 1.9, skeleton: 1.75, bandit: 1.75, crossbow: 1.75, armored: 2.15, warlord: 2.6 };

export function headHeight(e: Entity): number {
  return HEIGHT[sheetOf(e)] * RISE * TILE + 16;
}

export class ActorView {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly ring?: Phaser.GameObjects.Ellipse;
  private flash = 0;
  private lastFrame = '';

  constructor(scene: Phaser.Scene, e: Entity, isLocal: boolean) {
    this.shadow = scene.add.image(0, 0, 'shadow').setDisplaySize(e.radius * TILE * 2.7, e.radius * TILE * 1.7);
    this.sprite = scene.add.sprite(0, 0, sheetOf(e)).setOrigin(0.5, 0.75).setScale(SPRITE_SCALE);
    if (isLocal) {
      // Find yourself in a dark room.
      this.ring = scene.add.ellipse(0, 0, e.radius * TILE * 2.5, e.radius * TILE * 1.7).setStrokeStyle(1.5, 0xc9b27a, 0.5);
    }
  }

  hit(): void {
    this.flash = 0.09;
  }

  update(e: Entity, pos: { x: number; y: number }, seconds: number, dt: number): void {
    const x = pos.x * TILE;
    const y = pos.y * TILE;
    const frame = frameName(e, seconds);
    if (frame !== this.lastFrame) {
      this.sprite.setFrame(frame);
      this.lastFrame = frame;
    }
    const dead = e.action === 'dead';
    // Bodies lie flat: the living walk over them.
    this.sprite.setPosition(x, y).setDepth(dead ? y - TILE : y);
    this.shadow.setPosition(x, y + 2).setDepth(dead ? y - TILE - 1 : y - 1);
    this.shadow.setAlpha(dead ? Math.max(0, 0.6 - e.actionTime) : 0.8);
    this.ring?.setPosition(x, y + 2).setDepth(y - 0.5).setVisible(!dead);

    this.flash -= dt;
    if (this.flash > 0) this.sprite.setTint(0x541c12).setTintMode(Phaser.TintModes.ADD);
    else {
      const worn = dead ? Math.max(130, 255 - Math.max(0, e.actionTime - 2) * 60) : 255;
      this.sprite.setTint(Phaser.Display.Color.GetColor(worn, worn, worn)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  near(x: number, y: number): number {
    return dist(this.sprite.x, this.sprite.y, x, y);
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.ring?.destroy();
  }
}
