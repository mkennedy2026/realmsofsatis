/** What is seen for a moment when something happens: blood, sparks, dust, rings on the floor, lightning, and flashes of light. */
import * as THREE from 'three';
import { attackOf, hidden } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { BOLT_HIGH, SHOWN } from '../../sim/data/silhouettes';
import type { Element, EnemyState, EnemyTypeId, Entity, SimEvent, WorldState } from '../../sim/types';
import { PARTICLES, settings } from '../settings';
import { SIP } from '../audio/sound';
import { dropsIn } from './figure';
import { type Marks, type Tone, tone } from './marks';
import { Ribbons } from './ribbons';
import { PER_WATT } from './shade';
import { type Speck, Specks } from './specks';
import type { Spark } from './stage';
import { Stains } from './stains';

/** What a blade or an arrow knocks off each of them. */
const MADE: Record<EnemyTypeId, 'bone' | 'blood' | 'sparks' | 'stones' | 'shards' | 'splinters'> = {
  skeleton: 'bone', bonecaller: 'bone',
  bandit: 'blood', thief: 'blood', crossbow: 'blood', sailor: 'blood', dutchman: 'blood', deepminer: 'blood', minerboss: 'blood', magmahound: 'blood',
  armored: 'sparks', twin: 'sparks', warlord: 'sparks', furnaceguard: 'sparks', kingdong: 'sparks',
  sentinelstone: 'stones', crystalcrawler: 'shards', mimic: 'splinters',
};
/** The colours of a staff's blow: by what it is made of, or by whose it is. */
const hues = (...hex: number[]): Tone[] => hex.map(tone);
const MAGIC: Record<Element | 'warlock', Tone[]> = {
  warlock: hues(0x9650e6, 0xc496ff, 0x5a28aa),
  fire: hues(0xff8c32, 0xffc878, 0xe6501e),
  cold: hues(0x96dcff, 0xe6f8ff, 0x64aadc),
  blood: hues(0xd22828, 0xff7864, 0x8c0a14),
  storm: hues(0xbebeff, 0xf5f5ff, 0x7878f0),
  holy: hues(0xffd264, 0xfff0b4, 0xe6aa3c),
  shadow: hues(0x8a4fd0, 0xb48af0, 0x54308a),
};
/** How high the middle of a body is. */
const CHEST = 1.05;

const FIRE: Tone = [1, 0.52, 0.2];
const COLD: Tone = [0.72, 0.86, 0.95];
const GOLD: Tone = [0.95, 0.78, 0.46];
const BOW_GLINT = hues(0xfff5d7, 0xffe8af);
const STONE: Tone = [0.72, 0.65, 0.54];

/** A light in the world: its colour, how many watts of it, and how far it carries. */
export const spark = (x: number, h: number, y: number, c: Tone, watts: number, reach: number): Spark => ({ x, y, h, reach, colour: [c[0] * watts * PER_WATT, c[1] * watts * PER_WATT, c[2] * watts * PER_WATT] });

interface Flash {
  x: number;
  h: number;
  y: number;
  tone: Tone;
  watts: number;
  reach: number;
  left: number;
  total: number;
}
/** A ring that grows: along the floor to show how far something reached, or in the air where two blades met. */
interface Wave {
  x: number;
  h: number;
  y: number;
  r: number;
  wide: number;
  tone: Tone;
  alpha: number;
  age: number;
  long: number;
  floor: boolean;
  occluded?: boolean;
}
interface Bolt {
  points: THREE.Vector3[];
  left: number;
}

const SHADOW: [number, number, number] = [0.55, 0.2, 0.9];

export class Effects {
  readonly specks: Specks;
  readonly ribbons: Ribbons;
  readonly stains: Stains;
  private readonly flashes: Flash[] = [];
  private readonly waves: Wave[] = [];
  private readonly bolts: Bolt[] = [];
  /** Things put off for a moment. */
  private later: { left: number; run: () => void }[] = [];
  /** Players whose hammer-blow has landed and not yet been taken back. */
  private readonly smitten = new Set<number>();
  /** Short particle cooldowns driven by visible enemies' authoritative status timers. */
  private readonly smoulder = new Map<number, number>();
  private readonly frost = new Map<number, number>();

  constructor(
    scene: THREE.Scene,
    stains: THREE.Texture,
    private readonly wet: (p: { x: number; y: number }) => boolean,
  ) {
    this.specks = new Specks(scene);
    this.ribbons = new Ribbons(scene);
    this.stains = new Stains(scene, stains);
  }

