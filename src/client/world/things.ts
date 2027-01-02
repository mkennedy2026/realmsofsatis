/** What is used, bought, struck or stood on: relics, wares, the altar and the spring, the parts of the puzzles, the trades of the camp, and ground that burns, freezes or heals. */
import * as THREE from 'three';
import { trace } from '../../sim/beam';
import type { CollisionMap } from '../../sim/collision';
import { type BoonId, GIFT_IDS } from '../../sim/data/boons';
import { type Dungeon, type PuzzleSpot, inSecret } from '../../sim/dungeon/types';
import { spikeUp } from '../../sim/puzzles/floors';
import { GATHER_TIME } from '../../sim/gather';
import { begun } from '../../sim/things';
import type { Thing, Ware, WorldState } from '../../sim/types';
import { FAMILY_COLORS, familiesOf } from '../config';
import type { View } from './crowd';
import { spark } from './effects';
import { piece, shipSpikeIron } from './fixtures';
import type { Flame } from './flames';
import { type Dyed, type Kit, type Sheet, tineIron, upright } from './level';
import { type Marks, type Tone, tone } from './marks';
import type { Specks } from './specks';
import type { Spark } from './stage';

const GOLD: Tone = tone(0xe8c27a);
const CHALK: Tone = tone(0xd9d0bc);
const LIT: Tone = tone(0xffdf9c);
const INK: Tone = tone(0x191511);
const PALE: Tone = tone(0xcfe6ff);
/** How fast a pushed block slides, in metres a second. */
const SLIDE = 4.6;
/** Seconds the spikes stay up after they have bitten. */
const BITTEN = 0.6;
/** How far down the spikes wait under their plate. */
const SUNK = 0.6;
/** The weapon rack, the lectern and the counter of the camp; the first of the four is the armour stand. */
const STATIONS: [Sheet, string][] = [['relics', 'station0'], ['hall', 'weaponrack0'], ['relics', 'station2'], ['relics', 'station3']];

const near = (v: View, x: number, y: number, room = 2): boolean => x > v.x0 - room && x < v.x1 + room && y > v.y0 - room && y < v.y1 + room;
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

interface Shown {
  group: THREE.Group;
  /** The part of it that moves. */
  part: THREE.Object3D | null;
  dyes: Dyed[];
  /** What lies on a merchant's box, and which ware that is. */
  goods: THREE.Object3D | null;
  selling: Ware | null;
  stand?: THREE.Mesh;
  /** Seconds it goes on shaking. */
  shake: number;
  /** Where it has got to, from 0 to 1, or an angle. */
  eased: number;
}

interface Floor {
  spot: PuzzleSpot;
  tiles: { x: number; y: number; holds: boolean; up: number }[];
  spikes: THREE.InstancedMesh;
}

export class Pieces {
  readonly group = new THREE.Group();
  /** Lights and fires for this frame. */
  lights: Spark[] = [];
  flames: Flame[] = [];
  private readonly views = new Map<number, Shown>();
  private readonly floors: Floor[] = [];
  private readonly bitten = new Map<string, number>();
  private worksIron?: THREE.MeshStandardMaterial;
  private tineIron?: THREE.MeshStandardMaterial;
  private shipTines?: THREE.MeshStandardMaterial;
  private standGeometry?: THREE.CylinderGeometry;
  private standStone?: THREE.MeshStandardMaterial;
  private readonly gem = new THREE.OctahedronGeometry(0.13, 0);
  private readonly gems = new Map<number, THREE.MeshStandardMaterial>();
  private readonly secret: boolean[] = [];

