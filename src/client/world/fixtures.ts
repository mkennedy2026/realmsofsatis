/** The parts of the level that move or change: chests, gates, the hatch, traps, things on the floor, cannonballs and the anchor. */
import * as THREE from 'three';
import { anchorAt, attackOf } from '../../sim/combat';
import { NOTES, type NoteId } from '../../sim/data/notes';
import { type Barrier, type Dungeon, Tile, inSecret } from '../../sim/dungeon/types';
import { KingChains } from './kingChains';
import { barsDown } from '../../sim/loot';
import { bladeAt, machineryOf, spikesAt } from '../../sim/traps';
import type { Chest, Entity, WorldState } from '../../sim/types';
import { type Arms, present } from './cast';
import type { View } from './crowd';
import { DepthsMachines } from './depthsMachines';
import { spark } from './effects';
import type { Figure } from './figure';
import { type Dyed, type Kit, type Sheet, tineIron, upright } from './level';
import type { Marks } from './marks';
import type { Specks } from './specks';
import type { Spark } from './stage';
import { CEILING_LOW } from '../camera/ceiling';

/** The baked blade's pivot and cutting edge, joined to a new high, rigid spindle. */
const BLADE_MOUNT = 2.4;
const BLADE_EDGE = 2.265;
const BLADE_ARM = CEILING_LOW - BLADE_MOUNT + BLADE_EDGE;
/** Seconds the bars take to come down, and to be hauled up; and how far up they go. */
const FALL = 0.24;
const HAUL = 1.3;
const HUNG = 2.5;
/** Seconds for a gate to sink into the floor, for the hatch to swing up, and for the lid of a chest. */
const SINK = 2.1;
const SWING = 1.1;
const LID = 0.5;
/** Seconds before landing at which a cannonball comes into view, and from how high. */
const BALL_SEEN = 0.4;
const BALL_HIGH = 10;
const BROADSIDE_SEEN = 0.57;
const BROADSIDE_HIGH = CEILING_LOW - 0.55;
const COLD = [0.35, 0.72, 0.75] as const;
const PALE = [1, 0.9, 0.68] as const;

const near = (v: View, x: number, y: number, room = 2): boolean => x > v.x0 - room && x < v.x1 + room && y > v.y0 - room && y < v.y1 + room;
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const outBack = (t: number): number => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;

/** Someone who is about, and where they are shown. */
export interface Shown {
  e: Entity;
  x: number;
  y: number;
  figure: { spot(bone: string, x: number, y: number, z: number, out?: THREE.Vector3): THREE.Vector3 } | Figure | null;
}

interface Box {
  group: THREE.Group;
  lid: THREE.Object3D;
  dye: Dyed;
  open: number;
}
interface Bars {
  id: number;
  roomId: number;
  mesh: THREE.InstancedMesh;
  dye: Dyed;
  down: number;
  falling: number;
}
/** A wall that comes down stone by stone. */
interface Crumble {
  id: number;
  mesh: THREE.SkinnedMesh;
  bones: THREE.Bone[];
  stones: { x: number; y: number; z: number; at: THREE.Vector3; v: THREE.Vector3; turn: THREE.Quaternion; axis: THREE.Vector3; spin: number }[];
  /** Seconds since it came down, or -1. */
  since: number;
}
interface Ripple {
  x: number;
  y: number;
  r: number;
  age: number;
  long: number;
}