  /** Does something after so many seconds, unless the game is left before then. */
  after(seconds: number, run: () => void): void {
    this.later.push({ left: seconds, run });
  }
  flash(x: number, h: number, y: number, t: Tone, watts: number, reach: number, long: number): void {
    this.flashes.push({ x, h, y, tone: t, watts, reach, left: long, total: long });
  }
  /** A ring along the floor that shows how far something reached. */
  wave(x: number, y: number, r: number, t: Tone, alpha: number, long = 0.38, wide = 0.1): void {
    this.waves.push({ x, h: 0.03, y, r, wide, tone: t, alpha, age: 0, long, floor: true });
  }
  /** A ring in the air that snaps outward: the look of a parry. */
  halo(x: number, h: number, y: number, r: number, t: Tone = [1, 0.94, 0.8], long = 0.24, wide = 0.055, occluded = false): void {
    this.waves.push({ x, h, y, r, wide, tone: t, alpha: 0.9, age: 0, long, floor: false, occluded });
  }
  /** Someone or something heavy coming down. */
  thud(x: number, y: number, dust = 12): void {
    this.specks.burst('dust', dust, x, 0.1, y, undefined, 2.4);
  }
  private scorch(x: number, y: number, r: number): void {
    this.stains.add('scorch', x, y, Math.random() * 6.28, r * 2, 0.9);
  }
  private bleed(x: number, y: number, dir: number, size: number, alpha: number): void {
    if (!this.wet({ x, y })) this.stains.add('blood', x, y, dir + (Math.random() - 0.5) * 0.5, size, alpha);
  }

  /** Physical cues driven by the actor rather than a one-shot event. */
  watch(e: Entity): void {
    if (e.kind === 'enemy') return this.watchElements(e);
    // A paladin's heavy blow shakes the floor whether or not anyone is under it.
    const def = attackOf(e);
    if (e.action !== 'attack' || def.shape !== 'slam' || e.actionTime < def.windup) return void this.smitten.delete(e.id);
    if (this.smitten.has(e.id)) return;
    this.smitten.add(e.id);
    const [x, y] = [e.x + Math.cos(e.facing) * def.ahead!, e.y + Math.sin(e.facing) * def.ahead!];
    this.specks.burst('dust', 14, x, 0.1, y, undefined, 3);
    this.specks.burst('stones', 10, x, 0.1, y);
    this.wave(x, y, def.reach, [0.86, 0.76, 0.56], 0.5);
    if (!this.wet({ x, y })) this.stains.add('cracks', x, y, Math.random() * 6, 1.5, 0.7);
  }

