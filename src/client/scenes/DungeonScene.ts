/** Draws the world a Session describes and feeds it the local player's input. */
import Phaser from 'phaser';
import { LocalSession } from '../../net/session';
import { attackOf, attackPhase, hidden } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { ENEMIES } from '../../sim/data/enemies';
import { kitOf } from '../../sim/items';
import type { Dungeon } from '../../sim/dungeon/types';
import { RISE_TIME } from '../../sim/ai';
import type { Bolt, EnemyState, Entity, PlayerState, SimEvent } from '../../sim/types';
import { Sound, type Mood } from '../audio/sound';
import { DEPTH, TILE } from '../config';
import { saveSettings, settings, startingGear } from '../settings';
import { Controls } from '../input/controls';
import { ActorView, dropsIn, headHeight } from '../render/actors';
import { Effects } from '../render/effects';
import { Fixtures, type Shown } from '../render/fixtures';
import { Ground } from '../render/ground';
import { Lighting } from '../render/lighting';
import { type Scenery, addScenery, makeSpot } from '../render/scenery';
import { near, type View } from '../render/slices';
import { Wardrobe } from '../render/wardrobe';

export class DungeonScene extends Phaser.Scene {
  session!: LocalSession;
  controls!: Controls;
  audio!: Sound;
  readonly wardrobe = new Wardrobe(this);
  /** False while the title screen is up. */
  started = false;
  paused = false;
  private readonly views = new Map<number, ActorView>();
  /** The level that is up. */
  private built: Dungeon | null = null;
  private ground!: Ground;
  private fixtures!: Fixtures;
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
    this.session = new LocalSession(1, settings.classId, startingGear(settings.classId));
    makeSpot(this, 'shadow', 64, 'rgba(0,0,0,0.8)', 'rgba(0,0,0,0)');
    this.audio = new Sound(this.session.dungeon);
    this.build(this.session.dungeon);
    this.effects = new Effects(this, (p) => this.fixtures.inWater(p));
    this.telegraphs = this.add.graphics().setDepth(DEPTH.decal + 5);
    this.trails = this.add.graphics().setDepth(DEPTH.light - 5);
    this.bars = this.add.graphics().setDepth(DEPTH.health);
    this.controls = new Controls(this, () => this.unit());
    this.game.events.on(Phaser.Core.Events.HIDDEN, () => this.audio.sleep(true));
    this.game.events.on(Phaser.Core.Events.VISIBLE, () => this.audio.sleep(false));
    this.resetViews();