/** Puts one part of a sheet into the world. */
export function piece(kit: Kit, sheet: Sheet, part: string, material: THREE.Material = kit.stuff[sheet], shadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(upright(kit.sheets[sheet], part), material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** A cool, lightly self-lit edge separates actual steel from the slate sockets. */
export function shipSpikeIron(kit: Kit): THREE.MeshStandardMaterial {
  const iron = kit.stuff.ship.clone();
  iron.color.setScalar(1.45);
  iron.emissive.setRGB(0.055, 0.067, 0.078);
  return iron;
}

export class Fixtures {
  /** Spikes and machinery rattle before they strike. */
  onWarn: (id: number, on: boolean, where: { x: number; y: number }) => void = () => {};
  readonly group = new THREE.Group();
  private readonly chests = new Map<number, Box>();
  private readonly gates = new Map<number, { mesh: THREE.Mesh; since: number }>();
  private readonly bars: Bars[] = [];
  private readonly crumbles: Crumble[] = [];
  private readonly hatch: { frame: THREE.Mesh; lid: THREE.Object3D; open: number } | null = null;
  private readonly notes: { id: NoteId; mesh: THREE.Mesh; x: number; y: number; secret: boolean }[] = [];
  private readonly spikes: { trap: number; mesh: THREE.InstancedMesh }[] = [];
  private readonly blades = new Map<number, THREE.Group>();
  private bladeIron?: THREE.MeshStandardMaterial;
  private bladeSpindle?: THREE.CylinderGeometry;
  private bladeBearing?: THREE.BoxGeometry;
  private shipTines?: THREE.MeshStandardMaterial;
  private readonly machines?: DepthsMachines;
  /** The Depths' own spike iron. */
  private readonly worksIron?: THREE.MeshStandardMaterial;
  private readonly tineIron?: THREE.MeshStandardMaterial;
  private readonly balls: THREE.InstancedMesh;
  private readonly roofRocks: THREE.InstancedMesh;
  private readonly links: THREE.InstancedMesh;
  private readonly kingChains?: KingChains;
  private readonly anchors = new Map<number, THREE.Mesh>();
  private readonly wakes = new Map<number, number>();
  private readonly ripples: Ripple[] = [];
  private kedge: THREE.BufferGeometry | null = null;
  /** Lights for the room, from the last update. */
  lights: Spark[] = [];

  constructor(
    private readonly d: Dungeon,
    private readonly kit: Kit,
    private readonly specks: Specks,
    private readonly forged: () => THREE.MeshStandardMaterial,
  ) {
    const { group } = this;
    const machines = machineryOf(d);
    if (machines.length) this.machines = new DepthsMachines(group, kit, machines);
    for (const b of d.barriers) {
      if (b.kind === 'gate') {
        const mesh = piece(kit, 'ship', 'gate');
        mesh.position.set((b.x0 + b.x1 + 1) / 2, 0, b.y1 + 0.62);
        group.add(mesh);
        this.gates.set(b.id, { mesh, since: -1 });
      } else if (b.kind === 'bars') this.hangBars(b);
      else this.crumbles.push(this.stack(b));
    }
    if (d.exit) {
      const frame = piece(kit, 'ship', 'hatch_frame');
      const lid = piece(kit, 'ship', 'hatch_lid');
      const hinge = new THREE.Group();
      hinge.position.set(d.exit.x, 0.2, d.exit.y - 0.92);
      hinge.add(lid);
      frame.position.set(d.exit.x, 0, d.exit.y);
      group.add(frame, hinge);
      this.hatch = { frame, lid: hinge, open: 0 };
    }
    for (const n of d.notes) {
      const mesh = piece(kit, 'hall', NOTES[n.id].look);
      mesh.position.set(n.x, 0.005, n.y);
      mesh.rotation.y = ((n.x * 37) % 7) * 0.12 - 0.4;
      group.add(mesh);
      this.notes.push({ id: n.id, mesh, x: n.x, y: n.y, secret: inSecret(d, n.x, n.y) });
    }
    const works = d.realm === 'depths' ? kit.machines?.spikeworks : undefined;
    this.worksIron = works?.make();
    this.tineIron = works && tineIron(works.make);
    for (const t of d.traps) {
      if (t.kind === 'blade') {
        const x = (t.x0 + t.x1) / 2;
        const extension = CEILING_LOW - BLADE_MOUNT;
        this.bladeIron ??= new THREE.MeshStandardMaterial({ color: 0x53585a, metalness: 0.68, roughness: 0.62 });
        this.bladeSpindle ??= new THREE.CylinderGeometry(0.055, 0.047, extension + 0.10, 8);
        this.bladeBearing ??= new THREE.BoxGeometry(0.58, 0.92, 0.42);
        const bearing = new THREE.Mesh(this.bladeBearing, this.bladeIron);
        bearing.position.set(x, CEILING_LOW + 0.36, t.y0);
        bearing.castShadow = bearing.receiveShadow = true;
        const pivot = new THREE.Group();
        pivot.name = 'blade pivot';
        pivot.position.set(x, CEILING_LOW, t.y0);
        const rod = new THREE.Mesh(this.bladeSpindle, this.bladeIron);
        rod.castShadow = rod.receiveShadow = true;
        rod.position.y = -extension / 2;
        const mesh = piece(kit, 'ship', 'pendulum');
        mesh.name = 'pendulum blade';
        mesh.position.y = -extension;
        pivot.add(rod, mesh);
        group.add(bearing, pivot);
        this.blades.set(t.id, pivot);
        continue;
      }
      const tiles: [number, number][] = [];
      for (let ty = t.y0; ty <= t.y1; ty++) for (let tx = t.x0; tx <= t.x1; tx++) tiles.push([tx + 0.5, ty + 0.5]);
      const plate = this.tiled('ship', 'spike_plate', tiles);
      const mesh = this.tiled('ship', 'spikes', tiles);
      if (works) {
        for (const [o, part] of [[plate, 'plate'], [mesh, 'spikes']] as const) {
          o.geometry = upright(works.model, part);
          o.material = part === 'spikes' ? this.tineIron! : this.worksIron!;
          o.name = part;
          o.computeBoundingSphere();
        }
      }
      if (!works && d.realm !== 'depths') mesh.material = this.shipTines ??= shipSpikeIron(kit);
      mesh.name = 'spikes';
      mesh.castShadow = true;
      group.add(plate, mesh);
      this.spikes.push({ trap: t.id, mesh });
    }
    const many = (part: string, n: number) => {
      const mesh = new THREE.InstancedMesh(upright(kit.sheets.ship, part), kit.stuff.ship, n);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      group.add(mesh);
      return mesh;
    };
    this.balls = many('ball', 24);
    this.balls.name = 'falling cannonballs';
    this.roofRocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.57), new THREE.MeshStandardMaterial({ color: 0x62534a, roughness: 1, flatShading: true }), 36);
    this.roofRocks.count = 0;
    this.roofRocks.frustumCulled = false;
    this.roofRocks.name = 'falling roof rocks';
    group.add(this.roofRocks);
    this.links = many('link', 320);
    if (d.realm === 'depths') this.kingChains = new KingChains(group);
  }

  /** The same part on each of these tiles. */
  private tiled(sheet: Sheet, part: string, tiles: [number, number][]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(upright(this.kit.sheets[sheet], part), this.kit.stuff[sheet], tiles.length);
    const m = new THREE.Matrix4();
    // Quarter turns, so that no two neighbours look quite the same
    tiles.forEach(([x, y], i) => mesh.setMatrixAt(i, m.makeRotationY(((x * 7 + y * 13) % 4 | 0) * (Math.PI / 2)).setPosition(x, 0, y)));
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  }

  private hangBars(b: Barrier): void {
    const across = b.x1 > b.x0;
    const tiles: [number, number][] = [];
    for (let ty = b.y0; ty <= b.y1; ty++) for (let tx = b.x0; tx <= b.x1; tx++) tiles.push([tx + 0.5, ty + 0.5]);
    const dye = this.kit.dyed('ship');
    const mesh = new THREE.InstancedMesh(upright(this.kit.sheets.ship, 'bars'), dye, tiles.length);
    const slots = new THREE.InstancedMesh(upright(this.kit.sheets.ship, 'slot'), this.kit.stuff.ship, tiles.length);
    const m = new THREE.Matrix4().makeRotationY(across ? 0 : Math.PI / 2);
    tiles.forEach(([x, y], i) => {
      m.setPosition(x, 0, y);
      mesh.setMatrixAt(i, m);
      slots.setMatrixAt(i, m);
    });
    mesh.castShadow = mesh.receiveShadow = slots.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += HUNG;
    slots.computeBoundingSphere();
    mesh.visible = false;
    this.group.add(mesh, slots);
    this.bars.push({ id: b.id, roomId: b.roomId!, mesh, dye, down: 0, falling: 0 });
  }

  private moveBars(state: WorldState, dt: number): void {
    for (const b of this.bars) {
      const locked = barsDown(state.rooms[b.roomId], b.id);
      if (b.down === (locked ? 1 : 0)) continue;
      if (locked) {
        b.falling += dt / FALL;
        b.down = Math.min(1, b.falling ** 2);
      } else {
        b.falling = 0;
        b.down = Math.max(0, b.down - dt / HAUL);
      }
      b.mesh.visible = b.down > 0;
      b.mesh.position.y = (1 - b.down) * HUNG;
      b.dye.thin.value = clamp01(1 - b.down * 1.8);
    }
  }

  /** The stones of a cracked wall, each free to go its own way. */
  private stack(b: Barrier): Crumble {
    const { walls } = this.kit;
    const { stones } = walls.parts.cracked as unknown as { stones: [number, number, number][] };
    const bones = stones.map(() => new THREE.Bone());
    const mesh = new THREE.SkinnedMesh(walls.geometry('cracked'), this.kit.dyed('walls'));
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    const group = new THREE.Group();
    group.position.set((b.x0 + b.x1 + 1) / 2, 0, b.y1 + 1);
    const lying = new THREE.Group();
    lying.rotation.x = -Math.PI / 2;
    group.add(lying);
    lying.add(mesh, ...bones);
    this.group.add(group);
    group.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones), mesh.matrixWorld);
    return { id: b.id, mesh, bones, stones: stones.map(([x, y, z]) => ({ x, y, z, at: new THREE.Vector3(x, y, z), v: new THREE.Vector3(), turn: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0 })), since: -1 };
  }

  private crumble(c: Crumble, dt: number): void {
    if (c.since < 0 || c.since > 4) return void (c.mesh.visible = c.since < 0);
    c.since += dt;
    c.mesh.visible = c.since < 4;
    const spin = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    c.stones.forEach((s, i) => {
      if (i > 0) {
        s.v.z -= 9.8 * dt;
        s.at.addScaledVector(s.v, dt);
        s.turn.premultiply(spin.setFromAxisAngle(s.axis, s.spin * dt));
        if (s.at.z < 0.1) {
          s.at.z = 0.1;
          s.v.set(s.v.x * 0.45, s.v.y * 0.45, Math.abs(s.v.z) > 1 ? Math.abs(s.v.z) * 0.25 : 0);
          s.spin *= 0.4;
        }
      } else s.at.z = -9; // the mortar is dust
      // In the end they sink out of the way
      const down = Math.max(0, c.since - 2.8) * 0.3;
      m.compose(s.at, s.turn, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-s.x, -s.y, -s.z));
      m.elements[14] -= down;
      m.decompose(c.bones[i].position, c.bones[i].quaternion, c.bones[i].scale);
    });
  }

  dispose(): void {
    this.kingChains?.dispose();
    this.roofRocks.geometry.dispose();
    (this.roofRocks.material as THREE.Material).dispose();
    this.clear();
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
    });
    for (const b of this.bars) b.dye.dispose();
    this.kedge?.dispose();
    this.machines?.dispose();
    this.worksIron?.dispose();
    this.tineIron?.dispose();
    this.shipTines?.dispose();
    this.bladeIron?.dispose();
    this.bladeSpindle?.dispose();
    this.bladeBearing?.dispose();
  }

  private clear(): void {
    for (const c of this.chests.values()) {
      c.group.removeFromParent();
      c.dye.dispose();
    }
    this.chests.clear();
    this.ripples.length = 0;
    this.wakes.clear();
    for (const a of this.anchors.values()) a.removeFromParent();
    this.anchors.clear();
  }

  /** Puts everything back as the given state has it. */
  reset(state: WorldState): void {
    this.clear();
    for (const b of this.bars) {
      b.down = b.falling = 0;
      b.mesh.visible = false;
    }
    for (const [id, g] of this.gates) {
      g.since = -1;
      g.mesh.position.y = 0;
      g.mesh.visible = !state.opened.includes(id);
    }
    for (const c of this.crumbles) {
      c.since = state.opened.includes(c.id) ? 9 : -1;
      c.stones.forEach((s, i) => {
        s.at.set(s.x, s.y, s.z);
        s.turn.identity();
        c.bones[i].position.set(0, 0, 0);
        c.bones[i].quaternion.identity();
      });
      c.mesh.visible = c.since < 0;
    }
    if (this.hatch) this.hatch.open = state.exitOpen ? 1 : 0;
  }

  /** A gate sinks into the floor. A cracked wall comes down. */
  open(id: number): void {
    const gate = this.gates.get(id);
    if (gate) gate.since = 0;
    const c = this.crumbles.find((o) => o.id === id);
    if (!c) return;
    c.since = 0;
    for (const s of c.stones) {
      // Towards whoever struck it, for the most part, and outwards from the middle
      s.v.set(s.x * (0.8 + Math.random()) + (Math.random() - 0.5) * 0.8, -(0.5 + Math.random() * 1.6), 0.3 + Math.random() * 1.4);
      s.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      s.spin = Math.random() * 9;
    }
  }

  private box(c: Chest): Box {
    let b = this.chests.get(c.id);
    if (!b) {
      const kind = c.kind === 'fragment' ? 0 : 1;
      const dye = this.kit.dyed('ship');
      if (c.kind === 'cursed') dye.color.setRGB(0.55, 0.3, 0.34);
      const lid = new THREE.Group();
      lid.position.set(0, 0.43, -0.36);
      lid.add(piece(this.kit, 'ship', `chest_lid${kind}`, dye));
      const group = new THREE.Group();
      group.position.set(c.x, 0, c.y);
      group.add(piece(this.kit, 'ship', `chest_box${kind}`, dye), lid);
      this.group.add(group);
      b = { group, lid, dye, open: c.open ? 1 : 0 };
      this.chests.set(c.id, b);
    }
    return b;
  }

  private showChests(state: WorldState, seconds: number, dt: number, v: View, marks: Marks): void {
    for (const c of state.chests) {
      const b = this.box(c);
      b.group.visible = near(v, c.x, c.y);
      b.open = c.open ? Math.min(1, b.open + dt / LID) : 0;
      // A mimic breathes, now and then, for those who look.
      const breath = c.kind === 'mimic' ? Math.max(0, Math.sin(seconds * 1.7)) ** 6 : 0;
      b.lid.rotation.x = -1.95 * (b.open > 0 ? outBack(b.open) : 0) - breath * 0.07;
      b.group.scale.y = 1 + breath * 0.03;
      if (!b.group.visible) continue;
      marks.shining(false).gleam(c.x, 0.012, c.y + 0.05, 1.0, 0.72, [0, 0, 0], 0.6, false);
      if (c.kind !== 'cursed' || c.open) continue;
      const pulse = 0.5 + 0.5 * Math.sin(seconds * 2.6);
      if (this.d.realm === 'depths') {
        marks.shining(true).gleam(c.x, 0.015, c.y, 1.5, 1.2, [0.6, 0.07, 0.1], 0.3 + 0.2 * pulse, false);
        this.lights.push(spark(c.x, 0.7, c.y + 0.7, [1, 0.12, 0.14], 9 + 8 * pulse, 2.8));
      } else marks.shining(true).gleam(c.x, 0.58, c.y, 0.52, 0.32, [0.72, 0.14, 0.27], 0.44 + 0.25 * pulse);
      if (dt > 0 && Math.random() < dt * 5) this.specks.burst('soot', 1, c.x + (Math.random() - 0.5) * 0.8, 0.5, c.y);
    }
    if (this.chests.size > state.chests.length) {
      for (const [id, b] of this.chests) {
        if (state.chests.some((c) => c.id === id)) continue;
        b.group.removeFromParent();
        b.dye.dispose();
        this.chests.delete(id);
      }
    }
  }

  /** What has not been read yet catches the light. */
  private showNotes(state: WorldState, seconds: number, v: View, marks: Marks, secret: boolean): void {
    for (const n of this.notes) {
      n.mesh.visible = (!n.secret || secret) && near(v, n.x, n.y);
      if (n.mesh.visible && !state.read.includes(n.id)) marks.shining(true).gleam(n.x, 0.03, n.y, 0.62, 0.55, PALE, 0.34 + 0.16 * Math.sin(seconds * 2 + n.x), false);
    }
  }

  private showTraps(state: WorldState, seconds: number, v: View, marks: Marks): void {
    const now = state.tick / 60;
    for (const t of this.d.traps) {
      const [x, y] = t.kind === 'blade' ? [(t.x0 + t.x1) / 2, t.y0] : [(t.x0 + t.x1 + 1) / 2, (t.y0 + t.y1 + 1) / 2];
      if (t.kind === 'spikes') {
        const { state: spikes, progress } = spikesAt(t, now);
        this.onWarn(t.id, spikes === 'warn', { x, y });
        const s = this.spikes.find((o) => o.trap === t.id)!;
        // They shoot up, stay, and are drawn back down
        const up = spikes === 'up' ? Math.min(1, 0.55 + progress / 0.07) * clamp01((1 - progress) / 0.14) : 0;
        const tremble = this.d.realm === 'depths' ? 0.05 : 0.10 + 0.06 * progress;
        s.mesh.position.y = (up - 1) * 0.6 + (spikes === 'warn' ? tremble + Math.sin(seconds * 70) * 0.018 : 0);
        s.mesh.visible = spikes !== 'down';
        continue;
      }
      if (!near(v, x, y, 3)) continue;
      const at = bladeAt(t, now);
      this.blades.get(t.id)!.rotation.z = Math.asin(Math.max(-1, Math.min(1, (at.x - x) / BLADE_ARM)));
      // The groove it has worn in the floor says where not to stand.
      marks.shining(false).tile(x, y, (t.x1 - t.x0 + 0.9) / 2, [0.02, 0.015, 0.01], 0.6, 0, 0, 0.012, 0.045);
      marks.gleam(at.x, 0.014, y, 0.75, 0.3, [0, 0, 0], 0.7, false);
    }
  }

  private showShells(state: WorldState, dt: number, marks: Marks): void {
    const m = new THREE.Matrix4();
    let n = 0, rocks = 0;
    for (const s of state.shells) {
      if (s.body) {
        // The dead burst where they lie: they smoulder first.
        const t = 1 - s.left / s.total;
        marks.shining(true).gleam(s.x, 0.3, s.y, 0.35 + 0.5 * t, 0.35 + 0.5 * t, [1, 0.35, 0.1], 0.25 + 0.55 * t);
        if (dt > 0 && Math.random() < dt * (6 + 30 * t)) this.specks.burst('embers', 1, s.x, 0.25, s.y);
        continue;
      }
      // Only the shadow of what is falling, spreading as it comes down: above the rails in the mine, where it would be lost under them.
      const t = 1 - s.left / s.total;
      const radius = s.r * (0.3 + 0.7 * t);
      if (this.d.realm === 'depths') {
        marks.shining(false).gleam(s.x, 0.14, s.y, radius, radius, [0, 0, 0], 0.55 + 0.3 * t, false);
        marks.disc(s.x, s.y, radius, [0, 0, 0], 0.28 + 0.27 * t, 1, 0.35, 0.141);
      } else {
        marks.shining(false).shadow(s.x, s.y, radius, 0.35 + 0.35 * t);
      }
      if (s.kingLava) {
        const x = s.kingLava.x + (s.x - s.kingLava.x) * t;
        const y = s.kingLava.y + (s.y - s.kingLava.y) * t;
        const h = 0.18 + 2.4 * (1 - t) + 2.7 * Math.sin(Math.PI * t);
        marks.shining(true).gleam(x, h, y, 0.92, 0.85, [1, 0.27, 0.045], 0.95);
        marks.gleam(x, h, y, 0.43, 0.41, [1, 0.80, 0.35], 1);
        if (dt > 0) this.specks.burst('embers', 1, x, h, y);
        continue;
      }
      if (s.meteor) {
        // A mage's spell falls in flame, not as another iron round from the ship.
        const h = 0.14 + (1 - t ** 2) * BROADSIDE_HIGH;
        marks.shining(true).gleam(s.x, h + 0.3, s.y, 0.64, 0.95, [1, 0.38, 0.09], 0.92);
        marks.gleam(s.x, h, s.y, 0.32, 0.41, [1, 0.78, 0.38], 1);
        if (dt > 0) this.specks.burst('embers', 2, s.x, h + 0.48, s.y);
        continue;
      }
      const broadside = this.d.realm !== 'depths' && s.kingRock === undefined && s.kingDrop === undefined;
      const seen = broadside ? BROADSIDE_SEEN : BALL_SEEN;
      if (s.kingDrop !== undefined || s.left > seen) continue;
      const h = broadside ? 0.12 + (1 - (1 - s.left / seen) ** 2) * BROADSIDE_HIGH
        : (s.left / seen) ** 1.15 * BALL_HIGH + 0.12;
      if (s.kingRock !== undefined) {
        if (rocks >= this.roofRocks.instanceMatrix.count) continue;
        m.makeRotationFromEuler(new THREE.Euler(h * 0.24 + s.id, h * 0.29, h * 0.17)).scale(new THREE.Vector3(1.05, 0.82, 0.9)).setPosition(s.x, h + 0.17, s.y);
        this.roofRocks.setMatrixAt(rocks++, m);
        if (dt > 0 && Math.random() < dt * 24) this.specks.burst('dust', 1, s.x, h + 0.3, s.y);
        continue;
      }
      if (n >= this.balls.instanceMatrix.count) continue;
      this.balls.setMatrixAt(n++, m.makeScale(1.5, 1.5, 1.5).setPosition(s.x, h, s.y));
      if (broadside) {
        marks.shining(true).gleam(s.x, h + 0.1, s.y, 0.34, 0.43, COLD, 0.65);
        if (dt > 0) this.specks.burst('fog', 1, s.x, h + 0.35, s.y);
      } else if (dt > 0) this.specks.burst('soot', 1, s.x, h + 0.3, s.y);
    }
    this.roofRocks.count = rocks;
    this.roofRocks.instanceMatrix.needsUpdate = true;
    this.balls.count = n;
    this.balls.instanceMatrix.needsUpdate = true;
  }

  /** The anchor by itself, taken out of the captain's own picture. */
  private anchor(): THREE.Mesh | null {
    const captain = present('dutchman');
    if (!captain) return null;
    if (!this.kedge) {
      const g = captain.body.clone();
      const bone = captain.bones.indexOf('hang');
      const [pos, index, idx] = [g.attributes.position, g.attributes.skinIndex, g.index!];
      const keep: number[] = [];
      let top = -9;
      for (let i = 0; i < idx.count; i += 3) {
        const three = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
        if (three.some((k) => index.getX(k) !== bone || pos.getZ(k) > -0.62)) continue;
        keep.push(...three);
        for (const k of three) top = Math.max(top, pos.getZ(k));
      }
      g.setIndex(keep);
      g.deleteAttribute('skinIndex');
      g.deleteAttribute('skinWeight');
      g.translate(0, 0, -top).rotateX(-Math.PI / 2).computeBoundingSphere();
      this.kedge = g;
    }
    const mesh = new THREE.Mesh(this.kedge, this.forgedOf(captain));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.setScalar(captain.scale * 1.05);
    this.group.add(mesh);
    return mesh;
  }
  private forgedOf(c: { skin: Arms['skin'] }): THREE.MeshStandardMaterial {
    const m = this.forged();
    m.map = c.skin.map;
    m.normalMap = c.skin.normalMap;
    m.roughnessMap = m.metalnessMap = c.skin.detail;
    m.color.setScalar(1.7); // it must be seen coming
    return m;
  }

  private showAnchors(shown: readonly Shown[], marks: Marks): void {
    // A culled captain may have left a thrown anchor out last frame.
    for (const mesh of this.anchors.values()) mesh.visible = false;
    let n = 0;
    const m = new THREE.Matrix4();
    const hand = new THREE.Vector3();
    const way = new THREE.Vector3();
    for (const { e, x, y, figure } of shown) {
      if (e.kind !== 'enemy' || e.type !== 'dutchman') continue;
      const at = e.action === 'attack' ? anchorAt(e, attackOf(e), e.actionTime) : null;
      let mesh = this.anchors.get(e.id);
      if (!at) continue;
      if (!mesh) {
        const made = this.anchor();
        if (!made) continue;
        this.anchors.set(e.id, (mesh = made));
      }
      const end = new THREE.Vector3(at.x + x - e.x, 0.72, at.y + y - e.y);
      if (figure) figure.spot('handL', 0, 0, 0.05, hand);
      else hand.set(x, 1.4, y);
      way.copy(end).sub(hand);
      const long = way.length();
      way.normalize();
      mesh.visible = true;
      mesh.position.copy(end);
      // Its shank along the chain, crown first
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), way);
      marks.shining(false).gleam(end.x, 0.015, end.z, 0.75, 0.75, [0, 0, 0], 0.65, false);
      marks.shining(true).gleam(end.x, end.y, end.z, 0.55, 0.37, COLD, 0.52);
      const links = Math.min(this.links.instanceMatrix.count - n, Math.max(2, Math.round(long / 0.115)));
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), way);
      const quarter = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      for (let i = 0; i < links; i++) {
        const k = (i + 0.5) / links;
        const p = hand.clone().lerp(end, k);
        p.y -= Math.sin(k * Math.PI) * Math.max(0, 0.34 - long * 0.07);
        this.links.setMatrixAt(n++, m.compose(p, i % 2 ? q.clone().multiply(quarter) : q, new THREE.Vector3(1.35, 1.35, 1.35)));
      }
    }
    this.links.count = n;
    this.links.instanceMatrix.needsUpdate = true;
  }

  /** Rings behind anyone wading, and bubbles over anyone lying in wait. */
  private showWakes(shown: readonly Shown[], seconds: number, dt: number, marks: Marks): void {
    for (const { e, x, y } of shown) {
      if (e.action === 'dead' || !this.inWater(e)) continue;
      const sunk = e.action === 'sunk';
      const breaking = e.action === 'rise' || e.action === 'sink';
      if (!sunk && !breaking && !e.moving) continue;
      const due = this.wakes.get(e.id) ?? 0;
      // Don't wait for a submerged actor's slow bubble interval after the rise starts.
      if (seconds < due && !(breaking && due - seconds > 0.26)) continue;
      this.wakes.set(e.id, seconds + (sunk ? 1.1 + ((e.id * 0.37 + seconds) % 0.8) : breaking ? 0.18 : 0.24));
      this.ripple(x + (sunk ? Math.sin(seconds * 9) * 0.16 : 0), y, breaking ? 0.98 : sunk ? 0.7 : 0.62, sunk ? 1.3 : 0.9);
      if (sunk || breaking) this.specks.burst('water', breaking ? 6 : 3, x, 0.12, y, undefined, breaking ? 0.8 : 0.5);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const w = this.ripples[i];
      if ((w.age += dt) >= w.long) {
        this.ripples.splice(i, 1);
        continue;
      }
      const t = w.age / w.long;
      marks.shining(true).ring(w.x, w.y, w.r * (0.25 + 0.75 * (1 - (1 - t) ** 2)), 0.03, [0.55, 0.68, 0.7], 0.4 * (1 - t) ** 1.4, 0, 0.115);
    }
  }
  ripple(x: number, y: number, r = 0.6, long = 0.9): void {
    if (this.ripples.length > 40) this.ripples.shift();
    this.ripples.push({ x, y, r, age: 0, long });
  }

  inWater(e: { x: number; y: number }): boolean {
    return this.d.tiles[Math.floor(e.y) * this.d.width + Math.floor(e.x)] === Tile.Water;
  }

  update(state: WorldState, seconds: number, dt: number, shown: readonly Shown[], v: View, marks: Marks, over: Marks): void {
    this.lights = [];
    const secret = this.d.barriers.some((b) => b.kind === 'cracked' && state.opened.includes(b.id));
    this.moveBars(state, dt);
    for (const g of this.gates.values()) {
      if (g.since < 0) continue;
      g.since += dt;
      const t = clamp01(g.since / SINK);
      g.mesh.position.y = -(1 - Math.cos((t * Math.PI) / 2)) * 1.75;
      g.mesh.visible = t < 1;
    }
    for (const c of this.crumbles) this.crumble(c, dt);
    this.showChests(state, seconds, dt, v, marks);
    this.showNotes(state, seconds, v, marks, secret);
    this.showTraps(state, seconds, v, marks);
    this.machines?.update(state.tick, v, marks, this.lights, this.d.traps.length, this.onWarn);
    if (this.hatch && this.d.exit) {
      this.hatch.open = clamp01(this.hatch.open + (state.exitOpen ? dt : -dt) / SWING);
      const t = this.hatch.open;
      if (this.d.realm === 'depths') {
        // The king strikes directly over the exit. Raise it from below only once the fight is over.
        const { frame, lid } = this.hatch;
        frame.visible = lid.visible = t > 0;
        frame.position.y = -0.45 * (1 - clamp01(t * 3));
        lid.position.y = frame.position.y + 0.2;
      }
      this.hatch.lid.rotation.x = -1.92 * (t * t * (3 - 2 * t));
      if (t > 0) {
        const { x, y } = this.d.exit;
        const glow = t * (0.75 + 0.14 * Math.sin(seconds * 2.2));
        marks.shining(false).tile(x, y, 0.84, [0.01, 0.015, 0.016], 0.97, 0, 0.01, 0.07);
        marks.shining(true).gleam(x, 0.08, y, 1.0, 1.0, COLD, glow, false);
        const pass = this.d.realm === 'depths' ? over : marks;
        pass.shining(true).gleam(x, 1.0, y, 0.85, 1.5, COLD, 0.42 * glow);
        if (this.d.realm === 'depths') this.lights.push(spark(x, 0.8, y, [0.45, 0.95, 1], 90 * glow, 6));
      }
    }
    this.showShells(state, dt, marks);
    this.showAnchors(shown, marks);
    this.kingChains?.update(shown, state);
    this.showWakes(shown, seconds, dt, marks);
  }
}