  handle(ev: SimEvent, state: WorldState): void {
    const { specks } = this;
    const find = (id: number): Entity | undefined => state.players.find((p) => p.id === id) ?? state.enemies.find((e) => e.id === id) ?? state.servants.find((e) => e.id === id);
    switch (ev.type) {
      case 'hit': {
        const target = find(ev.targetId);
        const source = state.players.find((p) => p.id === ev.sourceId);
        const weaponHit = ev.how === 'strike' || ev.how === 'heavy';
        if (target?.kind === 'enemy') {
          // Ember projectiles and their blasts report the Mage's weapon hit, not an element tag.
          const element = ev.element ?? (source?.classId === 'mage' && weaponHit ? 'fire' : undefined);
          if (element === 'cold' || (element === 'fire' && ev.how !== 'power')) return this.elementImpact(ev, target, element);
        }
        if (source?.classId === 'warlock' && target?.kind === 'enemy' && weaponHit) {
          const colours = MAGIC[ev.element ?? 'warlock'];
          this.spray('nova', 1, ev.x, CHEST, ev.y, undefined, colours);
          return this.spray('arcane', 20, ev.x, CHEST, ev.y, undefined, colours);
        }
        if (ev.element) return this.touch(ev.element, ev.x, ev.y);
        const made = target?.kind === 'enemy' ? MADE[target.type] : null;
        // Where steel meets steel: on the near side of whoever is struck
        const [nx, ny] = [ev.x - Math.cos(ev.dir) * 0.25, ev.y - Math.sin(ev.dir) * 0.25];
        if (made === 'sparks' || (ev.armored && made)) {
          this.spray('flash', 1, nx, CHEST + 0.1, ny);
          this.spray('steel', 15, nx, CHEST + 0.1, ny, ev.dir + Math.PI);
          this.spray('steel', 7, nx, CHEST + 0.1, ny, ev.dir);
          if (made === 'sparks') return;
        }
        if (made === 'bone') {
          this.spray('bone', 11, ev.x, CHEST, ev.y, ev.dir);
          this.spray('bigbone', 1, ev.x, CHEST, ev.y, ev.dir);
          return this.spray('puff', 5, ev.x, CHEST, ev.y, ev.dir);
        }
        if (made === 'stones' || made === 'shards' || made === 'splinters') {
          const h = made === 'splinters' ? 0.5 : CHEST;
          specks.burst(made, 11, ev.x, h, ev.y, ev.dir);
          return void specks.burst('dust', 3, ev.x, h, ev.y);
        }
        if (made === 'blood') {
          this.spray('gore', ev.armored ? 30 : 70, ev.x, CHEST, ev.y, ev.dir);
          this.spray('mist', 10, ev.x, CHEST, ev.y, ev.dir);
          this.spray('splats', 9, ev.x, CHEST, ev.y, ev.dir);
        } else {
          // One of the party
          if (ev.armored) specks.burst('sparks', 12, nx, CHEST + 0.15, ny);
          specks.burst('blood', ev.armored ? 7 : 20, ev.x, CHEST, ev.y, ev.dir);
        }
        return this.bleed(ev.x + Math.cos(ev.dir) * 0.6, ev.y + Math.sin(ev.dir) * 0.6, ev.dir, 0.9 + Math.random() * 0.5, ev.armored ? 0.6 : 0.95);
      }
      case 'block': {
        const target = find(ev.targetId);
        const source = find(ev.sourceId);
        if (!target || !source) return;
        const a = Math.atan2(source.y - target.y, source.x - target.x);
        const [x, y] = [target.x + Math.cos(a) * 0.45, target.y + Math.sin(a) * 0.45];
        specks.burst('sparks', ev.broken ? 30 : 16, x, CHEST + 0.1, y);
        return this.flash(x, 1.1, y, FIRE, ev.broken ? 90 : 45, 4, 0.12);
      }
      case 'parry': {
        const target = find(ev.targetId);
        const source = find(ev.sourceId);
        if (!target || !source) return;
        const a = Math.atan2(source.y - target.y, source.x - target.x);
        const [x, y] = [target.x + Math.cos(a) * 0.5, target.y + Math.sin(a) * 0.5];
        specks.burst('sparks', 40, x, 1.2, y);
        this.halo(x, 1.2, y, ev.heavy ? 1.15 : 0.85);
        return this.flash(x, 1.2, y, [1, 0.86, 0.6], 150, 6, 0.2);
      }
      case 'roll': {
        const who = find(ev.actorId);
        if (who?.kind === 'player' && CLASSES[who.classId].roll.step) return void specks.burst('fog', 12, ev.x, 0.8, ev.y);
        return void specks.burst(this.wet(ev) ? 'water' : 'dust', 8, ev.x, 0.08, ev.y);
      }
      case 'blast':
        specks.burst('blaze', 46, ev.x, 0.5, ev.y, undefined, 2);
        specks.burst('sparks', 26, ev.x, 0.5, ev.y);
        specks.burst('soot', 12, ev.x, 0.5, ev.y, undefined, 3);
        specks.burst('embers', 18, ev.x, 0.4, ev.y, undefined, 3);
        this.wave(ev.x, ev.y, ev.r, FIRE, 0.75);
        this.scorch(ev.x, ev.y, ev.r);
        return this.flash(ev.x, 0.9, ev.y, FIRE, 420, 9, 0.5);
      case 'ward':
        specks.burst('frost', 60, ev.x, 0.6, ev.y);
        specks.burst('fog', 12, ev.x, 0.4, ev.y, undefined, 2.5);
        this.wave(ev.x, ev.y, ev.r, COLD, 0.75);
        return this.flash(ev.x, 1, ev.y, COLD, 180, 7, 0.35);
      case 'prayer':
        specks.burst('motes', 50, ev.x, 0.5, ev.y, undefined, 3.4);
        this.wave(ev.x, ev.y, ev.r, GOLD, 0.5, 0.95);
        return this.flash(ev.x, 1.4, ev.y, GOLD, 220, 8, 1.1);
      case 'raised':
        specks.burst('motes', 40, ev.x, 0.7, ev.y, undefined, 1.6);
        return this.halo(ev.x, 0.8, ev.y, 1.2, GOLD);
      case 'shot': {
        if (ev.kind === 'hex') return this.flash(ev.x, 1.2, ev.y, SHADOW, ev.heavy ? 130 : 55, 5, 0.2);
        if (ev.kind === 'ember') {
          const [x, y] = [ev.x + Math.cos(ev.dir) * 0.75, ev.y + Math.sin(ev.dir) * 0.75];
          specks.burst('blaze', ev.heavy ? 14 : 5, x, 1.15, y);
          this.flash(x, 1.2, y, FIRE, ev.heavy ? 160 : 70, 5, 0.18);
        }
        if (ev.kind === 'arrow' && ev.heavy) {
          const x = ev.x + Math.cos(ev.dir) * 0.55;
          const y = ev.y + Math.sin(ev.dir) * 0.55;
          this.spray('steel', 14, x, BOLT_HIGH, y, ev.dir + Math.PI, BOW_GLINT);
          this.spray('puff', 5, x, BOLT_HIGH, y, ev.dir + Math.PI);
        }
        return;
      }
      case 'swing': {
        const who = ev.weapon === 'kick' && find(ev.actorId);
        if (who) specks.burst('dust', 5, who.x, 0.08, who.y);
        return;
      }
      case 'kingSpecial':
        if (ev.kind === 'drop' && ev.phase === 'active') {
          specks.burst('dust', 28, ev.x, 0.08, ev.y, undefined, 3.8);
          specks.burst('stones', 13, ev.x, 0.11, ev.y);
        } else if (ev.kind === 'lava' && ev.phase === 'active') {
          specks.burst('blaze', 16, ev.x, 2.4, ev.y);
          this.flash(ev.x, 2.4, ev.y, FIRE, 125, 5, 0.22);
        }
        return;
      case 'erupted':
        if (ev.kind === 'tremor') {
          specks.burst('dust', 28, ev.x, 0.16, ev.y, undefined, ev.r * 2);
          specks.burst('stones', 25, ev.x, 0.16, ev.y, undefined, ev.r * 1.8);
        }
        return;
      case 'slam':
        specks.burst('dust', 30, ev.x, 0.1, ev.y, undefined, 5);
        specks.burst('stones', 24, ev.x, 0.1, ev.y, undefined, 2);
        this.wave(ev.x, ev.y, 1.9, STONE, 0.7, 0.4, 0.14);
        if (!this.wet(ev)) this.stains.add('cracks', ev.x, ev.y, Math.random() * 6, 2.6, 0.95);
        return;
      case 'crash':
        specks.burst('dust', 24, ev.x, 0.7, ev.y, undefined, 3);
        specks.burst('sparks', 26, ev.x, 1, ev.y);
        return void specks.burst('stones', 20, ev.x, 0.9, ev.y);
      case 'enraged':
        specks.burst('dust', 20, ev.x, 0.1, ev.y, undefined, 4);
        return this.halo(ev.x, 1.2, ev.y, 3.4, [1, 0.6, 0.45], 0.4, 0.09);
      case 'rise': {
        const who = find(ev.actorId);
        if (this.wet(ev)) return void specks.burst('water', 40, ev.x, 0.12, ev.y, undefined, 1.6);
        if (who?.kind !== 'enemy' || dropsIn(who, false)) return;
        // Up through the flagstones.
        specks.burst('dust', 20, ev.x, 0.1, ev.y, undefined, 2.6);
        specks.burst('stones', 18, ev.x, 0.05, ev.y);
        return this.stains.add('cracks', ev.x, ev.y, Math.random() * 6, 1.4, 0.9);
      }
      case 'vanished':
      case 'appear': {
        const coming = ev.type === 'appear';
        specks.burst('fog', coming ? 18 : 28, ev.x, 1, ev.y, undefined, 1.4);
        const crew = find(ev.actorId);
        if (crew?.kind === 'enemy' && crew.type === 'dutchman') {
          specks.burst('fog', coming ? 8 : 13, ev.x, 1.62, ev.y, undefined, 1.1);
          this.halo(ev.x, 1.23, ev.y, coming ? 0.92 : 1.27, COLD, coming ? 0.32 : 0.44, 0.06, true);
        }
        return;
      }
      case 'broadside': {
        const captain = find(ev.actorId);
        if (captain?.kind !== 'enemy' || captain.type !== 'dutchman') return;
        specks.burst('fog', 12, captain.x, 1.83, captain.y, undefined, 2);
        this.halo(captain.x, 1.70, captain.y, 1.65, COLD, 0.42, 0.08, true);
        return;
      }
      case 'chestOpened':
        specks.burst('dust', 8, ev.x, 0.5, ev.y);
        specks.burst('motes', 22, ev.x, 0.6, ev.y, undefined, 1.4);
        return this.flash(ev.x, 0.9, ev.y, GOLD, 90, 4.5, 0.7);
      case 'flask':
        return void specks.burst('motes', 8, ev.x, 0.15, ev.y);
      case 'mimic':
        specks.burst('dust', 18, ev.x, 0.2, ev.y, undefined, 2.6);
        return void specks.burst('splinters', 16, ev.x, 0.6, ev.y);
      case 'boon': {
        const who = find(ev.actorId);
        if (!who) return;
        specks.burst('motes', 34, who.x, 0.9, who.y, undefined, 1.4);
        this.halo(who.x, 1, who.y, 1.1, GOLD);
        return this.flash(who.x, 1.3, who.y, GOLD, 120, 5, 0.6);
      }
      case 'wallHit':
        specks.burst('dust', 8, ev.x, 0.9, ev.y, undefined, 1.5);
        specks.burst('stones', 8, ev.x, 0.9, ev.y);
        return void specks.burst('sparks', 8, ev.x, 1, ev.y);
      case 'smashed':
        specks.burst('splinters', 16, ev.x, 0.5, ev.y, undefined, 1.6);
        return void specks.burst('dust', 8, ev.x, 0.4, ev.y, undefined, 1.4);
      case 'barrierOpened': {
        const half = ev.kind === 'gate' ? 1.8 : 0.9;
        for (let dx = -half; dx <= half; dx += 0.45) {
          specks.burst('dust', ev.kind === 'gate' ? 4 : 12, ev.x + dx, ev.kind === 'gate' ? 0.1 : 0.8, ev.y, undefined, 2);
          if (ev.kind === 'cracked') specks.burst('stones', 9, ev.x + dx, 1, ev.y, Math.PI / 2);
        }
        return;
      }
      case 'readied': {
        const who = find(ev.actorId);
        if (who && (ev.kind === 'step' || ev.kind === 'spring' || ev.kind === 'rush')) specks.burst(ev.kind === 'step' ? 'fog' : 'dust', 12, who.x, ev.kind === 'step' ? 0.8 : 0.08, who.y);
        return;
      }
      case 'ability':
        return this.ability(ev, find(ev.actorId));
      case 'snapped':
        specks.burst('sparks', 16, ev.x, 0.2, ev.y);
        specks.burst('blood', 12, ev.x, 0.3, ev.y);
        return void specks.burst('dust', 8, ev.x, 0.1, ev.y);
      case 'spark':
        return this.lightning(ev.x, ev.y, ev.toX, ev.toY);
      case 'burst':
        return this.burst(ev);
      case 'patch':
        return void specks.burst(ev.kind === 'fire' ? 'blaze' : ev.kind === 'ice' ? 'frost' : ev.kind === 'holy' ? 'motes' : 'dust', ev.kind === 'snare' ? 4 : 14, ev.x, 0.2, ev.y, undefined, ev.r * 2);
      case 'relic':
      case 'solved':
        specks.burst('motes', ev.type === 'solved' ? 50 : 28, ev.x, 0.6, ev.y, undefined, 1.8);
        this.halo(ev.x, 0.7, ev.y, ev.type === 'solved' ? 2.3 : 1.25, GOLD, 0.4);
        return this.flash(ev.x, 1, ev.y, GOLD, 200, 7, 0.9);
      case 'undone':
        specks.burst('fog', 14, ev.x, 0.6, ev.y);
        return void specks.burst('dust', 14, ev.x, 0.1, ev.y, undefined, 2);
      case 'lit':
        specks.burst('blaze', 8, ev.x, 1.25, ev.y);
        return void specks.burst('embers', 12, ev.x, 1.25, ev.y);
      case 'rung':
        return this.halo(ev.x, 1.1, ev.y, 1.7, GOLD, 0.62, 0.045);
      case 'pressed':
      case 'released':
      case 'shoved':
        return void specks.burst('dust', ev.type === 'shoved' ? 8 : 5, ev.x, 0.06, ev.y, undefined, 3);
      case 'cursed': {
        const who = find(ev.actorId);
        if (!who) return;
        specks.burst('fog', 18, who.x, 0.8, who.y);
        return this.wave(who.x, who.y, 1.6, [0.62, 0.12, 0.2], 0.75, 0.7);
      }
      case 'lifted': {
        const who = find(ev.actorId);
        if (who) specks.burst('motes', 24, who.x, 0.9, who.y);
        return;
      }
      case 'heal': {
        const who = find(ev.actorId);
        if (who) specks.burst('motes', ev.amount >= SIP ? 18 : 3, who.x, 0.9, who.y);
        return;
      }
      case 'bled': {
        const who = find(ev.actorId);
        if (!who) return;
        specks.burst('blood', 18, who.x, 1, who.y);
        return this.stains.add('pool', who.x, who.y, 0, 1, 0.9);
      }
      case 'drank':
        return void specks.burst('water', 22, ev.x, 0.8, ev.y);
      case 'bought': {
        const t = state.things.find((o) => o.id === ev.thing);
        if (t) specks.burst('motes', 14, t.x, 0.7, t.y);
        return;
      }
      case 'escaped':
        specks.burst('fog', 14, ev.x, 0.8, ev.y);
        return void specks.burst('dust', 14, ev.x, 0.1, ev.y, undefined, 2);
      case 'exitOpened':
        specks.burst('fog', 26, ev.x, 0.5, ev.y, undefined, 2.5);
        return this.wave(ev.x, ev.y, 2.2, [0.5, 0.75, 0.76], 0.7, 0.7);
      case 'headshot':
        return this.spray('steel', 7, ev.x, ev.h, ev.y, undefined, BOW_GLINT);
      case 'boltStopped':
        if (ev.kind === 'hex') return this.flash(ev.x, 1, ev.y, SHADOW, 70, 4, 0.22);
        if (ev.kind === 'ember') {
          specks.burst('blaze', 9, ev.x, 1.05, ev.y);
          specks.burst('embers', 6, ev.x, 1, ev.y);
          return this.flash(ev.x, 1, ev.y, FIRE, 80, 4, 0.2);
        }
        if (ev.kind === 'bone') return void specks.burst('chips', 7, ev.x, 0.95, ev.y);
        if (ev.kind === 'wave') return void specks.burst('dust', 5, ev.x, 0.3, ev.y);
        specks.burst('splinters', 5, ev.x, ev.h ?? 0.95, ev.y);
        return void specks.burst('sparks', 5, ev.x, ev.h ?? 0.95, ev.y);
      case 'charged': {
        const who = find(ev.actorId);
        if (!who) return;
        if (who.kind === 'player' && who.classId === 'archer') {
          const x = who.x + Math.cos(who.facing) * 0.45;
          const y = who.y + Math.sin(who.facing) * 0.45;
          this.halo(x, 1.45, y, 0.72, GOLD, 0.36, 0.045);
          this.spray('flash', 1, x, 1.45, y, undefined, BOW_GLINT);
          this.spray('steel', 11, x, 1.45, y, who.facing, BOW_GLINT);
        } else this.halo(who.x, 1.55, who.y, 0.4, [1, 0.94, 0.8], 0.24, 0.035);
        return;
      }
      case 'death': {
        const who = find(ev.actorId);
        if (who?.kind === 'enemy' && who.type === 'dutchman') {
          specks.burst('fog', 40, ev.x, 1, ev.y, undefined, 2.4);
          this.halo(ev.x, 1.2, ev.y, 4.2, [0.6, 0.85, 0.85], 0.6, 0.1);
          return this.flash(ev.x, 1.4, ev.y, [0.5, 0.9, 0.88], 300, 9, 1);
        }
        const made = who?.kind === 'enemy' ? MADE[who.type] : 'blood';
        // Those with no blood in them
        if (made !== 'blood' && made !== 'sparks') {
          specks.burst('dust', 12, ev.x, 0.6, ev.y, undefined, 2);
          return void specks.burst(made === 'bone' ? 'chips' : made, 20, ev.x, 0.9, ev.y, ev.dir);
        }
        specks.burst('blood', 16, ev.x, 1, ev.y, ev.dir);
        this.bleed(ev.x + Math.cos(ev.dir) * 0.4, ev.y + Math.sin(ev.dir) * 0.4, ev.dir, 1.7, 0.95);
        if (!this.wet(ev)) this.stains.add('pool', ev.x + Math.cos(ev.dir) * 0.55, ev.y + Math.sin(ev.dir) * 0.55, ev.dir, 1.2, 0.85);
      }
    }
  }

