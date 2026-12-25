/** One actor on screen: its animated figure and the shadow at its feet. */
import Phaser from 'phaser';
import { RISE_TIME, SINK_TIME } from '../../sim/ai';
import { FADE_TIME } from '../../sim/bosses';
import { attackOf, attackPhase } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { dist } from '../../sim/math';
import type { Entity, PlayerState, Slot } from '../../sim/types';
import { ELITE_COLORS, RISE, SPRITE_SCALE, TILE } from '../config';
import { frameName, heldSheet, sheetOf, sheetWith } from './frames';
import type { Wardrobe } from './wardrobe';

/** Rough height of each figure in metres, for placing health bars. */
export const HEIGHT: Record<string, number> = { knight: 1.9, paladin: 1.9, mage: 1.85, archer: 1.8, skeleton: 1.75, bandit: 1.75, crossbow: 1.75, armored: 2.15, warlord: 2.6, mimic: 1.35, sailor: 1.75, dutchman: 2.5, twin: 2.3, bonecaller: 2.4, thief: 1.65 };
/** How much larger than its kind an elite is drawn. */
const GROWN = 1.13;

export function headHeight(e: Entity): number {
  return HEIGHT[sheetOf(e)] * RISE * TILE * (e.kind === 'enemy' && e.elite ? GROWN : 1) + 16;
}

/** Pixels of leg that wading hides. */
const WADE = 9;
/** How high a leap goes, and from how high up an ambush drops, in pixels. */
const LEAP = 34;
const ROOF = 260;
/** How far into coming out of hiding the living let go of the ceiling. */
const LETS_GO = 0.45;

/** The dead climb out of the ground. The living wait overhead. */
export const dropsIn = (e: Entity, inWater: boolean): boolean => e.kind === 'enemy' && !inWater && e.type !== 'skeleton' && e.type !== 'sailor' && e.type !== 'bonecaller';

/** How far off the ground someone is, in pixels. */
function height(e: Entity, inWater: boolean): number {
  if (e.kind !== 'enemy') return 0;
  if (e.action === 'rise' && dropsIn(e, inWater)) {
    const t = Math.max(0, Math.min(1, e.actionTime / RISE_TIME) - LETS_GO) / (1 - LETS_GO);
    return ROOF * (1 - t * t);
  }
  if (e.action !== 'attack' || (e.type !== 'skeleton' && e.type !== 'mimic') || attackOf(e).shape !== 'charge') return 0;
  const { phase, progress } = attackPhase(attackOf(e), e.actionTime);
  return phase === 'active' ? Math.sin(progress * Math.PI) * LEAP : 0;
}

