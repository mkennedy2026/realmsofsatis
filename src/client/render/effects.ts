/** Blood, sparks, bone chips and the marks a fight leaves on the floor. */
import Phaser from 'phaser';
import type { Entity, SimEvent, WorldState } from '../../sim/types';
import { DEPTH, TILE } from '../config';

const MAX_SPLATS = 110;

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;

export class Effects {
  private readonly splats: Phaser.GameObjects.Image[] = [];
  private readonly blood: Emitter;
  private readonly sparks: Emitter;
  private readonly chips: Emitter;
  private readonly dust: Emitter;
  private readonly motes: Emitter;
  private readonly water: Emitter;
  private readonly fog: Emitter;
  private heading = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const dot = (key: string, w: number, h: number) => {
      if (scene.textures.exists(key)) return;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      scene.textures.addCanvas(key, canvas);
    };
    dot('dot', 6, 6);
    dot('chip', 8, 4);

    const spray = { onEmit: () => this.heading + Phaser.Math.FloatBetween(-32, 32) };
    const around = { min: 0, max: 360 };
    this.blood = scene.add.particles(0, 0, 'dot', {
      angle: spray, speed: { min: 40, max: 190 }, gravityY: 240, lifespan: { min: 160, max: 380 },
      scale: { start: 0.9, end: 0.3 }, tint: [0x5a0704, 0x7a0d06, 0x3f0302], emitting: false,
    });
    this.sparks = scene.add.particles(0, 0, 'chip', {
      angle: around, speed: { min: 70, max: 250 }, gravityY: 300, lifespan: { min: 90, max: 260 },
      scale: { start: 0.9, end: 0 }, rotate: around, tint: [0xfff0c8, 0xffb65a, 0xd8d2c4], blendMode: 'ADD', emitting: false,
    });
    this.chips = scene.add.particles(0, 0, 'chip', {
      angle: spray, speed: { min: 50, max: 180 }, gravityY: 360, lifespan: { min: 220, max: 460 },
      scale: { min: 0.6, max: 1.2 }, rotate: around, tint: [0xb8a988, 0x8d7e60, 0xcfc2a2], emitting: false,
    });
    this.dust = scene.add.particles(0, 0, 'dot', {
      angle: around, speed: { min: 10, max: 55 }, lifespan: { min: 350, max: 800 },
      scale: { start: 2.2, end: 4.5 }, alpha: { start: 0.35, end: 0 }, tint: [0x6c6152, 0x4f473c], emitting: false,
    });
    this.motes = scene.add.particles(0, 0, 'dot', {
      angle: { min: 250, max: 290 }, speed: { min: 18, max: 60 }, lifespan: { min: 400, max: 900 }, x: { min: -16, max: 16 }, y: { min: -14, max: 22 },
      scale: { start: 0.7, end: 0 }, alpha: { start: 0.8, end: 0 }, tint: [0xd8b36a, 0xb0492c], blendMode: 'ADD', emitting: false,
    });
    this.water = scene.add.particles(0, 0, 'dot', {
      angle: { min: 225, max: 315 }, speed: { min: 60, max: 210 }, gravityY: 520, lifespan: { min: 300, max: 620 }, x: { min: -16, max: 16 },
      scale: { start: 0.8, end: 0.3 }, alpha: { start: 0.8, end: 0.1 }, tint: [0x8fb0b2, 0x54787c, 0xc4d8d8], emitting: false,
    });
    this.fog = scene.add.particles(0, 0, 'mist', {
      angle: around, speed: { min: 12, max: 60 }, lifespan: { min: 500, max: 1300 }, x: { min: -22, max: 22 }, y: { min: -60, max: 6 },
      scale: { start: 0.25, end: 0.75 }, alpha: { start: 0.5, end: 0 }, tint: [0x8fb8b8, 0xb9cccc], emitting: false,
    });
    this.water.setDepth(DEPTH.light - 10);
    this.fog.setDepth(DEPTH.light - 9);
    this.motes.setDepth(DEPTH.overlay);
    this.blood.setDepth(DEPTH.light - 10);
    this.chips.setDepth(DEPTH.light - 10);
    this.dust.setDepth(DEPTH.light - 11);
    this.sparks.setDepth(DEPTH.overlay);
  }

  private splat(x: number, y: number, dir: number, scale: number, alpha: number): void {
    const s = this.scene.add
      .image(x, y, 'blood', Phaser.Math.Between(0, 5))
      .setRotation(dir)
      .setScale(scale)
      .setAlpha(alpha)
      .setDepth(DEPTH.decal);
    this.splats.push(s);
    if (this.splats.length > MAX_SPLATS) this.splats.shift()!.destroy();
  }

  handle(ev: SimEvent, state: WorldState): void {
    const find = (id: number): Entity | undefined => state.players.find((p) => p.id === id) ?? state.enemies.find((e) => e.id === id);

    if (ev.type === 'hit') {
      const target = find(ev.targetId);
      const x = ev.x * TILE;
      const y = ev.y * TILE;
      this.heading = Phaser.Math.RadToDeg(ev.dir);
      if (target?.kind === 'enemy' && (target.type === 'skeleton' || target.type === 'mimic')) {
        this.chips.explode(10, x, y - 34);
      } else {
        if (ev.armored) this.sparks.explode(10, x - Math.cos(ev.dir) * 14, y - 40);
        this.blood.explode(ev.armored ? 4 : 12, x, y - 32);
        this.splat(x + Math.cos(ev.dir) * 22, y + Math.sin(ev.dir) * 22, ev.dir, Phaser.Math.FloatBetween(0.45, 0.7), ev.armored ? 0.55 : 0.9);
      }
    } else if (ev.type === 'block') {
      const target = find(ev.targetId);
      const source = find(ev.sourceId);
      if (!target || !source) return;
      const a = Math.atan2(source.y - target.y, source.x - target.x);
      this.sparks.explode(ev.broken ? 26 : 14, target.x * TILE + Math.cos(a) * 22, target.y * TILE + Math.sin(a) * 22 - 34);
    } else if (ev.type === 'roll') {
      this.dust.explode(6, ev.x * TILE, ev.y * TILE - 4);
    } else if (ev.type === 'slam') {
      const [x, y] = [ev.x * TILE, ev.y * TILE];
      this.dust.explode(34, x, y);
      this.chips.explode(16, x, y - 6);
      const wave = this.scene.add.ellipse(x, y, 60, 42).setStrokeStyle(6, 0xb7a689, 0.7).setDepth(DEPTH.decal + 6);
      this.scene.tweens.add({ targets: wave, scale: 3.4, alpha: 0, duration: 380, ease: 'Cubic.Out', onComplete: () => wave.destroy() });
    } else if (ev.type === 'crash') {
      this.dust.explode(26, ev.x * TILE, ev.y * TILE - 20);
      this.sparks.explode(26, ev.x * TILE, ev.y * TILE - 50);
      this.chips.explode(18, ev.x * TILE, ev.y * TILE - 40);
    } else if (ev.type === 'enraged') {
      this.dust.explode(20, ev.x * TILE, ev.y * TILE);
      this.ring(ev.x * TILE, ev.y * TILE - 50, 190);
    } else if (ev.type === 'rise') {
      this.water.explode(34, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'vanished' || ev.type === 'appear') {
      this.fog.explode(ev.type === 'appear' ? 16 : 24, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'chestOpened') {
      this.dust.explode(8, ev.x * TILE, ev.y * TILE - 10);
      this.motes.explode(18, ev.x * TILE, ev.y * TILE - 24);
    } else if (ev.type === 'mimic') {
      this.dust.explode(18, ev.x * TILE, ev.y * TILE);
      this.chips.explode(12, ev.x * TILE, ev.y * TILE - 20);
    } else if (ev.type === 'boon') {
      const who = find(ev.actorId);
      if (who) {
        this.motes.explode(30, who.x * TILE, who.y * TILE - 30);
        this.ring(who.x * TILE, who.y * TILE - 34, 60);
      }
    } else if (ev.type === 'wallHit') {
      this.dust.explode(8, ev.x * TILE, ev.y * TILE - 20);
      this.chips.explode(8, ev.x * TILE, ev.y * TILE - 26);
    } else if (ev.type === 'barrierOpened') {
      const half = ev.kind === 'gate' ? 100 : 50;
      for (let dx = -half; dx <= half; dx += 25) {
        this.dust.explode(ev.kind === 'gate' ? 5 : 14, ev.x * TILE + dx, ev.y * TILE - 8);
        if (ev.kind === 'cracked') this.chips.explode(9, ev.x * TILE + dx, ev.y * TILE - 30);
      }
    } else if (ev.type === 'exitOpened') {
      this.fog.explode(24, ev.x * TILE, ev.y * TILE);
      this.ring(ev.x * TILE, ev.y * TILE, 120);
    } else if (ev.type === 'boltStopped') {
      this.chips.explode(4, ev.x * TILE, ev.y * TILE - 34);
      this.sparks.explode(4, ev.x * TILE, ev.y * TILE - 34);
    } else if (ev.type === 'charged') {
      const who = find(ev.actorId);
      if (who) this.ring(who.x * TILE, who.y * TILE - 62, 20);
    } else if (ev.type === 'heal') {
      const who = find(ev.actorId);
      if (who) this.motes.explode(16, who.x * TILE, who.y * TILE - 30);
    } else if (ev.type === 'parry') {
      const target = find(ev.targetId);
      const source = find(ev.sourceId);
      if (!target || !source) return;
      const a = Math.atan2(source.y - target.y, source.x - target.x);
      const x = target.x * TILE + Math.cos(a) * 24;
      const y = target.y * TILE + Math.sin(a) * 24 - 36;
      this.sparks.explode(34, x, y);
      this.ring(x, y, ev.heavy ? 62 : 46);
    } else if (ev.type === 'death') {
      const who = find(ev.actorId);
      const x = ev.x * TILE;
      const y = ev.y * TILE;
      if (who?.kind === 'enemy' && who.type === 'dutchman') {
        this.fog.explode(40, x, y - 20);
        this.ring(x, y - 50, 240);
      } else if (who?.kind === 'enemy' && (who.type === 'skeleton' || who.type === 'mimic')) {
        this.heading = Phaser.Math.RadToDeg(ev.dir);
        this.dust.explode(14, x, y - 14);
        this.chips.explode(16, x, y - 30);
      } else {
        this.splat(x + Math.cos(ev.dir) * 20, y + Math.sin(ev.dir) * 20, ev.dir, 0.95, 0.95);
        this.splat(x + Math.cos(ev.dir) * 34, y + Math.sin(ev.dir) * 30, ev.dir + 0.7, 0.6, 0.85);
      }
    }
  }

  /** A pale ring that snaps outward: the look of a parry. */
  private ring(x: number, y: number, radius: number): void {
    const ring = this.scene.add.circle(x, y, radius).setStrokeStyle(4, 0xfff0cf, 0.9).setScale(0.25).setDepth(DEPTH.overlay);
    this.scene.tweens.add({ targets: ring, scale: 1, alpha: 0, duration: 240, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
  }

  clear(): void {
    for (const s of this.splats) s.destroy();
    this.splats.length = 0;
  }
}