  /** An ability going off. Those that are mostly a movement say enough by themselves. */
  private ability({ kind, x, y, r, dir }: Extract<SimEvent, { type: 'ability' }>, who?: Entity): void {
    const { specks } = this;
    switch (kind) {
      case 'judge':
        specks.burst('motes', 44, x, 0.4, y, undefined, r * 1.5);
        specks.burst('stones', 14, x, 0.1, y);
        specks.burst('dust', 14, x, 0.1, y, undefined, 3);
        this.wave(x, y, r, GOLD, 0.42, 0.45, 0.08);
        if (!this.wet({ x, y })) this.stains.add('cracks', x, y, Math.random() * 6, 1.9, 0.8);
        return this.flash(x, 1.1, y, GOLD, 320, 8, 0.5);
      case 'shout':
        // The breath of it: dust driven off the floor all round him, and after it a warmer light.
        for (let i = 0; i < 20; i++) specks.burst('dust', 2, x + Math.cos(i * 0.314) * 0.7, 0.08, y + Math.sin(i * 0.314) * 0.7, i * 0.314, 3.2);
        this.flash(x, 1.7, y, [1, 0.78, 0.5], 150, 7, 0.6);
        return this.wave(x, y, r * 0.6, [0.8, 0.68, 0.48], 0.4, 0.6, 0.07);
      case 'shelter':
        specks.burst('motes', 30, x, 0.6, y, undefined, r * 1.2);
        this.wave(x, y, r, GOLD, 0.35, 0.6, 0.08);
        return this.flash(x, 1.4, y, GOLD, 180, 8, 0.7);
      case 'hands':
        specks.burst('motes', 34, x, 0.8, y, undefined, 1.3);
        this.halo(x, 1, y, 0.9, GOLD, 0.5);
        return this.flash(x, 1.3, y, GOLD, 160, 5, 0.8);
      case 'flame':
        // Over the whole of the arc, thickest close to the hands.
        for (let i = 0; i < 11; i++) {
          const a = dir + ((i % 5) / 4 - 0.5) * 1.75;
          const far = 0.8 + (r - 0.9) * (i / 10);
          specks.burst('blaze', 7, x + Math.cos(a) * far, 0.8, y + Math.sin(a) * far, a, 1.4);
          if (i % 3 === 0) specks.burst('embers', 5, x + Math.cos(a) * far, 0.6, y + Math.sin(a) * far, undefined, 2);
        }
        this.scorch(x + Math.cos(dir) * r * 0.6, y + Math.sin(dir) * r * 0.6, 1.1);
        return this.flash(x + Math.cos(dir) * 1.5, 1, y + Math.sin(dir) * 1.5, FIRE, 380, 8, 0.4);
      case 'freeze':
        specks.burst('frost', 80, x, 0.5, y, undefined, 1.4);
        specks.burst('fog', 18, x, 0.3, y, undefined, 3);
        this.wave(x, y, r, COLD, 0.45, 0.5, 0.1);
        return this.flash(x, 1, y, COLD, 260, 8, 0.5);
      case 'frenzy':
        specks.burst('gloom', 30, x, 0.8, y);
        return this.flash(x, 1.2, y, SHADOW, 160, 6, 0.4);
      case 'harvest':
        // Drawn in, not thrown out: it starts at the rim.
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          const far = r * (0.55 + 0.45 * Math.random());
          specks.burst('gloom', 3, x + Math.cos(a) * far, 0.7, y + Math.sin(a) * far, a + Math.PI, 0.6);
        }
        this.wave(x, y, r, SHADOW, 0.35, 0.45, 0.08);
        return this.flash(x, 1, y, SHADOW, 240, 7, 0.5);
      case 'dread':
        specks.burst('soot', 16, x, 0.8, y, undefined, 3);
        specks.burst('gloom', 40, x, 0.8, y, undefined, 2.4);
        this.wave(x, y, r, SHADOW, 0.4, 0.6, 0.1);
        return this.flash(x, 1.4, y, SHADOW, 260, 8, 0.6);
      case 'rush':
      case 'thrust':
        return void specks.burst('dust', 8, x, 0.08, y, who ? dir + Math.PI : undefined, 1.4);
      default:
    }
  }

  private burst(ev: Extract<SimEvent, { type: 'burst' }>): void {
    const { specks } = this;
    const { x, y, r } = ev;
    if (ev.kind === 'steam') {
      specks.burst('fog', 24, x, 0.5, y, undefined, r * 1.6);
      this.wave(x, y, r, [0.85, 0.89, 0.89], 0.45);
    } else if (ev.kind === 'fire') {
      specks.burst('blaze', 32, x, 0.5, y, undefined, 2);
      specks.burst('sparks', 12, x, 0.5, y);
      specks.burst('soot', 7, x, 0.4, y, undefined, 2);
      this.wave(x, y, r, FIRE, 0.7);
      this.scorch(x, y, r);
      this.flash(x, 0.9, y, FIRE, 300, 7, 0.4);
    } else if (ev.kind === 'ice') {
      specks.burst('frost', 40, x, 0.4, y);
      this.wave(x, y, r, COLD, 0.65);
    } else if (ev.kind === 'holy') {
      specks.burst('motes', 34, x, 0.5, y, undefined, r * 1.4);
      this.wave(x, y, r, GOLD, 0.55);
      this.flash(x, 1, y, GOLD, 170, 6, 0.6);
    } else {
      specks.burst('chips', 30, x, 0.4, y);
      specks.burst('dust', 18, x, 0.2, y, undefined, 3);
      this.wave(x, y, r, STONE, 0.6);
    }
  }

  /** What a blow throws: `count` of them at High, more or fewer as asked. */
  private spray(kind: Speck, count: number, x: number, h: number, y: number, way?: number, colours?: Tone[]): void {
    const { scale } = PARTICLES[settings.particles];
    if (scale) this.specks.burst(kind, count === 1 ? 1 : Math.round(count * scale), x, h, y, way, 1, colours);
  }

  /** Heat rises as sparks and sooty flame; cold breaks into hard slivers and falls off the body. */
  private elementImpact(ev: Extract<SimEvent, { type: 'hit' }>, e: EnemyState, element: 'fire' | 'cold'): void {
    const [half, high] = SHOWN[e.type];
    const x = ev.x - Math.cos(ev.dir) * half * 0.8;
    const y = ev.y - Math.sin(ev.dir) * half * 0.8;
    const h = Math.min(BOLT_HIGH, high * 0.67);
    if (element === 'fire') {
      const heavy = ev.how === 'heavy';
      this.spray('flare', heavy ? 22 : 14, x, h, y);
      this.spray('embers', heavy ? 20 : 13, x, h, y);
      this.spray('soot', heavy ? 6 : 4, x, h, y);
      this.flash(x, h, y, FIRE, heavy ? 82 : 40, 3.3, 0.18);
    } else {
      this.spray('icechips', 12, x, h, y);
      this.spray('frost', 11, x, h, y);
      this.spray('rime', 6, x, h - 0.18, y);
      // Don't duplicate this impact with the persistent status cue on the next rendered frame.
      this.frost.set(e.id, 0.32);
    }
  }

  /** Ward, Wildfire and status boons can apply without a typed hit. Read the actual enemy state. */
  private watchElements(e: EnemyState): void {
    if (e.action === 'dead' || hidden(e) || settings.particles === 'off') return;
    const heat = e.burn > 0 && !this.smoulder.has(e.id);
    const cold = e.chill > 0 && !this.frost.has(e.id);
    if (!heat && !cold) return;
    const [half, high] = SHOWN[e.type];
    if (heat) {
      this.smoulder.set(e.id, 0.34);
      this.spray('blaze', 4, e.x, high * 0.66, e.y);
      this.spray('embers', 5, e.x, high * 0.79, e.y);
    }
    if (cold) {
      this.frost.set(e.id, 0.32);
      // Give the cold mist room to spill past both shoulders, clear of the model's depth.
      const dx = Math.sin(e.facing) * half * 0.85;
      const dy = Math.cos(e.facing) * half * 0.85;
      this.spray('rime', 2, e.x + dx, high * 0.48, e.y - dy);
      this.spray('rime', 2, e.x - dx, high * 0.48, e.y + dy);
      this.spray('icechips', 6, e.x, high * 0.68, e.y);
    }
  }

  /** What a power leaves on whoever it touches: a few marks of its own kind, and no more, because it may touch them often. */
  private touch(element: Element, x: number, y: number): void {
    const kind = ({ fire: 'blaze', cold: 'frost', blood: 'blood', storm: 'sparks', holy: 'motes', shadow: 'gloom' } as const)[element];
    this.specks.burst(kind, element === 'fire' ? 3 : 7, x, CHEST, y);
  }

  /** A jagged line that is there and gone, with a fork or two. */
  private lightning(x0: number, y0: number, x1: number, y1: number): void {
    const far = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(4, Math.round(far / 0.38));
    const [nx, ny] = [-(y1 - y0) / (far || 1), (x1 - x0) / (far || 1)];
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const k = i / n;
      const end = i === 0 || i === n;
      const off = end ? 0 : (Math.random() - 0.5) * 0.46;
      return new THREE.Vector3(x0 + (x1 - x0) * k + nx * off, 1.1 + (end ? 0 : (Math.random() - 0.5) * 0.5), y0 + (y1 - y0) * k + ny * off);
    });
    this.bolts.push({ points, left: 0.21 });
    for (let i = 1; i < n; i += 3) this.bolts.push({ points: [points[i], points[i].clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, -Math.random() * 0.5, (Math.random() - 0.5) * 0.9))], left: 0.15 });
    this.specks.burst('sparks', 9, x1, 1.05, y1);
    this.flash(x1, 1.2, y1, [0.86, 0.86, 1], 200, 7, 0.2);
  }

  /** Lights of the moment, brightest first. Called once a frame, with everything that has to be drawn afresh. */
  update(dt: number, marks: Marks, over: Marks, eye: THREE.Vector3): Spark[] {
    for (const cooldowns of [this.smoulder, this.frost]) for (const [id, left] of cooldowns) {
      if (left <= dt) cooldowns.delete(id);
      else cooldowns.set(id, left - dt);
    }
    for (const l of this.later) l.left -= dt;
    const due = this.later.filter((l) => l.left <= 0);
    this.later = this.later.filter((l) => l.left > 0);
    for (const l of due) l.run();

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      if (w.age >= w.long) {
        this.waves.splice(i, 1);
        continue;
      }
      const t = w.age / w.long;
      const grown = 1 - (1 - Math.min(1, t * (w.floor ? 1.7 : 1.1))) ** 3;
      const fade = w.floor ? Math.min(1, (1 - t) / 0.7) : 1 - t;
      const r = w.r * (0.2 + 0.8 * grown);
      if (w.floor) marks.shining(true).ring(w.x, w.y, r, w.wide, w.tone, w.alpha * fade * 0.8, 0.14, w.h);
      else (w.occluded ? marks : over).shining(true).halo(w.x, w.h, w.y, r, w.wide, w.tone, w.alpha * fade);
    }
    this.specks.update(dt);

    const { ribbons } = this;
    ribbons.begin(eye);
    ribbons.update(dt);
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      if ((b.left -= dt) <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      const k = Math.min(1, b.left / 0.12);
      for (let j = 0; j < b.points.length - 1; j++) {
        ribbons.line(b.points[j], b.points[j + 1], 0.34, 0.34, [0.42, 0.44, 0.8], 0.5 * k, 0.5 * k);
        ribbons.line(b.points[j], b.points[j + 1], 0.07, 0.07, [1, 0.98, 0.88], k, k);
      }
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) if ((this.flashes[i].left -= dt) <= 0) this.flashes.splice(i, 1);
    return this.flashes.map((f) => spark(f.x, f.h, f.y, f.tone, f.watts * Math.sqrt(f.left / f.total), f.reach));
  }

  clear(): void {
    this.stains.clear();
    this.specks.clear();
    this.ribbons.clear();
    this.flashes.length = this.waves.length = this.bolts.length = 0;
    this.later = [];
    this.smitten.clear();
    this.smoulder.clear();
    this.frost.clear();
  }
}