  constructor(
    private readonly d: Dungeon,
    private readonly kit: Kit,
    private readonly specks: Specks,
  ) {
    for (const spot of d.puzzles) {
      if (!spot.grid) continue;
      const { x0, y0, x1, y1, path } = spot.grid;
      const tiles: Floor['tiles'] = [];
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) tiles.push({ x: tx + 0.5, y: ty + 0.5, holds: path.some((p) => p.x === tx && p.y === ty), up: 0 });
      const works = d.realm === 'depths' ? kit.machines?.spikeworks : undefined;
      if (works) this.worksIron ??= works.make();
      if (works) this.tineIron ??= tineIron(works.make);
      const pits = new THREE.InstancedMesh(works ? upright(works.model, 'plate') : upright(kit.sheets.relics, 'pit'), works ? this.worksIron! : kit.stuff.relics, tiles.length);
      if (!works && d.realm !== 'depths') this.shipTines ??= shipSpikeIron(kit);
      const spikes = new THREE.InstancedMesh(works ? upright(works.model, 'spikes') : upright(kit.sheets.ship, 'spikes'), this.tineIron ?? this.shipTines ?? kit.stuff.ship, tiles.length);
      pits.name = works ? 'plate' : 'pit';
      spikes.name = 'spikes';
      const m = new THREE.Matrix4();
      tiles.forEach((t, i) => {
        pits.setMatrixAt(i, m.makeTranslation(t.x, works ? 0 : 0.012, t.y));
        spikes.setMatrixAt(i, m.makeTranslation(t.x, -SUNK, t.y));
      });
      pits.receiveShadow = spikes.receiveShadow = spikes.castShadow = true;
      pits.computeBoundingSphere();
      spikes.computeBoundingSphere();
      spikes.boundingSphere!.radius += SUNK;
      this.group.add(pits, spikes);
      this.floors.push({ spot, tiles, spikes });
    }
  }

  private add(v: Shown, sheet: Sheet, part: string, material?: THREE.Material): THREE.Mesh {
    const mesh = piece(this.kit, sheet, part, material);
    v.group.add(mesh);
    return mesh;
  }

  private stand(v: Shown, name: string): THREE.Mesh {
    this.standGeometry ??= new THREE.CylinderGeometry(0.23, 0.16, 0.7, 8);
    this.standStone ??= new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.89 });
    const stand = new THREE.Mesh(this.standGeometry, this.standStone);
    stand.name = name;
    stand.position.y = 0.35;
    stand.castShadow = stand.receiveShadow = true;
    stand.visible = false;
    v.group.add(stand);
    return stand;
  }

  private make(t: Thing): Shown {
    const group = new THREE.Group();
    group.position.set(t.x, 0, t.y);
    const v: Shown = { group, part: null, dyes: [], goods: null, selling: null, shake: 0, eased: 0 };
    const dyed = (sheet: Sheet): Dyed => {
      const m = this.kit.dyed(sheet);
      v.dyes.push(m);
      return m;
    };
    switch (t.kind) {
      case 'relic':
        v.part = this.add(v, 'relics', 'relic', dyed('relics'));
        v.part.scale.setScalar(1.3);
        break;
      case 'gatherstone':
        v.stand = this.stand(v, 'gathering stone pedestal');
        v.stand.visible = true;
        v.part = this.add(v, 'relics', 'relic');
        v.part.name = 'gathering stone';
        v.part.scale.setScalar(1.25);
        break;
      case 'revival':
        v.part = this.add(v, 'relics', 'relic', dyed('relics'));
        v.part.scale.setScalar(0.9);
        break;
      case 'ware':
      case 'altar':
      case 'fountain':
      case 'tablet':
      case 'ossuary':
      case 'lens':
      case 'eye':
        v.part = this.add(v, 'relics', t.kind);
        // The lens looks the way its mark says: east, south, west or north.
        if (t.kind === 'lens') v.part.rotation.y = -t.mark * (Math.PI / 2);
        break;
      case 'lamp':
        this.add(v, 'relics', 'lampstand');
        break;
      case 'hearth':
        this.add(v, 'hall', 'brazier0');
        break;
      case 'plate':
        this.add(v, 'relics', 'plate_frame');
        v.part = this.add(v, 'relics', 'plate_slab');
        break;
      case 'block':
        v.part = this.add(v, 'relics', 'block');
        break;
      case 'bell':
        this.add(v, 'relics', 'bell_frame');
        v.part = this.add(v, 'relics', 'bell_body');
        v.part.position.y = 1.42;
        break;
      case 'candle':
        v.part = this.add(v, 'relics', 'candles');
        v.part.scale.setScalar(1.35);
        if (this.d.realm !== 'depths') v.stand = this.stand(v, 'counting candle stand');
        break;
      case 'mirror':
        this.add(v, 'relics', 'mirror_foot');
        v.part = this.add(v, 'relics', 'mirror');
        v.eased = v.part.rotation.y = t.on ? -Math.PI / 4 : Math.PI / 4;
        break;
      case 'lever':
        this.add(v, 'relics', 'lever_foot');
        v.part = this.add(v, 'relics', 'lever_arm');
        v.part.position.y = 0.28;
        v.part.rotation.z = 0.6;
        break;
      case 'statue':
        v.part = this.add(v, 'relics', 'station0', dyed('relics'));
        break;
      case 'slab':
      case 'flag':
        v.part = this.add(v, 'relics', 'slab', dyed('relics'));
        v.part.position.y = t.kind === 'slab' ? 0.05 : 0.02;
        break;
      case 'skull':
        v.part = this.add(v, 'relics', 'skull');
        v.part.position.y = 0.1;
        v.part.rotation.y = (t.id * 2.4) % 6.28;
        break;
      case 'scrap':
        v.part = this.add(v, 'hall', 'note');
        if (this.d.realm !== 'depths') v.stand = this.stand(v, 'puzzle hint lectern');
        break;
      case 'station':
        this.add(v, ...STATIONS[t.mark]);
        break;
      case 'wisp':
        break;
    }
    this.group.add(group);
    this.views.set(t.id, v);
    return v;
  }

  private drop(id: number): void {
    const v = this.views.get(id);
    if (!v) return;
    v.group.removeFromParent();
    for (const d of v.dyes) d.dispose();
    this.views.delete(id);
  }

  /** What is on a merchant's box, laid out afresh whenever it changes. */
  private setOut(v: Shown, t: Thing): void {
    v.goods?.removeFromParent();
    v.goods = null;
    v.selling = t.ware;
    const { ware } = t;
    if (!ware) return;
    if (ware.kind === 'flask') {
      v.goods = piece(this.kit, 'relics', 'flask');
      v.goods.scale.setScalar(1.25);
    } else v.goods = new THREE.Mesh(this.gem, this.gemOf(ware.id));
    v.goods.position.y = ware.kind === 'boon' ? 0.76 : 0.55;
    v.group.add(v.goods);
  }

  private gemColor(id: BoonId): number {
    return (GIFT_IDS as readonly BoonId[]).includes(id) ? 0xe8c27a : FAMILY_COLORS[familiesOf(id)[0] ?? 'own'];
  }
  private gemOf(id: BoonId): THREE.MeshStandardMaterial {
    const color = this.gemColor(id);
    let m = this.gems.get(color);
    if (!m) this.gems.set(color, (m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.3, flatShading: true })));
    return m;
  }

  /** Something has struck this, or stepped on it. */
  jolt(id: number): void {
    const v = this.views.get(id);
    if (v) v.shake = 0.7;
  }

  misstep(x: number, y: number): void {
    this.bitten.set(`${Math.floor(x)},${Math.floor(y)}`, BITTEN);
  }

  reset(): void {
    for (const id of [...this.views.keys()]) this.drop(id);
    this.bitten.clear();
    for (const f of this.floors) for (const t of f.tiles) t.up = 0;
    this.lights = [];
    this.flames = [];
  }

  dispose(): void {
    this.reset();
    for (const f of this.floors) f.spikes.dispose();
    this.group.removeFromParent();
    this.gem.dispose();
    for (const m of this.gems.values()) m.dispose();
    this.worksIron?.dispose();
    this.tineIron?.dispose();
    this.shipTines?.dispose();
    this.standGeometry?.dispose();
    this.standStone?.dispose();
  }

  update(state: WorldState, seconds: number, dt: number, view: View, viewerId: number, marks: Marks, over: Marks, shoulder?: CollisionMap): void {
    this.lights = [];
    this.flames = [];
    const there = new Set(state.things.map((t) => t.id));
    for (const id of [...this.views.keys()]) if (!there.has(id)) this.drop(id);
    const open = this.d.barriers.some((b) => b.kind === 'cracked' && state.opened.includes(b.id));
    for (const t of state.things) {
      const v = this.views.get(t.id) ?? this.make(t);
      v.shake = Math.max(0, v.shake - dt);
      v.group.visible = (open || !(this.secret[t.id] ??= inSecret(this.d, t.x, t.y))) && near(view, t.x, t.y, 4);
      if (!v.group.visible) continue;
      const before = this.lights.length;
      this.show(v, t, state, seconds, dt, viewerId, marks, over, !!shoulder);
      // Stationary cues keep their depth-tested flames, meshes and signs. Only the
      // overhead view can safely show the unshadowed dynamic lights around them.
      if (shoulder) this.lights.length = before;
    }
    // The overhead pass deliberately ignores geometry; the shoulder view must not.
    this.beams(state, seconds, view, shoulder ? marks : over, shoulder);
    this.chalk(state, view, marks, shoulder);
    this.showFloors(state, seconds, dt, view, marks, !!shoulder);
    this.patches(state, seconds, dt, view, marks);
  }

  private glow(x: number, h: number, y: number, hue: [number, number, number], wide: number, strength: number): void {
    this.flames.push({ x, y: h, z: y, size: 0, seed: (x * 0.37 + y * 0.61) % 1, hue, glow: wide });
    if (strength > 0) this.lights.push(spark(x, h, y, hue, strength, 1.5 + wide * 1.8));
  }
  private fire(x: number, h: number, y: number, size: number, watts: number): void {
    this.flames.push({ x, y: h, z: y, size, seed: (x * 0.618 + y * 0.37) % 1 });
    if (watts > 0) this.lights.push(spark(x, h + 0.25, y, [1, 0.5, 0.18], watts, 5));
  }

  private show(v: Shown, t: Thing, state: WorldState, seconds: number, dt: number, viewerId: number, marks: Marks, over: Marks, shoulder: boolean): void {
    const { x, y } = t;
    const had = t.used.includes(viewerId);
    const breath = 0.5 + 0.5 * Math.sin(seconds * 2.2 + t.id);
    const puzzle = t.of >= 0 ? this.d.puzzles[t.of] : null;
    const now = puzzle ? state.puzzles[puzzle.id] : null;
    const shadow = (w: number, d = w) => marks.shining(false).gleam(x, 0.008, y + 0.04, w, d, [0, 0, 0], 0.55, false);
    switch (t.kind) {
      case 'relic': {
        const up = 0.42 + Math.sin(seconds * 1.9 + t.id) * 0.07;
        v.part!.position.y = up;
        v.part!.rotation.y = seconds * 0.7;
        v.dyes[0].thin.value = had ? 0.6 : 0;
        shadow(0.4);
        marks.shining(true).ring(x, y, 0.5, 0.035, GOLD, had ? 0.12 : 0.35 + 0.3 * breath);
        marks.ring(x, y, 0.66, 0.018, GOLD, had ? 0.08 : 0.25 + 0.2 * breath);
        if (!had) this.glow(x, up + 0.3, y, [1, 0.8, 0.45], 1.5, 14 + 6 * breath);
        break;
      }
      case 'gatherstone': {
        const progress = Math.min(1, (state.rooms[t.roomId].gather ?? 0) / GATHER_TIME);
        v.part!.position.y = 0.88 + 0.05 * breath + 0.16 * progress;
        v.part!.rotation.y = 0.5 * seconds;
        shadow(0.45);
        this.glow(x, v.part!.position.y + 0.18, y, [0.48, 0.92, 0.68], 0.85 + 0.6 * progress, 5 + 7 * progress);
        break;
      }
      case 'revival': {
        // Cold and pale, so it is not taken for a power.
        v.part!.position.y = 0.34 + Math.sin(seconds * 1.6 + t.id) * 0.05;
        v.part!.rotation.y = -seconds * 0.9;
        shadow(0.34);
        marks.shining(true).ring(x, y, 0.44, 0.04, [0.4, 0.75, 0.95], 0.4 + 0.3 * breath);
        this.glow(x, 0.7, y, [0.45, 0.75, 1], 1.4, 12 + 6 * breath);
        break;
      }
      case 'ware':
        if (v.selling !== t.ware || (!v.goods && t.ware)) this.setOut(v, t);
        shadow(0.6, 0.45);
        if (!t.ware || !v.goods) break;
        if (t.ware.kind === 'boon') {
          v.goods.rotation.y = seconds * 1.3 + t.id;
          v.goods.position.y = 0.78 + Math.sin(seconds * 2 + t.id) * 0.035;
          this.glow(x, 0.78, y, [...tone(this.gemColor(t.ware.id))], 0.8, 4);
        }
        break;
      case 'altar':
        shadow(1.1, 0.8);
        marks.shining(true).gleam(x, 0.02, y, 1.5, 1.2, [0.75, 0.13, 0.08], had ? 0.04 : 0.16 + 0.1 * breath, false);
        if (!had) this.glow(x, 1.2, y, [0.9, 0.18, 0.1], 1.2, 10 + 5 * breath);
        break;
      case 'fountain':
        shadow(1.2, 1.1);
        if (had) break;
        marks.shining(true).disc(x, y, 0.62, [0.35, 0.72, 0.76], 0.22 + 0.08 * breath, 0, 0.1, 0.5);
        this.glow(x, 0.75, y, [0.45, 0.85, 0.9], 1.6, 9);
        if (dt > 0 && Math.random() < dt * 4) this.specks.burst('motes', 1, x, 0.6, y);
        break;
      case 'lamp': {
        shadow(0.36);
        // It burns down as you watch, so that you can see how long you have.
        const ember = puzzle?.kind === 'ember';
        const left = !t.on ? 0 : !puzzle || now!.solved || !ember && puzzle.kind !== 'lamps' ? 1 : Math.max(0, Math.min(1, ember ? 1 : t.left / puzzle.seconds));
        const gutter = left > 0 && left < 0.25 ? 0.75 + 0.25 * Math.sin(seconds * 34) : 1;
        if (t.on) this.fire(x, 1.08, y, (0.16 + 0.32 * left) * gutter, (8 + 34 * left) * gutter);
        break;
      }
      case 'hearth':
        shadow(0.6);
        this.fire(x, 0.72, y, 0.62, 55);
        // The flame that is to be carried burns down with the time it has.
        if (now && !now.solved && now.left > 0) marks.shining(true).ring(x, y, 0.45 + 0.5 * clamp01(now.left / puzzle!.seconds), 0.04, [1, 0.55, 0.2], 0.55);
        break;
      case 'plate': {
        v.eased += ((t.on ? 1 : 0) - v.eased) * Math.min(1, dt * 14);
        v.part!.position.y = -0.045 * v.eased;
        if (puzzle?.kind === 'signs') {
          marks.shining(t.on).sign(t.mark, x, y, 0.27, t.on ? LIT : CHALK, t.on ? 0.95 : 0.75, !t.on, 0.04);
          if (shoulder && this.d.realm !== 'depths' && !t.on) marks.signUp(t.mark, x, 0.42, y, 0.19, CHALK, 0.9);
        }
        if (t.on) marks.shining(true).gleam(x, 0.03, y, 0.8, 0.8, GOLD, 0.22, false);
        break;
      }
      case 'block': {
        const at = v.group.position;
        const far = Math.hypot(at.x - x, at.z - y) > 1.5;
        const go = SLIDE * dt;
        const to = (from: number, end: number) => (far || Math.abs(end - from) <= go ? end : from + Math.sign(end - from) * go);
        const nx = to(at.x, x);
        const nz = to(at.z, y);
        if (dt > 0 && !far && (nx !== at.x || nz !== at.z) && Math.random() < dt * 14) this.specks.burst('dust', 1, nx, 0.1, nz);
        at.set(nx, 0, nz);
        v.part!.position.x = t.push > 0 ? Math.sin(seconds * 70) * 0.012 : 0;
        marks.shining(false).gleam(nx, 0.008, nz + 0.05, 0.85, 0.85, [0, 0, 0], 0.55, false);
        if (puzzle?.kind === 'signs') {
          if (shoulder && this.d.realm !== 'depths') marks.shining(true).signUp(t.mark, nx, 1.10, nz, 0.20, CHALK, 0.9);
          else marks.sign(t.mark, nx, nz, 0.27, INK, 0.9, false, 0.87);
        }
        break;
      }
      case 'bell': {
        shadow(0.75, 0.45);
        v.part!.rotation.z = Math.sin(v.shake * 26) * 0.5 * v.shake;
        const cz = y + 0.95;
        const lit = t.on;
        marks.shining(lit).ring(x, cz, 0.42, 0.03, lit ? GOLD : CHALK, lit ? 0.9 : 0.35);
        if (shoulder && this.d.realm !== 'depths') marks.signUp(t.mark, x, 1.92, y, 0.24, lit ? LIT : CHALK, lit ? 1 : 0.83);
        else marks.sign(t.mark, x, cz, 0.28, lit ? LIT : CHALK, lit ? 1 : 0.72, !lit);
        if (lit) marks.gleam(x, 0.016, cz, 0.6, 0.6, GOLD, 0.3, false);
        break;
      }
      case 'tablet':
        shadow(0.6, 0.4);
        if (now?.known) puzzle!.order.forEach((mark, i) => {
          const high = shoulder && this.d.realm !== 'depths';
          (shoulder ? marks : over).shining(true).signUp(mark, x - 0.16 + (i % 2) * 0.32,
            (high ? 1.63 : 0.92) - Math.floor(i / 2) * 0.27, high ? y : y + 0.2, high ? 0.14 : 0.11, GOLD, 0.95);
        });
        break;
      case 'candle': {
        shadow(0.3);
        const lift = shoulder && v.stand ? 0.7 : 0;
        if (v.stand) v.stand.visible = lift > 0;
        v.part!.position.y = lift;
        if (t.on) {
          if (puzzle?.kind === 'count' && !now?.solved) {
            if (lift) marks.shining(true).gleam(x, lift + 0.25, y, 0.27, 0.24, LIT, 0.65);
            else marks.shining(true).ring(x, y, 0.36, 0.046, GOLD, 0.95);
          }
          this.fire(x - 0.065, lift + 0.3, y - 0.02, 0.1, 5);
          this.fire(x + 0.065, lift + 0.22, y - 0.065, 0.075, 0);
          this.fire(x + 0.04, lift + 0.17, y + 0.08, 0.06, 0);
        }
        break;
      }
      case 'mirror': {
        shadow(0.45);
        // '\' when it is on, '/' when it is not
        const want = t.on ? -Math.PI / 4 : Math.PI / 4;
        v.eased += (want - v.eased) * Math.min(1, dt * 11);
        v.part!.rotation.y = v.eased;
        break;
      }
      case 'lens':
        // Keep the depth-tested sprite at the lens, not an unshadowed point light through rock.
        shadow(0.45);
        this.glow(x, 1.05, y, [1, 0.93, 0.7], 0.7, shoulder ? 0 : 8);
        break;
      case 'eye':
        shadow(0.45);
        if (now?.solved) this.glow(x, 1.05, y, [1, 0.85, 0.5], 1.6, shoulder ? 0 : 30);
        break;
      case 'lever': {
        shadow(0.5, 0.35);
        const want = now && now.left > 0 && !now.solved ? -0.6 : 0.6;
        v.eased += (want - v.eased) * Math.min(1, dt * 9);
        v.part!.rotation.z = now?.solved ? -0.6 : v.eased;
        break;
      }
      case 'statue': {
        const fallen = t.on;
        v.eased += ((fallen ? 1 : 0) - v.eased) * Math.min(1, dt * 5);
        v.part!.rotation.x = -1.35 * v.eased;
        v.part!.rotation.z = Math.sin(v.shake * 40) * 0.05 * v.shake;
        // The one that is not what it seems draws breath: less of it, the harder the game.
        const breathes = !fallen && puzzle && t.mark === puzzle.order[0];
        const deep = (state.difficulty === 'page' || state.difficulty === 'squire') ? 0.022 : state.difficulty === 'knight' ? 0.013 : 0.008;
        const air = breathes ? Math.sin(seconds * 2.6) : 0;
        v.part!.scale.y = 1 + deep * air;
        if (shoulder && this.d.realm !== 'depths') v.part!.rotation.x += 2.7 * deep * air;
        shadow(0.6, 0.5);
        break;
      }
      case 'slab': {
        v.eased += ((t.on ? 1 : 0) - v.eased) * Math.min(1, dt * 10);
        v.part!.rotation.x = v.eased * Math.PI;
        v.part!.position.y = 0.05 + Math.sin(v.eased * Math.PI) * 0.42;
        // An edge of light, or they would be lost among the flagstones
        if (!now?.solved && v.eased < 0.5) marks.shining(true).tile(x, y, 0.45, GOLD, 0.05, 0.3 + 0.1 * breath, 0.025, 0.12);
        if (v.eased > 0.5) {
          if (shoulder && this.d.realm !== 'depths') marks.shining(true).signUp(t.mark, x, 0.63, y, 0.25, now?.solved ? LIT : CHALK, 0.95);
          else marks.shining(false).sign(t.mark, x, y, 0.3, now?.solved ? LIT : CHALK, 0.95, false, 0.12 + Math.sin(v.eased * Math.PI) * 0.42);
        }
        break;
      }
      case 'flag':
        if (shoulder && this.d.realm !== 'depths') marks.shining(true).tile(x, y, 0.42, t.on ? GOLD : PALE, t.on ? 0.35 : 0.08, t.on ? 0.75 : 0.55, 0.025, 0.08);
        marks.shining(t.on).sign(t.mark, x, y, 0.3, t.on ? LIT : CHALK, t.on ? 0.95 : 0.6, !t.on, 0.09);
        if (t.on) marks.gleam(x, 0.085, y, 0.6, 0.6, GOLD, 0.35, false);
        break;
      case 'skull':
        shadow(0.24);
        if (shoulder && this.d.realm !== 'depths') marks.shining(true).gleam(x, 0.31, y, 0.22, 0.3, PALE, 0.35 + 0.23 * breath);
        else marks.shining(true).gleam(x, 0.015, y, 0.4, 0.4, PALE, 0.2 + 0.14 * breath, false);
        break;
      case 'ossuary':
        shadow(1.3, 0.6);
        // A light for each that has been laid to rest
        for (let i = 0; i < (puzzle?.order[0] ?? 0); i++) {
          const at = x - 0.4 * ((puzzle!.order[0] - 1) / 2) + i * 0.4;
          if (i < (now?.step ?? 0)) this.fire(at, 0.82, y + 0.22, 0.11, 6);
        }
        break;
      case 'scrap': {
        const raised = shoulder && !!v.stand;
        if (v.stand) v.stand.visible = raised;
        v.part!.position.y = raised ? 0.71 : 0.01;
        v.part!.rotation.x = raised ? -0.35 : 0;
        marks.shining(true).gleam(x, raised ? 0.82 : 0.03, y, raised ? 0.35 : 0.55, raised ? 0.24 : 0.5, LIT, 0.3 + 0.18 * breath, raised);
        break;
      }
      case 'station': {
        shadow(0.9, 0.55);
        if (begun(state)) break;
        marks.shining(true).gleam(x, 0.02, y, 1.1, 0.8, [1, 0.85, 0.6], 0.14 + 0.1 * breath, false);
        this.glow(x, 1.3, y, [1, 0.85, 0.6], 0.9, 6);
        break;
      }
      case 'wisp': {
        if (now?.solved) break;
        const h = 0.95 + Math.sin(seconds * 3.1) * 0.12;
        this.glow(x, h, y, [0.6, 0.85, 1], 1.7, 24);
        this.flames.push({ x, y: h - 0.1, z: y, size: 0.34, seed: 0.3, hue: [0.6, 0.85, 1] });
        // How near you must stay, and how long you have kept it company
        if (puzzle) {
          marks.shining(true).ring(x, y, puzzle.reach, 0.025, PALE, 0.22);
          const kept = clamp01((now?.left ?? 0) / puzzle.seconds);
          if (kept > 0) marks.ring(x, y, puzzle.reach * kept, 0.05, PALE, 0.55, 0.05);
        }
        if (dt > 0 && Math.random() < dt * 9) this.specks.burst('motes', 1, x, h - 0.3, y);
        break;
      }
    }
  }

  /** The light from each lens, off one mirror and another. */
  private beams(state: WorldState, seconds: number, view: View, pass: Marks, map?: CollisionMap): void {
    for (const spot of this.d.puzzles) {
      if (spot.kind !== 'beam' || !near(view, spot.x, spot.y, 16)) continue;
      const beam = trace(state.things.filter((t) => t.of === spot.id));
      if (!beam.points.length) continue;
      const points = [...beam.points];
      const last = points[points.length - 1];
      if (!beam.hit) points.push({ x: last.x + beam.dir.x * 2.5, y: last.y + beam.dir.y * 2.5 });
      const shimmer = 0.62 + 0.1 * Math.sin(seconds * 13);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const clipped = map && !map.lineOfSight(a.x, a.y, b.x, b.y);
        let fraction = 1;
        if (clipped) {
          // A stray ray can extend more than a tile. Stop it at the first wall
          // so it can't emerge on the other side, even with depth testing on.
          let lo = 0, hi = 1;
          for (let cut = 0; cut < 8; cut++) {
            const mid = (lo + hi) / 2;
            if (map.lineOfSight(a.x, a.y, a.x + dx * mid, a.y + dy * mid)) lo = mid;
            else hi = mid;
          }
          fraction = lo;
        }
        const long = fraction * Math.hypot(dx, dy);
        if (long < 0.01) break;
        const facing = Math.atan2(dy, dx);
        pass.shining(true).streak(a.x, a.y, facing, long, 0.075, [1, 0.88, 0.55], shimmer * 0.55, 1.05);
        pass.streak(a.x, a.y, facing, long, 0.026, [1, 0.98, 0.9], shimmer, 1.05);
        if (map) {
          // Cross the normal ribbon with an upright one. Either plane can go edge-on; not both.
          pass.streak(a.x, a.y, facing, long, 0.075, [1, 0.88, 0.55], shimmer * 0.55, 1.05, true);
          pass.streak(a.x, a.y, facing, long, 0.026, [1, 0.98, 0.9], shimmer, 1.05, true);
        }
        if (clipped) break;
        pass.gleam(b.x, 1.05, b.y, 0.22, 0.22, [1, 0.9, 0.6], 0.6);
      }
    }
  }

  /** Lines of chalk between the lamps that turn together. */
  private chalk(state: WorldState, view: View, marks: Marks, map?: CollisionMap): void {
    for (const spot of this.d.puzzles) {
      if (spot.kind !== 'crossed' || !near(view, spot.x, spot.y, 14)) continue;
      const lamps = new Map(state.things.filter((t) => t.of === spot.id && t.kind === 'lamp').map((t) => [t.mark, t]));
      let sigil = 0;
      spot.links.forEach((others, i) => {
        for (const j of others) {
          const a = lamps.get(i);
          const b = lamps.get(j);
          if (j <= i || !a || !b) continue;
          const long = Math.hypot(b.x - a.x, b.y - a.y);
          const facing = Math.atan2(b.y - a.y, b.x - a.x);
          if (map && this.d.realm !== 'depths') {
            // Give each link the same sigil at both ends: readable even if props
            // stand between lamps or the on-foot view foreshortens the chalk.
            const mark = sigil++;
            for (const [from, to] of [[a, b], [b, a]]) {
              marks.shining(true).signUp(mark, from.x + (to.x - from.x) * 0.27 / long, 0.83, from.y + (to.y - from.y) * 0.27 / long, 0.105, CHALK, 0.8);
            }
          }
          marks.shining(false).streak(a.x, a.y, facing, long, map ? 0.08 : 0.035, CHALK, map ? 0.76 : 0.5, 0.016);
        }
      });
    }
  }

  private showFloors(state: WorldState, seconds: number, dt: number, view: View, marks: Marks, shoulder: boolean): void {
    for (const [key, left] of this.bitten) {
      if (left <= dt) this.bitten.delete(key);
      else this.bitten.set(key, left - dt);
    }
    const m = new THREE.Matrix4();
    for (const f of this.floors) {
      const { spot, tiles, spikes } = f;
      if (!near(view, spot.x, spot.y, 14)) continue;
      const now = state.puzzles[spot.id];
      const waves = spot.kind === 'waves';
      const showing = !waves && !now.solved && now.left > 0;
      // The spikes come up, are held, and go down: what stays flat is the way.
      const strength = showing ? clamp01(Math.min(now.left / 0.35, (spot.seconds - now.left) / 0.15)) : 0;
      tiles.forEach((t, i) => {
        const up = this.bitten.has(`${Math.floor(t.x)},${Math.floor(t.y)}`) || (showing && !t.holds) || (waves && !now.solved && spikeUp(spot, now.left, Math.floor(t.y)));
        t.up = clamp01(t.up + (up ? dt * 9 : -dt * 4));
        spikes.setMatrixAt(i, m.makeTranslation(t.x, (t.up - 1) * SUNK, t.y));
        if (showing && t.holds) {
          marks.shining(true).tile(t.x, t.y, 0.45, GOLD, (0.3 + 0.08 * Math.sin(seconds * 9)) * strength, 0.75 * strength, 0.03, 0.04);
          if (shoulder && this.d.realm !== 'depths') marks.gleam(t.x, 0.72, t.y, 0.23, 0.39, LIT, 0.8 * strength);
        }
      });
      spikes.instanceMatrix.needsUpdate = true;
      if (!showing && !now.solved && !waves && spot.grid) {
        // A worn line at the southern edge says where to stand to be shown.
        const { x0, x1, y1 } = spot.grid;
        marks.shining(true).tile((x0 + x1 + 1) / 2, y1 + 1.16, (x1 - x0 + 1) / 2 - 0.2, GOLD, 0.12 + 0.07 * Math.sin(seconds * 2.4), 0, 0.01, 0.02, 0.08);
      }
    }
  }

  /** Ground that burns, freezes or heals. */
  private patches(state: WorldState, seconds: number, dt: number, view: View, marks: Marks): void {
    for (const p of state.patches) {
      if (!near(view, p.x, p.y, p.r + 1)) continue;
      const strength = clamp01(Math.min(p.left / 0.6, (p.total - p.left) / 0.2 + 0.2));
      if (p.kind === 'fire') {
        marks.shining(false).burning(p.x, p.y, p.r, p.id, strength);
        const n = Math.max(3, Math.min(8, Math.round(p.r * 5)));
        for (let i = 0; i < n; i++) {
          const a = i * 2.4 + p.id;
          const far = Math.sqrt((i + 0.4) / n) * p.r * 0.86;
          this.flames.push({ x: p.x + Math.cos(a) * far, y: 0.02, z: p.y + Math.sin(a) * far, size: (0.36 + 0.14 * Math.sin(seconds * 7 + i * 1.3)) * strength, seed: (i * 0.29 + p.id * 0.13) % 1 });
        }
        this.lights.push(spark(p.x, 0.7, p.y, [1, 0.45, 0.12], (20 + p.r * 14) * strength, 3 + p.r * 2));
        if (dt > 0 && Math.random() < dt * 3) this.specks.burst('embers', 1, p.x, 0.3, p.y, undefined, p.r * 3);
      } else if (p.kind === 'ice') marks.shining(false).ice(p.x, p.y, p.r, p.id, strength);
      else if (p.kind === 'holy') {
        marks.shining(true).holy(p.x, p.y, p.r, p.id, strength);
        this.lights.push(spark(p.x, 0.9, p.y, [1, 0.85, 0.5], 14 * strength, 2 + p.r * 2));
      }
    }
  }
}
