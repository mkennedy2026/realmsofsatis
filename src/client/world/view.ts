/** All that can be seen of the world: a level, everyone in it, and what happens there. The rules know nothing of it. */
import * as THREE from 'three';
import { RISE_TIME } from '../../sim/ai';
import { attackOf, attackPhase, hidden, servantSize } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { ENEMIES } from '../../sim/data/enemies';
import { SKILLS, type AbilityKind } from '../../sim/data/skills';
import type { Worn } from '../../sim/data/worn';
import type { Dungeon } from '../../sim/dungeon/types';
import { inRoom } from '../../sim/senses';
import { kitOf } from '../../sim/items';
import type { Bolt, EnemyState, Entity, PlayerState, SimEvent, WorldState } from '../../sim/types';
import { ELITE_COLORS } from '../config';
import { Bolts } from './bolts';
import { type Arms, type CastId, cast, clad, loadArms, present } from './cast';
import type { View } from './crowd';
import { between, entrance } from './entrance';
import { Effects, spark } from './effects';
import { Field, type Lamp } from './field';
import { Figure, dropsIn } from './figure';
import { Fixtures, type Shown, piece } from './fixtures';
import { type Flame, Flames } from './flames';
import type { Foot } from './gait';
import { Laid } from './laid';
import { BREATH } from '../../sim/kingSpecials';
import { BrokenFloor } from './brokenFloor';
import { Lava } from './lava';
import { Phials } from './phials';
import { machineryOf } from '../../sim/traps';
import { type Kit, Level, loadMachine, loadKit } from './level';
import { type Model, type Skin, model, picture, skin } from './load';
import { Marks, type Tone, tone } from './marks';
import { MimicFigure } from './mimic';
import { DepthsFigure } from './depthsFigure';
import { Pieces } from './things';
import { type Spark, Stage } from './stage';
import type { CollisionMap } from '../../sim/collision';
import { CameraClearance } from '../camera/clearance';
import { Castle } from './castle';
import { DungeonCeiling } from '../camera/ceiling';
import { kingIntroFor, kingIntroShot } from '../camera/kingIntro';
import { lit } from './shade';

type ActorFigure = Figure | MimicFigure | DepthsFigure;

/** How much of the local hero to dither away when the camera is squeezed to `boom` metres behind them. */
export const heroThinAt = (boom: number): number => Math.max(0, Math.min(0.85, (2.2 - boom) / 1.4));

interface ShoulderFrame {
  yaw: number;
  pitch: number;
  /** Requested boom length in metres, not the slider value. */
  distance: number;
  map: CollisionMap;
}

/** Abilities that are done with the edge of what is in the hand. */
const CUTS: ReadonlySet<AbilityKind> = new Set(['thrust', 'judge']);
const GILT: Tone = [1, 0.82, 0.46];
const FURNACE: Tone = [1, 0.36, 0.08];
/** The colour of the air behind a blade, by who holds it. */
const STEEL: Tone = [0.92, 0.89, 0.83];
/** Room around the screen within which people are kept up, in metres. */
const ROOM = 2.5;
/** How near a boss, in metres, someone still outside his room is shown his entrance. */
const BESIDE_HALL = 26;

/** What the picture is made from, once a frame. */
export interface Moment {
  state: WorldState;
  me: PlayerState;
  /** Where someone, or something that flies, is shown: a little behind the rules. */
  at(e: Entity): { x: number; y: number };
  boltAt(b: Bolt): { x: number; y: number };
  late: number;
  /** How far the eye leans away from the player. */
  lead: { x: number; y: number };
  /** Whom the eye follows, if not the player. */
  watched?: PlayerState;
}

/** Someone's foot has come down. */
export interface Step {
  e: Entity;
  x: number;
  y: number;
}

/** How far round a hidden room the light is worked out again once it is opened: as far as a torch throws. */
const SPILL = 8;

/** Who stands by each of the camp's trades, in the order of STATIONS. */
const KEEPERS = ['sergeant', 'smith', 'hermit', 'trader'] as const;

