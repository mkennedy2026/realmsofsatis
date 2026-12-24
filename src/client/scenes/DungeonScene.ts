/** Draws the world a Session describes and feeds it the local player's input. */
import Phaser from 'phaser';
import { LocalSession } from '../../net/session';
import { attackOf, attackPhase } from '../../sim/combat';
import type { Entity, PlayerState, SimEvent } from '../../sim/types';
import { DEPTH, TILE } from '../config';
import { Controls } from '../input/controls';
import { ActorView, headHeight } from '../render/actors';
import { Effects } from '../render/effects';
import { bakeGround } from '../render/ground';
import { Lighting } from '../render/lighting';
import { type Scenery, addScenery, makeSpot } from '../render/scenery';

export class DungeonScene extends Phaser.Scene {
  session!: LocalSession;
  controls!: Controls;
  /** False while the title screen is up. */
  started = false;
  paused = false;
  private readonly views = new Map<number, ActorView>();
  private lighting!: Lighting;
  private scenery!: Scenery;
  private effects!: Effects;
  private telegraphs!: Phaser.GameObjects.Graphics;
  private trails!: Phaser.GameObjects.Graphics;
  private bars!: Phaser.GameObjects.Graphics;
  private seconds = 0;
  private view = { x: 0, y: 0 };

  constructor() {
    super('dungeon');
  }