    this.fit();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fit, this);
    this.centreOnPlayer();
    this.scene.launch('hud');
  }

  /** Puts a level up, in place of the last if there was one. */
  private build(dungeon: Dungeon): void {
    if (this.built === dungeon) return;
    if (this.built) for (const part of [this.ground, this.scenery, this.fixtures, this.lighting]) part.destroy();
    this.built = dungeon;
    this.ground = new Ground(this, dungeon);
    this.scenery = addScenery(this, dungeon);
    this.fixtures = new Fixtures(this, dungeon);
    this.fixtures.onWarn = (id, on, where) => this.audio.warn(id, on, where);
    this.lighting = new Lighting(this, dungeon);
    this.audio.dungeon = dungeon;
  }

  /** Size of one interface unit in canvas pixels. */
  unit(): number {
    const { width, height } = this.scale;
    const density = 1 / this.scale.zoom;
    const short = Math.min(width, height) / density;
    return density * Phaser.Math.Clamp(short / 720, 0.84, 1.3);
  }

  private loud = 0.8;

  /** Off, or back to where it was. */
  toggleSound(): boolean {
    if (settings.volume > 0) this.loud = settings.volume;
    this.setVolume(settings.volume > 0 ? 0 : this.loud);
    return settings.volume > 0;
  }

  setVolume(v: number): void {
    settings.volume = v;
    this.audio.setVolume(v);
    saveSettings();
  }

  setMusic(v: number): void {
    settings.music = v;
    this.audio.setMusic(v);
    saveSettings();
  }

  /** Back to an untouched dungeon behind the title screen. */
  leave(): void {
    this.restart();
    this.started = false;
  }

  /** A new game at the chosen difficulty. */
  restart(): void {
    this.started = true;
    this.audio.unlock();
    this.session.restart(settings.difficulty, settings.classId, startingGear(settings.classId));
    this.build(this.session.dungeon);
    this.effects.clear();
    this.resetViews();
    this.centreOnPlayer();
    this.paused = false;
    this.controls.swallow();
    this.events.emit('sim', { type: 'roomEntered', roomId: 0 } satisfies SimEvent);
  }

  /** How far away a foe can be and still be aimed at without a mouse. */
  private reach(me: PlayerState): number {
    const { attack } = kitOf(me);
    return attack.ranged ? Math.min(8, attack.reach) : 0;
  }

  me(): PlayerState {
    return this.session.state.players.find((p) => p.playerId === this.session.localId)!;
  }

  private resetViews(): void {
    for (const v of this.views.values()) v.destroy();
    this.views.clear();
    for (const image of this.hatchets.values()) image.destroy();
    this.hatchets.clear();
    this.fixtures.viewer = this.me().classId;
    this.fixtures.reset(this.session.state);
    this.showSecret();
  }

  /** Someone's picture, made the first time they come near the screen. */
  private viewOf(e: Entity): ActorView {
    let view = this.views.get(e.id);
    if (!view) this.views.set(e.id, (view = new ActorView(this, e, e.kind === 'player' && e.playerId === this.session.localId, this.wardrobe)));
    return view;
  }

  private showSecret(): void {
    const { opened } = this.session.state;
    const found = this.session.dungeon.barriers.some((b) => b.kind === 'cracked' && opened.includes(b.id));
    this.ground.reveal(found);
    this.scenery.reveal(found);
    this.lighting.revealed = found;
  }

  private mood(): Mood {
    if (!this.started) return 'none';
    if (this.boss()) return 'captain';
    const me = this.me();
    const hunted = this.session.state.enemies.some((e) => e.action !== 'dead' && e.targetId !== null && Math.hypot(e.x - me.x, e.y - me.y) < 13);
    return hunted ? 'fight' : 'explore';
  }

  /** What is on the screen, in world pixels. */
  private onScreen(): View {
    const { width, height, zoom } = this.cameras.main;
    return { x: this.view.x - width / zoom / 2, y: this.view.y - height / zoom / 2, width: width / zoom, height: height / zoom };
  }

  /** About 13.5 m from top to bottom on a wide screen, and never much less than 11 m across. */
  private fit(): void {
    const { width, height } = this.scale;
    const zoom = Math.min(Math.max(height / (13.6 * TILE), width / (25 * TILE)), width / (11.4 * TILE));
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
      const input = this.controls.read(at.x * TILE, at.y * TILE, TILE, this.session.state.enemies, this.reach(me), (e) => this.session.map.clearShot(me.x, me.y, e.x, e.y));
      const { events, consumed } = this.session.update(dt, input);
      if (consumed) this.controls.consumed();
      for (const ev of events) this.react(ev);
    } else {
      this.controls.consumed();
    }

    const at = this.session.positionOf(me);
    this.follow(at.x * TILE, at.y * TILE, dt);
    const view = this.onScreen();
    this.ground.update(view);
    const { players, enemies } = this.session.state;
    for (const p of players) this.wardrobe.keepUp(p);
    this.telegraphs.clear();
    this.trails.clear();
    this.bars.clear();
    const shown: Shown[] = [];
    for (const e of [...players, ...enemies] as Entity[]) {
      const pos = this.session.positionOf(e);
      const [x, y] = [pos.x * TILE, pos.y * TILE];
      if (!near(view, x, y, x, y, 3 * TILE)) {
        this.views.get(e.id)?.hide();
        continue;
      }
      shown.push({ e, x, y });
      this.viewOf(e).update(e, pos, this.seconds, this.paused ? 0 : dt, this.fixtures.inWater(pos));
      if (e.action === 'dead' || hidden(e)) continue;
      this.drawSwing(e, pos.x * TILE, pos.y * TILE);
      this.effects.watch(e);
      if (e.kind === 'enemy' && !ENEMIES[e.type].boss && e.action !== 'rise' && (e.hp < e.maxHp || e.targetId !== null)) this.drawHealth(e, pos.x * TILE, pos.y * TILE);
    }

    this.fixtures.update(this.session.state, this.seconds, this.paused ? 0 : dt, shown);
    for (const s of this.session.state.shells) this.drawFall(s.x * TILE, s.y * TILE, s.r * TILE, 1 - s.left / s.total);

    this.gatherHatchets();
    for (const b of this.session.state.bolts) {
      const pos = this.session.positionOfBolt(b);
      if (b.kind === 'axe') {
        this.drawHatchet(b, pos.x * TILE, pos.y * TILE);
        continue;
      }
      if (b.kind === 'ember') {
        this.drawEmber(b, pos.x * TILE, pos.y * TILE);
        continue;
      }
      const speed = Math.hypot(b.vx, b.vy);
      const [ux, uy] = [b.vx / speed, b.vy / speed];
      const [x, y] = [pos.x * TILE, pos.y * TILE];
      this.telegraphs.lineStyle(3, 0x000000, 0.35).lineBetween(x - ux * 13, y - uy * 13, x + ux * 9, y + uy * 9);
      const g = this.trails;
      const h = 34; // flies at chest height, above its shadow
      const tail = b.heavy ? 90 : 46;
      // A blur behind it that thins out, not a beam.
      for (const part of [1, 0.6, 0.35]) g.lineStyle(2, 0xd8cbb0, b.heavy ? 0.1 : 0.06).lineBetween(x - ux * tail * part, y - uy * tail * part - h, x, y - h);
      g.lineStyle(3, 0x8a6a42, 1).lineBetween(x - ux * 14, y - uy * 14 - h, x + ux * 8, y + uy * 8 - h);
      g.lineStyle(4, 0xe6e0d2, 1).lineBetween(x + ux * 7, y + uy * 7 - h, x + ux * 12, y + uy * 12 - h);
    }

    this.audio.update(dt, at, [...players, ...enemies], !this.started || this.paused, this.mood());
    this.scenery.update(this.seconds, view, { x: at.x * TILE, y: at.y * TILE });
    const lit = players.map((p) => {
      const q = this.session.positionOf(p);
      return { x: q.x * TILE, y: q.y * TILE };
    });
    const embers = this.session.state.bolts.filter((b) => b.kind === 'ember').map((b) => ({ x: b.x * TILE, y: b.y * TILE, size: b.heavy ? 1.1 : 0.7 }));
    this.lighting.update(this.seconds, view, lit, [...embers, ...this.effects.flashes(dt)]);
  }

  private readonly hatchets = new Map<number, Phaser.GameObjects.Image>();

  /** Takes away those that have hit something. */
  private gatherHatchets(): void {
    for (const [id, image] of this.hatchets) {
      if (this.session.state.bolts.some((b) => b.id === id)) continue;
      image.destroy();
      this.hatchets.delete(id);
    }
  }

  /** End over end, with its shadow running along the floor below it. */
  private drawHatchet(b: Bolt, x: number, y: number): void {
    let image = this.hatchets.get(b.id);
    if (!image) this.hatchets.set(b.id, (image = this.add.image(x, y, 'ironwork', 2).setScale(1.15).setDepth(DEPTH.light + 1)));
    const way = b.vx < 0 ? -1 : 1;
    image.setPosition(x, y - 36).setFlipX(way < 0).setRotation(way * this.seconds * 21);
    this.telegraphs.fillStyle(0x000000, 0.35).fillEllipse(x, y, 22, 10);
    // A glint behind it, so that it can be seen coming in the dark.
    const speed = Math.hypot(b.vx, b.vy);
    const [ux, uy] = [b.vx / speed, b.vy / speed];
    for (const [far, alpha] of [[26, 0.3], [48, 0.16], [72, 0.08]]) this.trails.lineStyle(3, 0xd8cdb4, alpha).lineBetween(x, y - 36, x - ux * far, y - 36 - uy * far);
  }

  /** A coal with a ragged tail, and the light it throws on the floor. */
  private drawEmber(b: Bolt, x: number, y: number): void {
    const speed = Math.hypot(b.vx, b.vy);
    const [ux, uy] = [b.vx / speed, b.vy / speed];
    const r = b.heavy ? 9 : 5;
    const h = 40;
    this.telegraphs.fillStyle(0xff8a3c, 0.09).fillEllipse(x, y, r * 13, r * 9).fillStyle(0xff8a3c, 0.1).fillEllipse(x, y, r * 7, r * 5);
    const g = this.trails;
    for (let i = 7; i > 0; i--) {
      const wobble = Math.sin(this.seconds * 40 + i * 1.9 + b.id) * r * 0.32;
      g.fillStyle(i > 4 ? 0x5a2412 : 0xb4481a, 0.62 - i * 0.07).fillCircle(x - ux * i * r * 0.85 - uy * wobble, y - uy * i * r * 0.85 + ux * wobble - h, r * (1.05 - i * 0.1));
    }
    g.fillStyle(0xd9641f, 0.95).fillCircle(x, y - h, r).fillStyle(0xffd48a, 0.95).fillCircle(x + ux * r * 0.2, y + uy * r * 0.2 - h, r * 0.55);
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

  /** Where a cannonball will land. The inner disc fills as it falls. */
  private drawFall(x: number, y: number, r: number, progress: number): void {
    const g = this.telegraphs;
    g.fillStyle(0x8c1108, 0.14).fillCircle(x, y, r);
    g.fillStyle(0xb0200f, 0.12 + 0.2 * progress).fillCircle(x, y, r * progress);
    g.lineStyle(2.5, progress > 0.8 ? 0xf3dfb0 : 0xd23018, 0.4 + 0.5 * progress).strokeCircle(x, y, r);
  }

  /** The warning on the floor before a foe's blow, and the arc a blade leaves. */
  private drawSwing(e: Entity, x: number, y: number): void {
    if (e.action !== 'attack') return;
    const def = attackOf(e);
    const { phase, progress } = attackPhase(def, e.actionTime);
    const half = def.arc / 2;

    if (def.ranged) {
      // The line he is aiming along. It thickens until the string goes.
      if (phase !== 'windup' || e.kind === 'player') return;
      const map = this.session.map;
      let far = def.reach;
      while (far > 0.6 && !map.clearShot(e.x, e.y, e.x + Math.cos(e.facing) * far, e.y + Math.sin(e.facing) * far)) far -= 0.25;
      const g = this.telegraphs;
      const set = def.windup - e.actionTime <= 0.14;
      g.lineStyle(set ? 3 : 1 + progress * 1.5, set ? 0xf3dfb0 : 0xc02a18, 0.2 + 0.5 * progress);
      g.lineBetween(x + Math.cos(e.facing) * 24, y + Math.sin(e.facing) * 24, x + Math.cos(e.facing) * far * TILE, y + Math.sin(e.facing) * far * TILE);
      return;
    }
    if (e.kind === 'enemy') {
      if (phase === 'recovery') return;
      const g = this.telegraphs;
      const reach = (def.reach + 0.3) * TILE;
      const strength = phase === 'windup' ? progress : 1;
      if (def.shape === 'slam') {
        const [cx, cy] = [x + Math.cos(e.facing) * def.ahead! * TILE, y + Math.sin(e.facing) * def.ahead! * TILE];
        g.fillStyle(0x8c1108, 0.12).fillCircle(cx, cy, def.reach * TILE);
        g.fillStyle(0xb0200f, 0.1 + 0.2 * strength).fillCircle(cx, cy, def.reach * TILE * strength);
        g.lineStyle(2.5, 0xd23018, 0.35 + 0.5 * strength).strokeCircle(cx, cy, def.reach * TILE);
        return;
      }
      if (def.shape === 'whirl') {
        // A band, not a disc: right up against him is safe.
        const r = def.ahead! * TILE;
        const wide = (def.reach + 0.25) * 2 * TILE;
        g.lineStyle(wide, 0xb0200f, 0.1 + 0.16 * strength).strokeCircle(x, y, r);
        g.lineStyle(2, 0xd23018, 0.3 + 0.5 * strength)
          .strokeCircle(x, y, r - wide / 2)
          .strokeCircle(x, y, r + wide / 2);
        return;
      }
      if (def.shape === 'throw') {
        if (phase !== 'windup') return;
        const [ux, uy] = [Math.cos(e.facing), Math.sin(e.facing)];
        const wide = (def.reach + 0.2) * TILE;
        const long = def.ahead! * TILE;
        const corner = (along: number, side: number) => new Phaser.Math.Vector2(x + ux * along - uy * wide * side, y + uy * along + ux * wide * side);
        const set = def.windup - e.actionTime <= 0.2; // his aim is fixed from here
        g.fillStyle(0xb0200f, 0.08 + 0.2 * strength).fillPoints([corner(0, 1), corner(long * strength, 1), corner(long * strength, -1), corner(0, -1)], true);
        g.lineStyle(2, set ? 0xf3dfb0 : 0xd23018, 0.3 + 0.5 * strength).strokePoints([corner(0, 1), corner(long, 1), corner(long, -1), corner(0, -1)], true);
        return;
      }
      if (def.shape === 'charge') {
        if (phase !== 'windup') return;
        const [ux, uy] = [Math.cos(e.facing), Math.sin(e.facing)];
        const wide = (e.radius + def.reach + 0.1) * TILE;
        const long = (def.pounce ? e.burst : def.speed!) * def.active * TILE;
        const corner = (along: number, side: number) => new Phaser.Math.Vector2(x + ux * along - uy * wide * side, y + uy * along + ux * wide * side);
        g.fillStyle(0x8c1108, 0.12).fillPoints([corner(0, 1), corner(long, 1), corner(long, -1), corner(0, -1)], true);
        g.fillStyle(0xb0200f, 0.1 + 0.2 * strength).fillPoints([corner(0, 1), corner(long * strength, 1), corner(long * strength, -1), corner(0, -1)], true);
        g.lineStyle(2, 0xd23018, 0.3 + 0.5 * strength).strokePoints([corner(0, 1), corner(long, 1), corner(long, -1), corner(0, -1)], true);
        return;
      }
      g.fillStyle(0x8c1108, 0.06 + 0.2 * strength);
      g.slice(x, y, reach, e.facing - half, e.facing + half, false);
      g.fillPath();
      // The rim turns pale for the moment in which raising the shield will parry.
      const cls = kitOf(this.me());
      const window = (def.heavy ? cls.parryWindowHeavy : cls.parryWindow) * this.me().parryEase;
      const now = cls.shieldArc > 0 && (phase === 'active' || def.windup - e.actionTime <= window);
      if (now) g.lineStyle(3, 0xf3dfb0, 0.85);
      else g.lineStyle(1.5, 0xc02a18, 0.15 + 0.45 * strength);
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
    if (e.heavy) {
      // Straight down from over the shoulder: a curve from above the head to the floor in front.
      const [cx, cy] = [Math.cos(e.facing), Math.sin(e.facing)];
      const reach = def.reach * TILE * 0.8;
      const point = (t: number) => {
        const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
        return { x: x + cx * reach * (0.75 * b + c) - cx * 14 * a, y: y - 98 * a + b * (cy * reach * 0.75 - 92) + c * (cy * reach - 14) };
      };
      const lead = phase === 'active' ? progress : 1;
      for (let i = 0; i < 10; i++) {
        const t = lead - i * 0.06;
        if (t <= 0.06) break;
        const [p0, p1] = [point(t - 0.06), point(t)];
        g.lineStyle(9 - i * 0.7, 0xffe2ae, fade * (0.42 - i * 0.04)).lineBetween(p0.x, p0.y, p1.x, p1.y);
      }
      return;
    }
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

  /** The boss, while he is up and fighting. */
  boss(): EnemyState | null {
    return this.session.state.enemies.find((e) => ENEMIES[e.type].boss && e.targetId !== null && e.action !== 'dead') ?? null;
  }

  private react(ev: SimEvent): void {
    this.effects.handle(ev, this.session.state);
    if (ev.type === 'barrierOpened') {
      this.fixtures.open(ev.id);
      this.showSecret();
      this.cameras.main.shake(ev.kind === 'gate' ? 1600 : 320, ev.kind === 'gate' ? 0.0016 : 0.008);
    } else if (ev.type === 'locked') {
      // The clang comes when they reach the floor.
      this.time.delayedCall(220, () => {
        for (const b of this.session.dungeon.barriers) {
          if (b.kind !== 'bars' || b.roomId !== ev.roomId) continue;
          for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) this.effects.thud(x + 0.5, y + 0.5, 6);
        }
        this.cameras.main.shake(260, 0.006);
      });
    } else if (ev.type === 'rise') {
      const who = this.session.state.enemies.find((e) => e.id === ev.actorId)!;
      if (dropsIn(who, this.fixtures.inWater(ev))) {
        this.time.delayedCall(RISE_TIME * 980, () => {
          this.effects.thud(ev.x, ev.y);
          this.audio.play('stepHeavy', ev, 1.6);
        });
      }
    } else if (ev.type === 'broadside') {
      this.cameras.main.shake(500, 0.004);
    } else if (ev.type === 'mimic') {
      this.viewOf(this.session.state.enemies.find((e) => e.id === ev.actorId)!).hit();
    }
    this.audio.handle(ev, this.session.state);
    const me = this.me();
    const cam = this.cameras.main;
    if (ev.type === 'hit') {
      this.views.get(ev.targetId)?.hit();
      if (ev.targetId === me.id) cam.shake(140, 0.004 + Math.min(0.006, ev.damage * 0.0002));
      else if (ev.sourceId === me.id) cam.shake(me.heavy && !CLASSES[me.classId].attack.ranged ? 130 : 60, me.heavy && !CLASSES[me.classId].attack.ranged ? 0.006 : 0.0016);
    } else if (ev.type === 'block' && ev.targetId === me.id) {
      cam.shake(ev.broken ? 220 : 90, ev.broken ? 0.008 : 0.003);
    } else if (ev.type === 'slam' || ev.type === 'crash' || ev.type === 'enraged') {
      cam.shake(ev.type === 'enraged' ? 600 : 260, ev.type === 'enraged' ? 0.004 : 0.009);
    } else if (ev.type === 'blast') {
      cam.shake(220, 0.006);
    } else if (ev.type === 'ward' && ev.actorId === me.id) {
      cam.shake(120, 0.003);
    } else if (ev.type === 'parry' && ev.targetId === me.id) {
      this.views.get(ev.sourceId)?.hit();
      cam.shake(110, 0.005);
    }
    this.events.emit('sim', ev);
  }
}