export class WorldView {
  readonly stage: Stage;
  effects!: Effects;
  fixtures!: Fixtures;
  pieces!: Pieces;
  level: Level | null = null;
  /** Feet that came down in the last frame. */
  steps: Step[] = [];
  onWarn: (id: number, on: boolean, where: { x: number; y: number }) => void = () => {};
  private kit!: Kit;
  private arms!: Arms;
  private beast: { model: Model<unknown>; skin: Skin } | null = null;
  private marks!: Marks;
  private lava!: Lava;
  private brokenFloor?: BrokenFloor;
  private over!: Marks;
  private flames!: Flames;
  private bolts!: Bolts;
  private laid!: Laid;
  private readonly phials = new Phials();
  private field: Field | null = null;
  private dungeon: Dungeon | null = null;
  private shoulder: ShoulderFrame | null = null;
  private shoulderActive = false;
  kingEntrance = false;
  private clearance?: CameraClearance;
  private ceiling?: DungeonCeiling | Castle;
  private rock?: THREE.MeshStandardMaterial;
  private timber?: THREE.MeshStandardMaterial;
  private readonly figures = new Map<number, ActorFigure>();
  private seconds = 0;
  private readonly traders: { figure: Figure; pack: THREE.Object3D | null; x: number; y: number }[] = [];
  /** Lamps lit since the level was put up. */
  private readonly added: Lamp[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas);
  }

  setShoulder(frame: ShoulderFrame | null): void {
    this.shoulder = frame;
  }

  /** Everything but the figures. */
  async load(): Promise<void> {
    const { stage } = this;
    await stage.load();
    const [kit, arms, stains] = await Promise.all([loadKit(stage.env), loadArms(stage.env), picture('stains', { colour: true })]);
    this.kit = kit;
    this.arms = arms;
    this.marks = new Marks(stage.scene);
    this.lava = new Lava(stage.scene);
    this.over = new Marks(stage.scene, true);
    this.flames = new Flames(stage.scene);
    this.effects = new Effects(stage.scene, stains, (p) => this.fixtures.inWater(p));
    this.bolts = new Bolts(kit, arms, this.iron(), this.effects.specks, this.effects.ribbons);
    this.laid = new Laid(arms, this.effects.specks);
    stage.scene.add(this.bolts.group, this.laid.group, this.phials.group);
  }
  /** Fetches the figures of these. */
  async fetch(names: readonly CastId[]): Promise<void> {
    await Promise.all(
      names.map(async (n) => {
        if (present(n)) return;
        if (n !== 'mimic') return void (await cast(n, this.stage.env));
        const [m, s] = await Promise.all([model('mimic'), skin('mimic')]);
        this.beast = { model: m, skin: s };
      }),
    );
  }

  /** Wait for each distinct kit in the starting party before showing the world. */
  async fetchHeroes(players: readonly { classId: PlayerState['classId']; worn?: Pick<Worn, 'suit'> }[]): Promise<void> {
    await Promise.all(players.map(({ classId, worn }) => cast(classId, this.stage.env, worn?.suit)));
  }

  private iron = (): THREE.MeshStandardMaterial => clad(this.arms.skin, this.stage.env, { thin: { value: 0 }, aura: { value: new THREE.Color(0.03, 0.032, 0.036) } });

  /** Puts a level up, in place of the last if there was one, and works out its light. */
  async enter(d: Dungeon, rest: () => Promise<void> = () => new Promise((r) => setTimeout(r))): Promise<void> {
    if (this.dungeon === d) return;
    const { stage } = this;
    const machines = new Set(machineryOf(d).map(m => m.kind));
    await Promise.all([...machines].map(kind => loadMachine(this.kit, stage.env, kind === 'crusher' ? 'claw' : kind)));
    if (d.realm === 'depths' && (d.traps.some(t => t.kind === 'spikes') || d.puzzles.some(p => p.grid))) await loadMachine(this.kit, stage.env, 'spikeworks');
    // The same stones, furnished anew for another difficulty, keep their light.
    const stands = this.dungeon?.tiles === d.tiles && this.level !== null;
    this.brokenFloor?.dispose();
    this.brokenFloor = undefined;
    this.fixtures?.dispose();
    this.pieces?.dispose();
    for (const t of this.traders.splice(0)) {
      t.figure.dispose();
      t.pack?.removeFromParent();
    }
    this.dungeon = d;
    // Built again only if the shoulder camera is used in the new place.
    this.ceiling?.dispose();
    this.ceiling = undefined;
    this.clearance = undefined;
    if (!stands) {
      this.level?.dispose();
      this.field?.dispose();
      this.level = new Level(d, this.kit);
      stage.scene.add(this.level.group);
    }
    await this.man(d);
    this.fixtures = new Fixtures(d, this.kit, this.effects.specks, this.iron);
    this.fixtures.onWarn = (id, on, where) => this.onWarn(id, on, where);
    stage.scene.add(this.fixtures.group);
    this.pieces = new Pieces(d, this.kit, this.effects.specks);
    stage.scene.add(this.pieces.group);
    this.added.length = 0;
    if (stands) return;
    const level = this.level!;
    this.field = new Field(stage.renderer, level.d, stage.moonWay);
    stage.field = this.field;
    await this.field.light(level.d, level.lamps, level.blocks(), null, rest);
  }

  /** Merchants, who stand by their wares, and those who mind the camp's trades. */
  private async man(d: Dungeon): Promise<void> {
    for (const p of d.props) {
      if (p.kind !== 'trader' && p.kind !== 'keeper') continue;
      const figure = new Figure(await cast(p.kind === 'trader' ? 'trader' : KEEPERS[p.variant], this.stage.env), this.arms, { facing: Math.PI / 2 });
      figure.group.position.set(p.x, 0, p.y);
      this.stage.scene.add(figure.group);
      // Only a travelling merchant has a pack beside them; in the camp the counter is already there.
      const pack = p.kind === 'trader' ? piece(this.kit, 'relics', 'traderpack') : null;
      if (pack) {
        pack.position.set(p.x, 0, p.y);
        pack.rotation.y = -Math.PI / 2;
        this.stage.scene.add(pack);
      }
      this.traders.push({ figure, pack, x: p.x, y: p.y });
    }
  }

  /** Everything as the given state has it, with nothing left over from before. */
  reset(state: WorldState, me: PlayerState): void {
    for (const f of this.figures.values()) f.dispose();
    this.figures.clear();
    this.effects.clear();
    this.brokenFloor?.dispose();
    this.brokenFloor = undefined;
    this.lava.update([], this.seconds);
    this.bolts.clear();
    this.laid.clear();
    this.phials.clear();
    this.fixtures.reset(state);
    this.pieces.reset();
    this.unveil(state);
    if (this.shoulderActive) this.stage.prepareShoulder(null, 0);
    this.shoulderActive = false;
    this.kingEntrance = false;
    this.roof(null);
    this.stage.update(me, { x: 0, y: 0 }, [], this.seconds, 0.3, true);
  }

  /** Shows or hides what lies behind a cracked wall. */
  private unveil(state: WorldState): void {
    const level = this.level;
    if (!level) return;
    const on = this.dungeon!.barriers.some((b) => b.kind === 'cracked' && state.opened.includes(b.id));
    if (on === level.revealed) return;
    level.reveal(on);
    // The light was worked out with that room still solid rock. Work it out again there, or it is pitch black inside.
    const rooms = level.whole.rooms.filter((r) => level.whole.secretRooms.includes(r.id));
    if (!rooms.length) return;
    const area = {
      x0: Math.max(0, Math.min(...rooms.map((r) => r.x0)) - SPILL),
      y0: Math.max(0, Math.min(...rooms.map((r) => r.y0)) - SPILL),
      x1: Math.min(level.whole.width, Math.max(...rooms.map((r) => r.x1)) + 1 + SPILL),
      y1: Math.min(level.whole.height, Math.max(...rooms.map((r) => r.y1)) + 1 + SPILL),
    };
    void this.field?.light(level.d, level.lamps, level.blocks(), area);
  }

  /** How high the top of someone's head is, in metres, if they are being drawn. */
  headOf(id: number): number | null {
    const figure = this.figures.get(id);
    return figure ? figure.tall + figure.lift : null;
  }

  /** Someone's figure, made when they first come near the screen. Null while it is still on its way. */
  private figureOf(e: Entity): ActorFigure | null {
    const has = this.figures.get(e.id);
    let made: ActorFigure | null = null;
    if (e.kind === 'player') {
      const suit = e.worn?.suit;
      const dressed = present(e.classId, suit);
      // Hosted snapshots can add or refit a hero after the loading screen.
      if (!dressed) void cast(e.classId, this.stage.env, suit);
      const c = dressed ?? present(e.classId);
      if (has instanceof Figure && (!c || has.cast === c)) return has;
      if (c) made = new Figure(c, this.arms, e);
    } else if (has) return has;
    else if (e.type === 'mimic') {
      if (this.beast) made = new MimicFigure(this.beast.model, this.beast.skin, this.stage.env, e as EnemyState);
    } else {
      const c = present(e.type);
      if (c) made = c.joints ? new DepthsFigure(c, e as EnemyState) : new Figure(c, this.arms, e);
    }
    if (!made) return has ?? null;
    has?.dispose();
    this.stage.scene.add(made.group);
    this.figures.set(e.id, made);
    return made;
  }

  /** Roof overhead while the eye is at the shoulder; rebuilt when a hidden room opens or the level changes. */
  private roof(d: Dungeon | null): void {
    if (this.ceiling && d && this.ceiling.visible !== d) {
      this.ceiling.dispose();
      this.ceiling = undefined;
    }
    if (d && !this.ceiling && this.kit) {
      if (d.realm === 'depths') {
        const earth = this.kit.floors.earth;
        this.rock ??= lit(new THREE.MeshStandardMaterial({ map: earth.map, normalMap: earth.normalMap, color: new THREE.Color(1.25, 1.1, 0.98), roughness: 1, side: THREE.DoubleSide }), { off: 0.3, key: 'ceiling' });
        const planks = this.kit.floors.planks;
        this.timber ??= lit(new THREE.MeshStandardMaterial({ map: planks.map, normalMap: planks.normalMap, color: new THREE.Color(1.45, 1.3, 1.12), roughness: 1, vertexColors: true }), { off: 0.3, key: 'beam' });
        this.ceiling = new DungeonCeiling(d, this.rock, this.timber);
      } else this.ceiling = new Castle(d, this.kit.floors.flagstone, this.kit.floors.earth.map, this.kit);
      this.stage.scene.add(this.ceiling.group);
    }
    if (this.ceiling) this.ceiling.group.visible = !!d;
  }

  /** Update the boom before mouse-look aiming as well as after simulation movement. */
  prepareShoulder(eye: { x: number; y: number }, dt: number, intro?: { king: EnemyState; at: { x: number; y: number } }): void {
    const { stage, shoulder } = this;
    const visible = this.level?.d ?? this.dungeon;
    this.kingEntrance = false;
    if (shoulder && visible && shoulder.map.dungeon === this.dungeon) {
      if (this.clearance?.visible !== visible) this.clearance = new CameraClearance(visible);
      const pivot = new THREE.Vector3(eye.x, 1.47, eye.y);
      const shot = intro && kingIntroShot(intro.king, intro.at, shoulder.map, this.clearance, stage.camera.aspect);
      this.kingEntrance = !!shot;
      stage.prepareShoulder({ ...shoulder, pivot, solids: shot ? [] : this.clearance.near(shoulder.map, pivot, shoulder.distance) }, dt, shot);
      this.shoulderActive = true;
    } else if (this.shoulderActive) {
      stage.prepareShoulder(null, dt);
      this.shoulderActive = false;
    }
  }

  update(m: Moment, dt: number, cameraDt = dt): void {
    const { stage, effects, marks, over, level } = this;
    const { state, me } = m;
    this.seconds += dt;
    const { seconds } = this;
    const viewer = m.watched ?? me;
    const eye = m.at(viewer);
    const king = this.shoulder && this.dungeon ? kingIntroFor(state, this.dungeon, viewer) : undefined;
    this.prepareShoulder(eye, cameraDt, king && { king, at: m.at(king) });
    this.roof(this.shoulderActive ? level?.d ?? this.dungeon : null);
    const v = stage.view();
    marks.begin(seconds);
    over.begin(seconds);
    const sparks: Spark[] = effects.update(dt, marks, over, stage.camera.position);

    this.steps = [];
    const shown: Shown[] = [];
    const flames: Flame[] = [];
    const here = new Set<number>();
    for (const e of [...state.players, ...state.enemies, ...state.servants] as Entity[]) {
      here.add(e.id);
      const { x, y } = m.at(e);
      const inside = x > v.x0 - ROOM && x < v.x1 + ROOM && y > v.y0 - ROOM && y < v.y1 + ROOM;
      const figure = inside ? this.figureOf(e) : (this.figures.get(e.id) ?? null);
      if (!inside) {
        // Gone from sight, he is put away: he will be made anew if he comes back.
        if (figure && e.kind === 'enemy') {
          figure.dispose();
          this.figures.delete(e.id);
        }
        continue;
      }
      shown.push({ e, x, y, figure });
      const wet = this.fixtures.inWater({ x, y });
      figure?.update(e, { x, y, wet }, seconds, dt, m.late);
      if (e.id === me.id && figure && 'glaze' in figure) {
        if (this.shoulderActive) {
          const boom = Math.hypot(stage.camera.position.x - x, stage.camera.position.y - 1.47, stage.camera.position.z - y);
          figure.glaze.thin.value = Math.max(figure.glaze.thin.value, heroThinAt(boom));
        }
        // A bowstring cannot be dithered: left solid it cuts across the faded hero and the view.
        // Set either way, so that it comes back when the shoulder view is left.
        figure.group.traverse((o) => { if (o instanceof THREE.Line) o.visible = !this.shoulderActive || figure.glaze.thin.value < 0.3; });
      }
      if (this.shoulderActive && e.id === me.id && figure?.group.visible && (this.kingEntrance || stage.clipsNear(figure.group))) {
        figure.group.visible = false;
      }
      if (figure && dt > 0) for (const f of figure.steps as readonly Foot[]) this.steps.push({ e, x: f.x, y: f.y });
      this.underfoot(e, x, y, figure, e === me);
      if (e.kind === 'player' && e !== me && e.action !== 'dead') this.ally(e, x, y, figure);
      if (e.kind === 'player' && e.action !== 'dead') this.gifts(e, x, y, state);
      if (e.action === 'dead' || hidden(e)) continue;
      this.blade(e, figure);
      if (e.kind === 'enemy' && e.owner !== undefined) {
        // Your own dead stand in a violet ring, so they are never taken for the other sort.
        marks.shining(true).ring(x, y, 0.42 * servantSize(e), 0.035, [0.55, 0.25, 0.95], 0.65);
        effects.watch(e);
        this.health(e, x, y, figure);
        continue;
      }
      if (e.kind === 'enemy' && e.type === 'magmahound' && figure) {
        sparks.push(spark(x, 1.18 + figure.lift, y, [1, 0.22, 0.045], 14, 2.35));
      }
      if (e.kind === 'enemy' && e.type === 'minerboss' && e.action !== 'intro' && figure instanceof Figure) {
        const lamp = figure.spot('head', 0.61, 0, 0.22);
        sparks.push(spark(lamp.x, lamp.y, lamp.z, GILT, 17 * figure.glaze.heat!.value, 2.85));
      }
      if (e.kind === 'enemy' && e.type === 'furnaceguard' && figure instanceof Figure) sparks.push(this.hearth(figure));
      if (e.kind === 'enemy' && e.action === 'kingSpecial' && e.special?.kind === 'charge' && dt > 0 &&
        Math.random() < dt * (e.special.phase === 'active' ? 42 : 12)) effects.specks.burst('dust', 3, x, 0.19, y, e.facing + Math.PI, 2.2);
      effects.watch(e);
      if (e.kind === 'enemy') {
        if (e.burn > 0) flames.push({ x: x + 0.05, y: 0.7, z: y, size: 0.62, seed: (e.id * 0.31) % 1 }, { x: x - 0.12, y: 1.15, z: y - 0.05, size: 0.4, seed: (e.id * 0.71) % 1 });
        if (!ENEMIES[e.type].boss && e.action !== 'rise' && (e.hp < e.maxHp || e.targetId !== null)) this.health(e, x, y, figure);
      }
    }
    for (const [id, f] of this.figures) {
      if (here.has(id)) continue;
      f.dispose();
      this.figures.delete(id);
    }

    const breathing = shown.filter(({ e }) => e.kind === 'enemy' && e.action === 'kingSpecial' && e.special?.kind === 'breath');
    if (this.dungeon && (this.brokenFloor || breathing.length || state.hazards.some(h => h.kind !== 'cinders'))) {
      (this.brokenFloor ??= new BrokenFloor(stage.scene, this.dungeon)).update(state, v, seconds, dt, effects.specks);
    }
    for (const king of breathing) this.breathe(king, flames, sparks, dt);
    this.moltenGround(state, v, dt, sparks);
    for (const t of this.traders) {
      const inside = t.x > v.x0 - ROOM && t.x < v.x1 + ROOM && t.y > v.y0 - ROOM && t.y < v.y1 + ROOM;
      t.figure.group.visible = inside;
      if (t.pack) t.pack.visible = inside;
      if (!inside) continue;
      // Whoever it is turns to anyone who comes near.
      const off = Math.hypot(me.x - t.x, me.y - t.y);
      t.figure.still(null, seconds, off < 6 ? Math.atan2(me.y - t.y, me.x - t.x) : Math.PI / 2);
      marks.shining(false).gleam(t.x, 0.012, t.y + 0.04, 0.8, 0.76, [0, 0, 0], 0.62, false);
    }
    this.fixtures.update(state, seconds, dt, shown, v, marks, over);
    this.pieces.update(state, seconds, dt, v, me.id, marks, over, this.shoulderActive ? this.shoulder?.map : undefined);
    this.bolts.update(state.bolts, m.boltAt, seconds, dt, marks);
    this.laid.update(state, seconds, dt, marks);
    this.phials.update(state, seconds, dt, v, marks, me.id);
    if (level) {
      level.smash(state.smashed);
      level.update(v, this.shoulderActive && this.ceiling instanceof Castle);
      for (const f of level.fires) if (f.x > v.x0 && f.x < v.x1 && f.y > v.y0 && f.y < v.y1) flames.push({ x: f.x, y: f.h, z: f.y, size: f.size, seed: (f.x * 0.618 + f.y * 0.37) % 1 });
    }
    flames.push(...this.bolts.flames, ...this.pieces.flames);
    if (this.shoulderActive && this.ceiling instanceof Castle) this.ceiling.update(stage.camera, flames);
    this.flames.update(flames, v, seconds);
    sparks.push(...this.bolts.lights, ...this.fixtures.lights, ...this.pieces.lights);
    // Only a few lights can move about: the ones that count most from here
    const weight = (s: Spark) => (s.colour[0] + s.colour[1] + s.colour[2]) / (3 + (s.x - eye.x) ** 2 + (s.y - eye.y) ** 2);
    sparks.sort((a, b) => weight(b) - weight(a));
    marks.end();
    over.end();
    effects.ribbons.end();
    // The overhead reveal still pans its look target; the shoulder cut is already set before culling.
    let lead = m.lead;
    for (const e of state.enemies) {
      // Whoever comes in behind the first is shown it too.
      if (e.action !== 'intro' || !this.dungeon || !(inRoom(this.dungeon.rooms[e.roomId], eye.x, eye.y) || Math.hypot(e.x - eye.x, e.y - eye.y) < BESIDE_HALL)) continue;
      const p = entrance(e);
      // Allow for the full overhead swing beneath the nameplate before pulling back.
      const raised = e.type === 'minerboss' || e.type === 'kingdong';
      const weight = between(p, 0, 0.23) - (raised ? between(p, 0.74, 0.92) : between(p, 0.66, 0.91));
      if (!weight && !(this.kingEntrance && e === king)) break;
      const others = state.enemies.filter(o => o.roomId === e.roomId && o.action === 'intro');
      const x = others.reduce((sum, o) => sum + o.x, 0) / others.length;
      const y = others.reduce((sum, o) => sum + o.y, 0) / others.length;
      // Borrow a moving light for the close-up; the player's own light is still at the door.
      if (this.kingEntrance && e === king) {
        const cam = stage.camera.position;
        sparks.unshift(spark(x + (cam.x - x) * 0.36, 3.6, y + (cam.z - y) * 0.36, GILT, 96, 7));
        break;
      }
      if (raised) sparks.unshift(spark(x - 1.3, 3.6, y + 1.9, GILT, 96 * weight, 6));
      const headroom = raised ? (stage.height < 520 ? (e.type === 'kingdong' ? 3.95 : 3.4) : 2.35) : 1.15;
      lead = { x: lead.x + weight * (x - eye.x - lead.x), y: lead.y + weight * (y - eye.y - headroom - lead.y) };
      break;
    }
    stage.update(eye, lead, sparks, seconds, dt);
  }

  render(): void {
    this.stage.render();
  }

  /** A soft shadow where the body meets the floor, and the ring by which you know yourself, or an elite. */
  private underfoot(e: Entity, x: number, y: number, figure: ActorFigure | null, own: boolean): void {
    const { marks } = this;
    if (!figure || hidden(e)) return;
    const up = figure.lift;
    // Overhead, only its shadow gives it away.
    const k = Math.max(0, 1 - up / 6);
    marks.shining(false).gleam(x, 0.012, y + 0.04, (e.radius + 0.42) * (1 + up * 0.08), (e.radius + 0.36) * (1 + up * 0.08), [0, 0, 0], (e.action === 'dead' ? 0.35 : 0.62) * k, false);
    if (e.action === 'dead') return;
    if (own) marks.shining(true).ring(x, y, 0.5, 0.028, [0.79, 0.7, 0.48], 0.34, 0, 0.02);
    else if (e.kind === 'enemy' && e.elite && k > 0.9) {
      const c = tone(ELITE_COLORS[e.elite]);
      marks.shining(true).ring(x, y, e.radius + 0.34, 0.04, c, 0.6, 0.08, 0.02);
      marks.gleam(x, 0.018, y, 1.35, 1.35, c, 0.3, false);
    }
  }

  /** What someone's skills have set going around them. */
  private gifts(p: PlayerState, x: number, y: number, state: WorldState): void {
    const { marks, seconds } = this;
    const { p_shelter: shelter, w_frenzy: frenzy, p_linger: linger } = p.spans;
    if (shelter) {
      const k = Math.min(1, shelter / 0.5);
      marks.shining(true).ring(x, y, SKILLS.p_shelter.ability!.reach, 0.05, GILT, 0.32 * k, 0.04 * k);
      marks.ring(x, y, SKILLS.p_shelter.ability!.reach - 0.22, 0.02, GILT, (0.18 + 0.07 * Math.sin(seconds * 3)) * k);
    }
    if (linger) marks.shining(true).ring(x, y, 0.62, 0.025, GILT, 0.35 * Math.min(1, linger));
    if (frenzy) for (const e of state.servants) if (e.owner === p.id && e.action !== 'dead') marks.shining(true).gleam(e.x, 0.02, e.y, 1.5, 1.5, [0.42, 0.24, 0.6], 0.26 + 0.08 * Math.sin(seconds * 13 + e.id), false);
  }

  /** The light a furnace throws on the floor before it, and the haze about its mouth. */
  private hearth(figure: Figure): Spark {
    const heat = figure.glaze.heat!.value;
    const at = figure.spot('chest', 0.42, 0, 0);
    this.marks.shining(true).gleam(at.x, at.y, at.z, 0.36 + 0.07 * heat, 0.36 + 0.07 * heat, FURNACE, 0.13 + 0.1 * heat);
    return spark(at.x, at.y, at.z, FURNACE, 11 * heat, 2.1 + 0.5 * heat);
  }

  /** The line a blade draws through the air, from where it really is. */
  private blade(e: Entity, figure: ActorFigure | null): void {
    const able = e.kind === 'player' && e.action === 'ability' ? kitOf(e).ability : null;
    if ((e.action !== 'attack' && !(able && CUTS.has(able.kind))) || !(figure instanceof Figure) || !figure.edge) return;
    const def = able ?? attackOf(e);
    if (def.ranged) return;
    const { phase, progress } = attackPhase(def, e.actionTime);
    // It is seen a little before and after the part that cuts.
    const cuts = phase === 'active' || (phase === 'windup' && def.windup - e.actionTime < 0.05) || (phase === 'recovery' && progress * def.recovery < 0.06);
    if (!cuts || (def.shape && def.shape !== 'slam')) return;
    const [a, b] = figure.edge;
    const heavy = e.kind === 'player' ? e.heavy || able !== null : Boolean(def.heavy);
    this.effects.ribbons.cut(e.id, figure.spot('weapon', 0, 0, a), figure.spot('weapon', 0, 0, b), STEEL, heavy ? 0.5 : 0.36);
  }

  /** Burning air from the mouth out to the same cone and cover the host uses. */
  private breathe({ e, x, y, figure }: Shown, flames: Flame[], lamps: Spark[], dt: number): void {
    if (e.kind !== 'enemy' || !e.special || e.special.phase === 'rest') return;
    const map = this.brokenFloor?.map;
    if (!map) return;
    const { seconds } = this, a = e.facing;
    const mouth = figure?.spot('head', 0, 0, 0);
    const head = mouth ? mouth.y - 0.31 : 2.45;
    const origin = e.radius * 0.89;
    const sx = x + Math.cos(a) * origin, sy = y + Math.sin(a) * origin;
    if (e.special.phase === 'warn') {
      const k = Math.min(1, e.actionTime / BREATH.windup);
      flames.push({ x: sx, y: head - 0.1, z: sy, size: 0.15 + 0.52 * k, seed: 0.82, glow: 1.25 });
      lamps.push(spark(sx, head, sy, [1, 0.33, 0.06], 33 * k, 3.1));
      if (dt > 0 && Math.random() < dt * 21 * k) this.effects.specks.burst('embers', 2, sx, head, sy, a, 0.8);
      return;
    }
    const since = e.actionTime - BREATH.windup;
    const far = Math.min(BREATH.reach, origin + 25 * Math.max(0.07, since));
    for (let ray = -3; ray <= 3; ray++) {
      const turn = a + ray / 3 * BREATH.half;
      const cx = Math.cos(turn), cy = Math.sin(turn);
      const edge = Math.abs(ray) / 3;
      for (let i = 0; i < 13; i++) {
        const d = origin + (i + 0.5 + 0.42 * Math.sin(seconds * 16 + i * 1.2 + ray)) * 0.56;
        if (d > far) break;
        const px = x + cx * d, py = y + cy * d;
        if (!map.clearShot(e.x, e.y, px, py)) break;
        const k = (d - origin) / (BREATH.reach - origin);
        const height = head * (1 - k) ** 1.37 + 0.08;
        const size = (0.94 + 0.52 * Math.sin(k * Math.PI)) * (1 - 0.45 * edge) * Math.min(1, (far - d) * 1.65 + 0.22);
        flames.push({ x: px, y: height, z: py, size, seed: ((i * 37 + (ray + 3) * 53) % 97) / 97, glow: 0.12 });
        if (ray === 0 && i % 4 === 1) lamps.push(spark(px, height + 0.27, py, [1, 0.39, 0.075], 42, 3.2));
        if (dt > 0 && Math.random() < dt * (ray === 0 ? 5 : 1.9)) this.effects.specks.burst('embers', 1, px, height, py, turn, 0.8);
      }
    }
  }

  /** Surface and reflected light of actual molten rock; never a warning decal. */
  private moltenGround(state: WorldState, v: View, dt: number, sparks: Spark[]): void {
    const pools = state.hazards.filter((h) => (h.kind === 'cinders' || h.kind === 'fissure') && h.warn <= 0 &&
      Math.max(h.x, h.toX) + h.r >= v.x0 && Math.min(h.x, h.toX) - h.r <= v.x1 &&
      Math.max(h.y, h.toY) + h.r >= v.y0 && Math.min(h.y, h.toY) - h.r <= v.y1);
    this.lava.update(pools, this.seconds);
    for (const { x, y, toX, toY, r, id, kind, left, total } of pools) {
      const heat = Math.min(1, left / total + 0.15) * Math.min(1, left / 0.5);
      if (kind === 'fissure') {
        const n = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / 3));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          sparks.push(spark(x + (toX - x) * t, 0.28, y + (toY - y) * t, [1, 0.27, 0.045], 13 * heat, 2.5));
        }
        continue;
      }
      sparks.push(spark(x, 0.45, y, [1, 0.3, 0.05], 11 * heat * (0.9 + 0.1 * Math.sin(this.seconds * 13 + id)), 2.4));
      if (dt > 0 && Math.random() < dt * 2.5 * heat) this.effects.specks.burst('embers', 1, x, 0.1, y, undefined, r * 2.2);
    }
  }

  /** A green bar over a companion, so they can be told from the rest. */
  private ally(p: PlayerState, x: number, y: number, figure: ActorFigure | null): void {
    this.over.shining(false).health(x, (figure?.tall ?? 1.9) + 0.2, y, 0.66, Math.max(0, p.hp / p.maxHp), [0.3, 0.27, 0.22], false, true);
  }

  private health(e: EnemyState, x: number, y: number, figure: ActorFigure | null): void {
    const { over } = this;
    const wide = (e.radius > 0.38 ? 0.86 : 0.62) + (e.elite ? 0.28 : 0);
    const h = (figure?.tall ?? 1.9) + (figure?.lift ?? 0) + 0.2;
    over.shining(false).health(x, h, y, wide, Math.max(0, e.hp / e.maxHp), e.elite ? tone(ELITE_COLORS[e.elite]) : [0.3, 0.27, 0.22], Boolean(e.warded), e.owner !== undefined);
    for (let i = 0; i < Math.min(5, e.bleed); i++) over.drop(x - wide / 2 + 0.06 + i * 0.12, h - 0.13, y, 0.04, [0.82, 0.22, 0.16], 1);
  }

  /** What the rules say has happened, for the eye. */
  react(ev: SimEvent, state: WorldState, me: PlayerState): void {
    const { effects, stage, fixtures } = this;
    effects.handle(ev, state);
    switch (ev.type) {
      case 'barrierOpened':
        fixtures.open(ev.id);
        this.unveil(state);
        // A gate grinds down for a while
        if (ev.kind === 'gate') for (let t = 0; t < 1.7; t += 0.12) effects.after(t, () => stage.jolt(0.34));
        else stage.jolt(0.62);
        return;
      case 'locked':
        effects.after(0.22, () => {
          for (const b of this.dungeon!.barriers) {
            if (b.kind !== 'bars' || b.roomId !== ev.roomId || (ev.barrierIds && !ev.barrierIds.includes(b.id))) continue;
            for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) effects.thud(x + 0.5, y + 0.5, 6);
          }
          stage.jolt(0.55);
        });
        return;
      case 'rise': {
        const who = state.enemies.find((e) => e.id === ev.actorId);
        if (who && dropsIn(who, fixtures.inWater(ev))) effects.after(RISE_TIME * 0.98, () => effects.thud(ev.x, ev.y));
        return;
      }
      case 'mimic':
        return stage.jolt(0.3);
      case 'broadside':
        return stage.jolt(0.5);
      case 'hit': {
        const target = this.figures.get(ev.targetId);
        const heavy = me.heavy && !CLASSES[me.classId].attack.ranged;
        if (target && ev.element !== 'fire' && ev.element !== 'blood') target.hit(ev.dir, ev.sourceId === me.id && heavy ? 1.5 : 1);
        if (ev.targetId === me.id) stage.jolt(Math.min(0.8, 0.42 + ev.damage * 0.008));
        else if (ev.sourceId === me.id) stage.jolt(heavy ? 0.52 : 0.22);
        return;
      }
      case 'block':
        this.figures.get(ev.targetId)?.hit(this.wayBetween(ev.sourceId, ev.targetId, state), ev.broken ? 0.9 : 0.5);
        if (ev.targetId === me.id) stage.jolt(ev.broken ? 0.7 : 0.32);
        return;
      case 'parry':
        this.figures.get(ev.sourceId)?.hit(this.wayBetween(ev.targetId, ev.sourceId, state), 1.3);
        if (ev.targetId === me.id) stage.jolt(0.48);
        return;
      case 'slam':
      case 'crash':
        return stage.jolt(0.75);
      case 'enraged':
        for (let t = 0; t < 0.6; t += 0.12) effects.after(t, () => stage.jolt(0.45));
        return;
      case 'rung':
      case 'shoved':
      case 'turned':
        this.pieces.jolt(ev.thing);
        return;
      case 'misstep':
        this.pieces.misstep(ev.x, ev.y);
        return;
      case 'solved':
      case 'undone':
        return stage.jolt(0.4);
      case 'cursed':
        if (ev.actorId === me.id) stage.jolt(0.45);
        return;
      case 'blast':
        return stage.jolt(0.6);
      case 'ward':
        if (ev.actorId === me.id) stage.jolt(0.34);
        return;
      default:
    }
  }
  private wayBetween(from: number, to: number, state: WorldState): number {
    const all = [...state.players, ...state.enemies, ...state.servants];
    const [a, b] = [all.find((e) => e.id === from), all.find((e) => e.id === to)];
    return a && b ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
  }

  /** The part of the ground that is on the screen. */
  get ground(): View {
    return this.stage.view();
  }
}
void spark;