  create(): void {
    this.session = new LocalSession();
    const dungeon = this.session.dungeon;
    bakeGround(this, dungeon);
    makeSpot(this, 'shadow', 64, 'rgba(0,0,0,0.8)', 'rgba(0,0,0,0)');
    this.scenery = addScenery(this, dungeon);
    this.lighting = new Lighting(this, dungeon);
    this.effects = new Effects(this);
    this.telegraphs = this.add.graphics().setDepth(DEPTH.decal + 5);
    this.trails = this.add.graphics().setDepth(DEPTH.light - 5);
    this.bars = this.add.graphics().setDepth(DEPTH.health);
    this.controls = new Controls(this, () => this.unit());
    this.resetViews();

    this.fit();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fit, this);
    this.centreOnPlayer();
    this.scene.launch('hud');
  }

  /** Size of one interface unit in canvas pixels. */
  unit(): number {
    const { width, height } = this.scale;
    const density = 1 / this.scale.zoom;
    const short = Math.min(width, height) / density;
    return density * Phaser.Math.Clamp(short / 720, 0.84, 1.3);
  }

  begin(): void {
    this.started = true;
    this.controls.swallow();
    this.events.emit('sim', { type: 'roomEntered', roomId: 0 } satisfies SimEvent);
  }

  restart(): void {
    this.session.restart();
    this.effects.clear();
    this.resetViews();
    this.centreOnPlayer();
    this.paused = false;
    this.controls.swallow();
    this.events.emit('sim', { type: 'roomEntered', roomId: 0 } satisfies SimEvent);
  }

  me(): PlayerState {
    return this.session.state.players.find((p) => p.playerId === this.session.localId)!;
  }

  private resetViews(): void {
    for (const v of this.views.values()) v.destroy();
    this.views.clear();
    const { players, enemies } = this.session.state;
    for (const e of [...players, ...enemies]) {
      this.views.set(e.id, new ActorView(this, e, e.kind === 'player' && e.playerId === this.session.localId));
    }
  }

  /** About 11.5 m from top to bottom on a wide screen, and never much less than 10 m across. */
  private fit(): void {
    const { width, height } = this.scale;
    const zoom = Math.min(Math.max(height / (11.4 * TILE), width / (21 * TILE)), width / (9.6 * TILE));
    this.cameras.main.setZoom(zoom);
  }

  private centreOnPlayer(): void {
    const me = this.me();
    this.view = { x: me.x * TILE, y: me.y * TILE - 30 };
    this.cameras.main.centerOn(this.view.x, this.view.y);
  }

  override update(): void {
    // The real time since the last frame. Phaser's smoothed figure runs the game
    // slow for a while after a tab is shown, which other players would notice.
    const dt = Math.min(this.game.loop.rawDelta / 1000, 0.1);
    this.seconds += dt;
    const me = this.me();

    if (this.started && !this.paused) {
      const at = this.session.positionOf(me);
      const input = this.controls.read(at.x * TILE, at.y * TILE, TILE, this.session.state.enemies);
      const { events, consumed } = this.session.update(dt, input);
      if (consumed) this.controls.consumed();
      for (const ev of events) this.react(ev);
    } else {
      this.controls.consumed();
    }

    const { players, enemies } = this.session.state;
    this.telegraphs.clear();
    this.trails.clear();
    this.bars.clear();
    for (const e of [...players, ...enemies] as Entity[]) {
      const pos = this.session.positionOf(e);
      this.views.get(e.id)?.update(e, pos, this.seconds, this.paused ? 0 : dt);
      if (e.action === 'dead') continue;
      this.drawSwing(e, pos.x * TILE, pos.y * TILE);
      if (e.kind === 'enemy' && (e.hp < e.maxHp || e.targetId !== null)) this.drawHealth(e, pos.x * TILE, pos.y * TILE);
    }

    const at = this.session.positionOf(me);
    this.follow(at.x * TILE, at.y * TILE, dt);
    this.scenery.update(this.seconds, { x: at.x * TILE, y: at.y * TILE });
    this.lighting.update(
      this.seconds,
      players.map((p) => {
        const q = this.session.positionOf(p);
        return { x: q.x * TILE, y: q.y * TILE };
      }),
    );
  }

  private follow(x: number, y: number, dt: number): void {
    const cam = this.cameras.main;
    let tx = x;
    let ty = y - 30;
    const pointer = this.input.activePointer;
    if (!this.controls.touch && this.started) {
      // Lean a little towards where you are looking.
      tx += Phaser.Math.Clamp((pointer.x - cam.width / 2) / cam.zoom, -500, 500) * 0.14;
      ty += Phaser.Math.Clamp((pointer.y - cam.height / 2) / cam.zoom, -400, 400) * 0.14;
    }
    const k = 1 - Math.exp(-9 * dt);
    this.view.x += (tx - this.view.x) * k;
    this.view.y += (ty - this.view.y) * k;
    cam.centerOn(this.view.x, this.view.y);
  }

  /** The warning on the floor before a foe's blow, and the arc a blade leaves. */
  private drawSwing(e: Entity, x: number, y: number): void {
    if (e.action !== 'attack') return;
    const def = attackOf(e);
    const { phase, progress } = attackPhase(def, e.actionTime);
    const half = def.arc / 2;

    if (e.kind === 'enemy') {
      if (phase === 'recovery') return;
      const g = this.telegraphs;
      const reach = (def.reach + 0.3) * TILE;
      const strength = phase === 'windup' ? progress : 1;
      g.fillStyle(0x8c1108, 0.06 + 0.2 * strength);
      g.slice(x, y, reach, e.facing - half, e.facing + half, false);
      g.fillPath();
      g.lineStyle(1.5, 0xc02a18, 0.15 + 0.45 * strength);
      g.beginPath();
      g.arc(x, y, reach, e.facing - half, e.facing + half, false);
      g.strokePath();
      return;
    }

    if (phase === 'windup' || (phase === 'recovery' && progress > 0.5)) return;
    // Forehand sweeps one way, backhand the other.
    const way = e.combo % 2 === 0 ? -1 : 1;
    const from = e.facing - way * half;
    const head = from + way * def.arc * (phase === 'active' ? progress : 1);
    const fade = phase === 'active' ? 1 : 1 - progress * 2;
    const g = this.trails;
    for (let i = 0; i < 5; i++) {
      const tail = head - way * def.arc * (0.55 - i * 0.1);
      const start = way > 0 ? Math.max(tail, from) : Math.min(tail, from);
      g.lineStyle(3 + i, 0xe8e2d4, fade * (0.04 + i * 0.035));
      g.beginPath();
      g.arc(x, y - 26, def.reach * TILE * 0.82, start, head, way < 0);
      g.strokePath();
    }
  }

  private drawHealth(e: Entity, x: number, y: number): void {
    const w = e.radius > 0.38 ? 48 : 34;
    const top = y - headHeight(e);
    const g = this.bars;
    g.fillStyle(0x0b0807, 0.85).fillRect(x - w / 2 - 1.5, top - 1.5, w + 3, 7);
    g.fillStyle(0x3a1512, 1).fillRect(x - w / 2, top, w, 4);
    g.fillStyle(0xa3241a, 1).fillRect(x - w / 2, top, (w * e.hp) / e.maxHp, 4);
    g.lineStyle(1, 0x6d6253, 0.9).strokeRect(x - w / 2 - 1.5, top - 1.5, w + 3, 7);
  }

  private react(ev: SimEvent): void {
    this.effects.handle(ev, this.session.state);
    const me = this.me();
    const cam = this.cameras.main;
    if (ev.type === 'hit') {
      this.views.get(ev.targetId)?.hit();
      if (ev.targetId === me.id) cam.shake(140, 0.004 + Math.min(0.006, ev.damage * 0.0002));
      else if (ev.sourceId === me.id) cam.shake(60, 0.0016);
    } else if (ev.type === 'block' && ev.targetId === me.id) {
      cam.shake(ev.broken ? 220 : 90, ev.broken ? 0.008 : 0.003);
    }
    this.events.emit('sim', ev);
  }
}