export class ActorView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  /** What a player holds: laid over them, in the same frame. */
  private readonly held: Partial<Record<Slot, Phaser.GameObjects.Sprite>> = {};
  /** The figure and all that is laid over it. */
  private readonly layers: Phaser.GameObjects.Sprite[];
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly ring?: Phaser.GameObjects.Ellipse;
  /** The cold light that hangs about the Dutchman. */
  private readonly aura?: Phaser.GameObjects.Image;
  /** The glow an elite stands in, and the ring about its feet. */
  private readonly mark?: { glow: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Ellipse };
  /** Flames on whoever is burning. */
  private blaze?: Phaser.GameObjects.Sprite;
  /** 0 when faded into the fog, 1 when all there. */
  private solid = 1;
  /** Whether some of it is hidden under water at the moment. */
  private wet = false;
  private flash = 0;
  private away = false;
  private lastFrame = '';

  constructor(
    scene: Phaser.Scene,
    e: Entity,
    isLocal: boolean,
    private readonly wardrobe: Wardrobe,
  ) {
    this.shadow = scene.add.image(0, 0, 'shadow').setDisplaySize(e.radius * TILE * 2.7, e.radius * TILE * 1.7);
    const layer = () => scene.add.sprite(0, 0, sheetOf(e)).setOrigin(0.5, 0.75).setScale(SPRITE_SCALE * (e.kind === 'enemy' && e.elite ? GROWN : 1));
    this.sprite = layer();
    if (e.kind === 'player') this.held = { offhand: layer(), weapon: layer() };
    this.layers = [this.sprite, ...Object.values(this.held)];
    if (e.kind === 'enemy' && e.type === 'dutchman') {
      this.aura = scene.add.image(0, 0, 'mist').setBlendMode(Phaser.BlendModes.ADD).setTint(0x3f8f8c).setScale(0.75, 0.85);
    }
    if (e.kind === 'enemy' && e.elite) {
      const color = ELITE_COLORS[e.elite];
      this.mark = {
        glow: scene.add.image(0, 0, 'shine').setBlendMode(Phaser.BlendModes.ADD).setTint(color).setScale(0.85, 1.05),
        ring: scene.add.ellipse(0, 0, e.radius * TILE * 3, e.radius * TILE * 2.1).setStrokeStyle(2, color, 0.75),
      };
    }
    if (isLocal) {
      // Find yourself in a dark room.
      this.ring = scene.add.ellipse(0, 0, e.radius * TILE * 2.5, e.radius * TILE * 1.7).setStrokeStyle(1.5, 0xc9b27a, 0.5);
    }
  }

  hit(): void {
    this.flash = 0.09;
  }

  /** Off the screen altogether, and not worth another thought. */
  hide(): void {
    if (this.away) return;
    this.away = true;
    for (const part of [...this.layers, this.shadow, this.aura, this.ring, this.mark?.glow, this.mark?.ring, this.blaze]) part?.setVisible(false);
  }

  update(e: Entity, pos: { x: number; y: number }, seconds: number, dt: number, inWater = false): void {
    if (this.away) {
      this.away = false;
      this.shadow.setVisible(true);
      this.aura?.setVisible(true);
    }
    const x = pos.x * TILE;
    const y = pos.y * TILE;
    const up = height(e, inWater);
    const frame = frameName(e, seconds);
    if (frame !== this.lastFrame) {
      const sheet = sheetWith(e, frame);
      if (this.sprite.texture.key === sheet) this.sprite.setFrame(frame);
      else this.sprite.setTexture(sheet, frame);
      this.lastFrame = frame;
    }
    const dead = e.action === 'dead';
    // Bodies lie flat: the living walk over them.
    const stepping = e.kind === 'player' && e.action === 'roll' && CLASSES[e.classId].roll.step === true;
    this.solid = stepping ? 0.12 : e.action === 'vanish' ? Math.max(0, 1 - e.actionTime / FADE_TIME) : Math.min(1, this.solid + dt * (e.kind === 'player' ? 9 : 5));
    const under = e.action === 'sunk' ? 1 : e.action === 'rise' && !dropsIn(e, inWater) ? 1 - Math.min(1, e.actionTime / RISE_TIME) ** 0.7 : e.action === 'sink' ? Math.min(1, e.actionTime / SINK_TIME) : 0;
    // Water hides the feet: draw the figure lower, and cut off what is below the surface.
    const sink = Math.round(under * HEIGHT[sheetOf(e)] * RISE * TILE + (inWater && !dead && e.action !== 'roll' ? WADE : 0));
    const depth = dead ? y - TILE : y;
    for (const l of this.layers) l.setPosition(x, y + sink - up).setDepth(depth).setAlpha(this.solid * (up > LEAP ? Math.min(1, ((ROOF - up) / ROOF) * 3) : 1)).setVisible(e.action !== 'sunk' && this.solid > 0);
    if (e.kind === 'player') this.arm(e, frame, depth);
    if (sink || this.wet) {
      // Afresh each time: Phaser trims what it was told to the frame of the moment, and would trim that again for the next.
      for (const l of this.layers) {
        if (sink) l.setCrop(0, 0, 512, Math.max(1, 388 - sink / SPRITE_SCALE));
        else l.setCrop();
      }
      this.wet = sink > 0;
    }
    this.shadow.setPosition(x, y + 2).setDepth(dead ? y - TILE - 1 : y - 1);
    // The higher they are the fainter it is, but it is there before they are.
    const overhead = up > LEAP ? 0.25 + 0.75 * Math.min(1, e.actionTime / RISE_TIME) : 1 - up / 100;
    this.shadow.setAlpha(dead ? Math.max(0, 0.6 - e.actionTime) : 0.8 * this.solid * (1 - under) * overhead);
    this.aura
      ?.setPosition(x, y - 44)
      .setDepth(y - 0.4)
      .setAlpha(dead ? Math.max(0, 0.6 - e.actionTime * 0.4) : this.solid * (0.52 + 0.1 * Math.sin(seconds * 2.4)));
    this.mark?.glow.setPosition(x, y - 40).setDepth(y - 0.6).setVisible(!dead && e.action !== 'sunk').setAlpha(this.solid * (1 - under) * (0.4 + 0.1 * Math.sin(seconds * 3.1)));
    this.mark?.ring.setPosition(x, y + 2).setDepth(y - 0.7).setVisible(!dead && e.action !== 'sunk').setAlpha(this.solid * (1 - under));
    this.burn(e, x, y - up, seconds, dead);
    this.ring?.setPosition(x, y + 2).setDepth(y - 0.5).setVisible(!dead);

    this.flash -= dt;
    let [tint, mode] = [0x541c12, Phaser.TintModes.ADD];
    if (this.flash <= 0) {
      const worn = dead ? Math.max(130, 255 - Math.max(0, e.actionTime - 2) * 60) : 255;
      const cold = e.kind === 'enemy' && e.chill > 0 && !dead;
      const alight = e.kind === 'enemy' && e.burn > 0 && !dead;
      [tint, mode] = [cold ? 0x8fa9c4 : alight ? 0xffc49a : Phaser.Display.Color.GetColor(worn, worn, worn), Phaser.TintModes.MULTIPLY];
    }
    for (const l of this.layers) l.setTint(tint).setTintMode(mode);
  }

  private burn(e: Entity, x: number, y: number, seconds: number, dead: boolean): void {
    const alight = e.kind === 'enemy' && e.burn > 0 && !dead && e.action !== 'sunk' && this.solid > 0.5;
    if (!alight) return void this.blaze?.setVisible(false);
    if (!this.blaze) {
      this.blaze = this.sprite.scene.add.sprite(x, y, 'flame').setOrigin(0.5, 0.94);
      this.blaze.play({ key: 'burn', startFrame: e.id % 10 });
    }
    this.blaze.setVisible(true).setPosition(x + Math.sin(seconds * 6 + e.id) * 2, y - 12).setDepth(y + 0.3).setAlpha(0.72).setScale(0.5 + 0.05 * Math.sin(seconds * 9), 0.62 + 0.09 * Math.sin(seconds * 11 + e.id));
  }

  /** Shows what is in their hands, the nearer of the two on top. */
  private arm(p: PlayerState, frame: string, depth: number): void {
    const top: Slot = this.wardrobe.offhandInFront(p, frame) ? 'offhand' : 'weapon';
    for (const slot of ['weapon', 'offhand'] as const) {
      const sprite = this.held[slot]!;
      const sheet = heldSheet(p.classId, p.gear[slot].base);
      if (!this.wardrobe.has(sheet, frame)) sprite.setVisible(false);
      else if (sprite.texture.key !== sheet || sprite.frame.name !== frame) sprite.setTexture(sheet, frame);
      sprite.setDepth(depth + (slot === top ? 0.02 : 0.01));
    }
  }

  near(x: number, y: number): number {
    return dist(this.sprite.x, this.sprite.y, x, y);
  }

  destroy(): void {
    for (const l of this.layers) l.destroy();
    this.shadow.destroy();
    this.aura?.destroy();
    this.mark?.glow.destroy();
    this.mark?.ring.destroy();
    this.blaze?.destroy();
    this.ring?.destroy();
  }
}
