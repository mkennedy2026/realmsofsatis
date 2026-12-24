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
      if (target?.kind === 'enemy' && target.type === 'skeleton') {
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
    } else if (ev.type === 'death') {
      const who = find(ev.actorId);
      const x = ev.x * TILE;
      const y = ev.y * TILE;
      if (who?.kind === 'enemy' && who.type === 'skeleton') {
        this.heading = Phaser.Math.RadToDeg(ev.dir);
        this.dust.explode(14, x, y - 14);
        this.chips.explode(16, x, y - 30);
      } else {
        this.splat(x + Math.cos(ev.dir) * 20, y + Math.sin(ev.dir) * 20, ev.dir, 0.95, 0.95);
        this.splat(x + Math.cos(ev.dir) * 34, y + Math.sin(ev.dir) * 30, ev.dir + 0.7, 0.6, 0.85);
      }
    }
  }

  clear(): void {
    for (const s of this.splats) s.destroy();
    this.splats.length = 0;
  }
}
