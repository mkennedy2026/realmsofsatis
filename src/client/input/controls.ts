/**
 * Keyboard and mouse, with a basic touch pad for phones, turned into the one
 * PlayerInput the simulation understands.
 */
import Phaser from 'phaser';
import { dist } from '../../sim/math';
import type { EnemyState, PlayerInput } from '../../sim/types';

export interface Button {
  x: number;
  y: number;
  r: number;
}

export function touchButtons(width: number, height: number, unit: number): { attack: Button; block: Button } {
  return {
    attack: { x: width - 78 * unit, y: height - 96 * unit, r: 50 * unit },
    block: { x: width - 182 * unit, y: height - 62 * unit, r: 40 * unit },
  };
}

type Keys = Record<'W' | 'A' | 'S' | 'D' | 'UP' | 'LEFT' | 'DOWN' | 'RIGHT' | 'J' | 'K' | 'SPACE' | 'SHIFT', Phaser.Input.Keyboard.Key>;

export class Controls {
  /** True once a finger has been used. */
  touch = false;
  /** Thumb stick: where it started and where the thumb is now, in screen pixels. */
  stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  attackPointer: number | null = null;
  blockPointer: number | null = null;
  private readonly keys: Keys;
  private attackLatch = false;
  private blockLatch = false;
  private mouseAim = false;
  private lastAim = -Math.PI / 2;
  private swallowing = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly unit: () => number,
  ) {
    const keyboard = scene.input.keyboard!;
    this.keys = keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,J,K,SPACE,SHIFT') as Keys;
    for (const name of ['J', 'SPACE'] as const) this.keys[name].on('down', () => (this.attackLatch = true));
    scene.input.mouse?.disableContextMenu();

    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      window.focus();
      if (p.wasTouch) return this.touchDown(p);
      this.mouseAim = true;
      // The button that was just pressed, not the ones already held: you may strike from behind the shield.
      if (p.button === 2) this.blockLatch = true;
      else if (p.button === 0) this.attackLatch = true;
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch) this.mouseAim = true;
      else if (this.stick?.id === p.id) {
        this.stick.x = p.x;
        this.stick.y = p.y;
      }
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (this.stick?.id === p.id) this.stick = null;
      if (this.attackPointer === p.id) this.attackPointer = null;
      if (this.blockPointer === p.id) this.blockPointer = null;
    };
    scene.input.on('pointerup', release);
    scene.input.on('pointerupoutside', release);
    scene.game.events.on(Phaser.Core.Events.BLUR, () => this.release());
  }

  private touchDown(p: Phaser.Input.Pointer): void {
    this.touch = true;
    this.mouseAim = false;
    const { width, height } = this.scene.scale;
    const { attack, block } = touchButtons(width, height, this.unit());
    if (dist(p.x, p.y, attack.x, attack.y) < attack.r * 1.25) {
      this.attackPointer = p.id;
      this.attackLatch = true;
    } else if (dist(p.x, p.y, block.x, block.y) < block.r * 1.25) {
      this.blockPointer = p.id;
      this.blockLatch = true;
    } else if (p.x < width * 0.6) {
      this.stick = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y };
    }
  }

  private release(): void {
    this.stick = null;
    this.attackPointer = this.blockPointer = null;
    this.attackLatch = this.blockLatch = false;
    this.scene.input.keyboard?.resetKeys();
  }

  /**
   * Ignore attack and shield until they have all been let go, so that the click
   * that starts or resumes the game is not also a sword stroke.
   */
  swallow(): void {
    this.swallowing = true;
    this.consumed();
  }

  /** x, y: the player's feet in world pixels. tile: pixels per metre. */
  read(x: number, y: number, tile: number, enemies: EnemyState[]): PlayerInput {
    const k = this.keys;
    let moveX = Number(k.D.isDown || k.RIGHT.isDown) - Number(k.A.isDown || k.LEFT.isDown);
    let moveY = Number(k.S.isDown || k.DOWN.isDown) - Number(k.W.isDown || k.UP.isDown);

    if (this.stick) {
      const dx = this.stick.x - this.stick.ox;
      const dy = this.stick.y - this.stick.oy;
      const length = Math.hypot(dx, dy);
      const full = 46 * this.unit();
      if (length > full * 0.18) {
        const push = Math.min(1, length / full);
        moveX = (dx / length) * push;
        moveY = (dy / length) * push;
      }
    }

    const pointer = this.scene.input.activePointer;
    if (this.mouseAim) {
      const at = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
      // Aim from the chest, so that pointing at a foe's body aims at the foe.
      this.lastAim = Math.atan2(at.y - (y - tile * 0.55), at.x - x);
    } else {
      // No mouse: turn to the nearest foe in reach, else face the way you walk.
      let best: EnemyState | null = null;
      let bestD = this.touch ? 3.2 : 2.4;
      for (const e of enemies) {
        const d = dist(x / tile, y / tile, e.x, e.y);
        if (e.action !== 'dead' && d < bestD) {
          best = e;
          bestD = d;
        }
      }
      if (best) this.lastAim = Math.atan2(best.y - y / tile, best.x - x / tile);
      else if (moveX || moveY) this.lastAim = Math.atan2(moveY, moveX);
    }

    const held = !pointer.wasTouch && pointer.isDown;
    const attackHeld = k.J.isDown || k.SPACE.isDown || this.attackPointer !== null || (held && pointer.leftButtonDown());
    const blockHeld = k.K.isDown || k.SHIFT.isDown || this.blockPointer !== null || (held && pointer.rightButtonDown());
    if (this.swallowing) {
      this.consumed();
      this.swallowing = attackHeld || blockHeld;
      return { moveX, moveY, aim: this.lastAim, attack: false, block: false };
    }
    return {
      moveX,
      moveY,
      aim: this.lastAim,
      attack: this.attackLatch || attackHeld,
      block: this.blockLatch || blockHeld,
    };
  }

  /** The simulation has seen the last input: forget one-off clicks. */
  consumed(): void {
    this.attackLatch = this.blockLatch = false;
  }
}
