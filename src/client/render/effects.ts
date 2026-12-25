/** Blood, sparks, bone chips and the marks a fight leaves on the floor. */
import Phaser from 'phaser';
import { attackOf } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import type { Element, Entity, SimEvent, WorldState } from '../../sim/types';
import { SIP } from '../audio/sound';
import { DEPTH, TILE } from '../config';
import { dropsIn } from './actors';

const MAX_SPLATS = 110;
/** Those with no blood in them. */
const DRY = new Set(['skeleton', 'mimic', 'bonecaller']);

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
  private readonly fire: Emitter;
  private readonly frost: Emitter;
  private readonly lamps: { x: number; y: number; size: number; left: number; total: number }[] = [];
  private heading = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly inWater: (p: { x: number; y: number }) => boolean,
  ) {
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
    this.fire = scene.add.particles(0, 0, 'dot', {
      angle: around, speed: { min: 20, max: 190 }, gravityY: -90, lifespan: { min: 180, max: 620 },
      scale: { start: 2.6, end: 0.2 }, alpha: { start: 0.85, end: 0 }, tint: [0xffc070, 0xd9601c, 0x8a2c10, 0x3a1a10], emitting: false,
    });
    this.frost = scene.add.particles(0, 0, 'chip', {
      angle: around, speed: { min: 150, max: 330 }, lifespan: { min: 200, max: 420 }, rotate: around,
      scale: { start: 0.9, end: 0.1 }, alpha: { start: 0.75, end: 0 }, tint: [0xc7d6df, 0x8fa6b6, 0xe6eef0], emitting: false,
    });
    this.fire.setDepth(DEPTH.overlay);
    this.frost.setDepth(DEPTH.light - 9);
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

  /** Players whose hammer-blow has landed and not yet been taken back. */
  private readonly smitten = new Set<number>();

  /** A paladin's heavy blow shakes the floor whether or not anyone is under it. Called once a frame for each actor. */
  watch(e: Entity): void {
    if (e.kind !== 'player') return;
    const def = attackOf(e);
    if (e.action !== 'attack' || def.shape !== 'slam' || e.actionTime < def.windup) return void this.smitten.delete(e.id);
    if (this.smitten.has(e.id)) return;
    this.smitten.add(e.id);
    const [x, y] = [(e.x + Math.cos(e.facing) * def.ahead!) * TILE, (e.y + Math.sin(e.facing) * def.ahead!) * TILE];
    this.dust.explode(16, x, y);
    this.wave(x, y, def.reach, 0xcdb88a, 0.55);
  }

  handle(ev: SimEvent, state: WorldState): void {
    const find = (id: number): Entity | undefined => state.players.find((p) => p.id === id) ?? state.enemies.find((e) => e.id === id);

    if (ev.type === 'hit') {
      const target = find(ev.targetId);
      const x = ev.x * TILE;
      const y = ev.y * TILE;
      this.heading = Phaser.Math.RadToDeg(ev.dir);
      if (ev.element) {
        this.touch(ev.element, x, y - 32);
      } else if (target?.kind === 'enemy' && DRY.has(target.type)) {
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
    } else if (ev.type === 'roll' && this.steps(find(ev.actorId))) {
      this.fog.explode(9, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'blast') {
      const [x, y] = [ev.x * TILE, ev.y * TILE];
      this.fire.explode(46, x, y - 26);
      this.sparks.explode(22, x, y - 26);
      this.dust.explode(20, x, y);
      this.wave(x, y, ev.r, 0xe08a48, 0.75);
      this.scorch(x, y, ev.r);
      this.lamps.push({ x, y, size: 2, left: 0.45, total: 0.45 });
    } else if (ev.type === 'ward') {
      this.frost.explode(54, ev.x * TILE, ev.y * TILE - 16);
      this.fog.explode(8, ev.x * TILE, ev.y * TILE);
      this.wave(ev.x * TILE, ev.y * TILE, ev.r, 0xb9ccd6, 0.7);
    } else if (ev.type === 'prayer') {
      const [x, y] = [ev.x * TILE, ev.y * TILE];
      this.motes.explode(44, x, y - 20);
      this.wave(x, y, ev.r, 0xd8bd7a, 0.45, 900);
      this.lamps.push({ x, y, size: 1.7, left: 1.1, total: 1.1 });
    } else if (ev.type === 'raised') {
      this.motes.explode(40, ev.x * TILE, ev.y * TILE - 20);
      this.ring(ev.x * TILE, ev.y * TILE - 30, 70);
    } else if (ev.type === 'shot' && ev.kind === 'ember') {
      const [x, y] = [ev.x * TILE + Math.cos(ev.dir) * 44, ev.y * TILE + Math.sin(ev.dir) * 34 - 52];
      this.fire.explode(ev.heavy ? 14 : 5, x, y);
    } else if (ev.type === 'swing' && ev.weapon === 'kick') {
      const who = find(ev.actorId);
      if (who) this.dust.explode(4, who.x * TILE, who.y * TILE);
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
      if (this.inWater(ev)) this.water.explode(34, ev.x * TILE, ev.y * TILE);
      else if (find(ev.actorId)?.kind === 'enemy' && !dropsIn(find(ev.actorId)!, false)) {
        // Up through the flagstones.
        this.dust.explode(22, ev.x * TILE, ev.y * TILE);
        this.heading = -90;
        this.chips.explode(14, ev.x * TILE, ev.y * TILE - 6);
      }
    } else if (ev.type === 'vanished' || ev.type === 'appear') {
      this.fog.explode(ev.type === 'appear' ? 16 : 24, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'chestOpened') {
      this.dust.explode(8, ev.x * TILE, ev.y * TILE - 10);
      this.motes.explode(18, ev.x * TILE, ev.y * TILE - 24);
    } else if (ev.type === 'spoils' || ev.type === 'discarded') {
      this.dust.explode(5, ev.x * TILE, ev.y * TILE);
      if (ev.type === 'spoils' && (ev.item.rarity === 'rare' || ev.item.rarity === 'legendary')) this.motes.explode(26, ev.x * TILE, ev.y * TILE - 16);
    } else if (ev.type === 'taken') {
      this.motes.explode(7, ev.x * TILE, ev.y * TILE - 6);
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
    } else if (ev.type === 'spark') {
      this.lightning(ev.x * TILE, ev.y * TILE - 34, ev.toX * TILE, ev.toY * TILE - 30);
    } else if (ev.type === 'burst') {
      const [x, y, r] = [ev.x * TILE, ev.y * TILE, ev.r];
      if (ev.kind === 'steam') {
        this.fog.explode(22, x, y);
        this.wave(x, y, r, 0xd9e2e2, 0.45);
      } else if (ev.kind === 'fire') {
        this.fire.explode(34, x, y - 22);
        this.sparks.explode(12, x, y - 22);
        this.wave(x, y, r, 0xe08a48, 0.7);
        this.scorch(x, y, r);
        this.lamps.push({ x, y, size: 1.6, left: 0.4, total: 0.4 });
      } else if (ev.kind === 'ice') {
        this.frost.explode(36, x, y - 16);
        this.wave(x, y, r, 0xb9ccd6, 0.65);
      } else if (ev.kind === 'holy') {
        this.motes.explode(30, x, y - 18);
        this.wave(x, y, r, 0xd8bd7a, 0.55);
        this.lamps.push({ x, y, size: 1.3, left: 0.6, total: 0.6 });
      } else {
        this.heading = -90;
        this.chips.explode(30, x, y - 12);
        this.dust.explode(18, x, y);
        this.wave(x, y, r, 0xb7a689, 0.6);
      }
    } else if (ev.type === 'patch') {
      if (ev.kind === 'fire') this.fire.explode(12, ev.x * TILE, ev.y * TILE - 10);
      else if (ev.kind === 'ice') this.frost.explode(12, ev.x * TILE, ev.y * TILE - 6);
      else this.motes.explode(14, ev.x * TILE, ev.y * TILE - 8);
    } else if (ev.type === 'relic' || ev.type === 'solved') {
      const [x, y] = [ev.x * TILE, ev.y * TILE];
      this.motes.explode(ev.type === 'solved' ? 46 : 26, x, y - 20);
      this.ring(x, y - 24, ev.type === 'solved' ? 130 : 70);
      this.lamps.push({ x, y, size: 1.6, left: 0.9, total: 0.9 });
    } else if (ev.type === 'undone') {
      this.fog.explode(12, ev.x * TILE, ev.y * TILE);
      this.dust.explode(14, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'lit') {
      this.fire.explode(10, ev.x * TILE, ev.y * TILE - 46);
      this.sparks.explode(8, ev.x * TILE, ev.y * TILE - 46);
    } else if (ev.type === 'rung') {
      const wave = this.scene.add.circle(ev.x * TILE, ev.y * TILE - 40, 96).setStrokeStyle(2.5, 0xe8c27a, 0.7).setScale(0.2).setDepth(DEPTH.overlay);
      this.scene.tweens.add({ targets: wave, scale: 1, alpha: 0, duration: 620, ease: 'Cubic.Out', onComplete: () => wave.destroy() });
    } else if (ev.type === 'pressed' || ev.type === 'released' || ev.type === 'shoved') {
      this.dust.explode(ev.type === 'shoved' ? 8 : 5, ev.x * TILE, ev.y * TILE + 8);
    } else if (ev.type === 'cursed') {
      const who = find(ev.actorId);
      if (who) {
        this.fog.explode(18, who.x * TILE, who.y * TILE);
        this.wave(who.x * TILE, who.y * TILE, 1.6, 0x9c1c30, 0.7, 700);
      }
    } else if (ev.type === 'lifted') {
      const who = find(ev.actorId);
      if (who) this.motes.explode(24, who.x * TILE, who.y * TILE - 30);
    } else if (ev.type === 'bled') {
      const who = find(ev.actorId);
      if (!who) return;
      this.heading = -90;
      this.blood.explode(16, who.x * TILE, who.y * TILE - 30);
      this.splat(who.x * TILE, who.y * TILE + 6, Phaser.Math.FloatBetween(0, 6), 0.6, 0.9);
    } else if (ev.type === 'drank') {
      this.water.explode(20, ev.x * TILE, ev.y * TILE - 10);
    } else if (ev.type === 'bought') {
      const t = state.things.find((o) => o.id === ev.thing);
      if (t) this.motes.explode(14, t.x * TILE, t.y * TILE - 26);
    } else if (ev.type === 'escaped') {
      this.fog.explode(14, ev.x * TILE, ev.y * TILE);
      this.dust.explode(14, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'exitOpened') {
      this.fog.explode(24, ev.x * TILE, ev.y * TILE);
      this.ring(ev.x * TILE, ev.y * TILE, 120);
    } else if (ev.type === 'boltStopped' && ev.kind === 'ember') {
      this.fire.explode(9, ev.x * TILE, ev.y * TILE - 38);
    } else if (ev.type === 'boltStopped' && ev.kind === 'bone') {
      this.chips.explode(6, ev.x * TILE, ev.y * TILE - 34);
    } else if (ev.type === 'boltStopped' && ev.kind === 'wave') {
      this.dust.explode(5, ev.x * TILE, ev.y * TILE);
    } else if (ev.type === 'boltStopped') {
      this.chips.explode(4, ev.x * TILE, ev.y * TILE - 34);
      this.sparks.explode(4, ev.x * TILE, ev.y * TILE - 34);
    } else if (ev.type === 'charged') {
      const who = find(ev.actorId);
      if (who) this.ring(who.x * TILE, who.y * TILE - 62, 20);
    } else if (ev.type === 'heal') {
      const who = find(ev.actorId);
      if (who) this.motes.explode(ev.amount >= SIP ? 16 : 3, who.x * TILE, who.y * TILE - 30);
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
      } else if (who?.kind === 'enemy' && DRY.has(who.type)) {
        this.heading = Phaser.Math.RadToDeg(ev.dir);
        this.dust.explode(14, x, y - 14);
        this.chips.explode(16, x, y - 30);
      } else {
        this.splat(x + Math.cos(ev.dir) * 20, y + Math.sin(ev.dir) * 20, ev.dir, 0.95, 0.95);
        this.splat(x + Math.cos(ev.dir) * 34, y + Math.sin(ev.dir) * 30, ev.dir + 0.7, 0.6, 0.85);
      }
    }
  }

  /** What a power leaves on whoever it touches: a few marks of its own kind, and no more, because it may touch them often. */
  private touch(element: Element, x: number, y: number): void {
    if (element === 'fire') this.fire.explode(3, x, y);
    else if (element === 'cold') this.frost.explode(7, x, y);
    else if (element === 'blood') this.blood.explode(4, x, y);
    else if (element === 'storm') this.sparks.explode(9, x, y);
    else this.motes.explode(6, x, y);
  }

  /** A jagged line that is there and gone, with a fork or two. */
  private lightning(x0: number, y0: number, x1: number, y1: number): void {
    const g = this.scene.add.graphics().setDepth(DEPTH.overlay).setBlendMode(Phaser.BlendModes.ADD);
    const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 22));
    const [nx, ny] = [-(y1 - y0), x1 - x0].map((v) => v / (Math.hypot(x1 - x0, y1 - y0) || 1));
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const k = i / n;
      const off = i === 0 || i === n ? 0 : Phaser.Math.FloatBetween(-13, 13);
      return new Phaser.Math.Vector2(x0 + (x1 - x0) * k + nx * off, y0 + (y1 - y0) * k + ny * off);
    });
    for (const [width, color, alpha] of [[9, 0x8a8cc8, 0.22], [4, 0xd9cc72, 0.55], [1.6, 0xfffbe6, 1]]) g.lineStyle(width, color, alpha).strokePoints(points);
    for (let i = 1; i < n; i += 3) {
      const p = points[i];
      g.lineStyle(1.4, 0xfff3b0, 0.7).lineBetween(p.x, p.y, p.x + Phaser.Math.FloatBetween(-24, 24), p.y + Phaser.Math.FloatBetween(6, 26));
    }
    this.sparks.explode(8, x1, y1);
    this.lamps.push({ x: x1, y: y1 + 20, size: 1.3, left: 0.22, total: 0.22 });
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 210, ease: 'Quad.In', onComplete: () => g.destroy() });
  }

  /** Someone or something heavy coming down. */
  thud(x: number, y: number, dust = 12): void {
    this.dust.explode(dust, x * TILE, y * TILE);
  }

  private steps(e?: Entity): boolean {
    return e?.kind === 'player' && CLASSES[e.classId].roll.step === true;
  }

  /** A ring along the floor that shows how far something reached. */
  private wave(x: number, y: number, r: number, color: number, alpha: number, duration = 340): void {
    const wave = this.scene.add.circle(x, y, r * TILE).setStrokeStyle(5, color, alpha).setFillStyle(color, alpha * 0.16).setScale(0.2).setDepth(DEPTH.decal + 6);
    this.scene.tweens.add({ targets: wave, scale: 1, duration: duration * 0.55, ease: 'Cubic.Out' });
    this.scene.tweens.add({ targets: wave, alpha: 0, delay: duration * 0.3, duration: duration * 0.7, onComplete: () => wave.destroy() });
  }

  /** What fire leaves on the stones. */
  private scorch(x: number, y: number, r: number): void {
    const mark = this.scene.add.image(x, y, 'shadow').setDisplaySize(r * TILE * 1.7, r * TILE * 1.5).setAlpha(0.6).setDepth(DEPTH.decal);
    this.splats.push(mark);
    if (this.splats.length > MAX_SPLATS) this.splats.shift()!.destroy();
  }

  /** Bursts of light, fading. Called once a frame. */
  flashes(dt: number): { x: number; y: number; size: number }[] {
    for (const l of this.lamps) l.left -= dt;
    while (this.lamps.length && this.lamps[0].left <= 0) this.lamps.shift();
    return this.lamps.filter((l) => l.left > 0).map((l) => ({ x: l.x, y: l.y, size: l.size * Math.sqrt(l.left / l.total) }));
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
