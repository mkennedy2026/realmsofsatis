/** Working iron in Dongs Depths. Each rigid assembly is one draw, shared between machines. */
import * as THREE from 'three';
import type { DepthsMachine } from '../../sim/dungeon/depths-machinery';
import { cartAt, crusherAt, machineAt } from '../../sim/traps';
import type { View } from './crowd';
import { meltMaterial } from './depthsMelt';
import { spark } from './effects';
import type { Kit, MachineSheet } from './level';
import type { Marks, Tone } from './marks';
import type { Spark } from './stage';

const GOLD: Tone = [1, 0.54, 0.09], HOT: Tone = [1, 0.12, 0.035];


const nozzles = [[-0.47, -0.47], [0.47, -0.47], [-0.47, 0.47], [0.47, 0.47]];
const MIST: Tone = [0.6, 0.89, 1];


type Beat = ReturnType<typeof machineAt>;
type Animate = (beat: Beat, marks: Marks, lights: Spark[]) => void;

export class DepthsMachines {
  private readonly finishes = new Map<MachineSheet, THREE.MeshStandardMaterial>();
  private sheet(name: MachineSheet) {
    const { model, make } = this.kit.machines![name]!;
    if (!this.finishes.has(name)) this.finishes.set(name, make());
    const material = this.finishes.get(name)!;
    const geometry = (part: string) => this.shape(`${name}/${part}`, () => model.geometry(part).clone().rotateX(-Math.PI / 2));
    const put = (parent: THREE.Object3D, part: string) => {
      const mesh = new THREE.Mesh(geometry(part), material);
      mesh.name = part;
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    return { model, material, geometry, put };
  }

  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private readonly meltFinishes: THREE.ShaderMaterial[] = [];
  private readonly rigs: { m: DepthsMachine; group: THREE.Group; animate: Animate }[] = [];

  constructor(parent: THREE.Group, private readonly kit: Kit, machines: readonly DepthsMachine[]) {
    for (const m of machines) {
      const group = new THREE.Group();
      group.position.set((m.x0 + m.x1 + 1) / 2, 0, (m.y0 + m.y1 + 1) / 2);
      group.visible = false;
      parent.add(group);
      const animate = this[m.kind](group, m);
      this.rigs.push({ m, group, animate });
    }
  }

  private shape(name: string, make: () => THREE.BufferGeometry) {
    if (!this.shapes.has(name)) this.shapes.set(name, make());
    return this.shapes.get(name)!;
  }


  private steamvent(group: THREE.Group): Animate {
    const { put } = this.sheet('steamvent');
    put(group, 'steamvent');
    const relief = put(group, 'relief');
    const { x, z: y } = group.position;
    return ({ state, progress, elapsed }, marks, lights) => {
      relief.position.y = state === 'active' ? 0.087 + 0.009 * Math.sin(elapsed * 55)
        : state === 'warn' ? progress * (0.017 + 0.008 * Math.sin(progress * 55)) : 0;
      if (state === 'safe') return;
      const active = state === 'active';
      for (const [dx, dy] of nozzles) {
        const a = x + dx, b = y + dy;
        marks.shining(true).ring(a, b, 0.34, 0.045, MIST, active ? 0.96 : 0.63 * progress, 0.23, 0.14);
        if (!active) continue;
        marks.gleam(a, 0.48, b, 0.18, 0.66, MIST, 0.93);
        // Wisps billow out and fade; no accumulated particles when a snapshot seeks backwards.
        for (let i = 0; i < 5; i++) {
          const t = (elapsed / 0.3 + i * 0.2 + dx * dy + 1) % 1;
          marks.shining(false).gleam(a + 0.2 * t * Math.sin(8 * t + dx * 4), 0.26 + t * 1.55, b + dy * 0.31 * t,
            0.18 + 0.62 * t, 0.46 + 0.42 * t, MIST, 0.69 * (1 - t));
        }
      }
      lights.push(spark(x, 0.93, y, active ? MIST : GOLD, active ? 19 : 8 + 8 * progress, 2.8));
    };
  }

  private lavaflow(group: THREE.Group, m: DepthsMachine): Animate {
    const { put } = this.sheet('lavaflow');
    const rig = new THREE.Group();
    const w = m.x1 - m.x0 + 1, h = m.y1 - m.y0 + 1, across = m.axis === 'x';
    const sx = (across ? w : h) / 3, sz = (across ? h : w) / 2;
    rig.scale.set(sx, 1, sz);
    rig.rotation.y = across ? 0 : -Math.PI / 2;
    group.add(rig);
    put(rig, 'lavaflow');
    const surface = this.shape('melt', () => new THREE.PlaneGeometry(2.56, 1.725).rotateX(-Math.PI / 2));
    const material = meltMaterial();
    this.meltFinishes.push(material);
    const lava = new THREE.Mesh(surface, material);
    lava.name = 'melt';
    lava.position.y = 0.095;
    rig.add(lava);
    const { x, z: y } = group.position;
    const patch = (a: number, b: number) => across ? [x + a * sx, y + b * sz] : [x - b * sz, y + a * sx];
    return ({ state, progress, elapsed }, marks, lights) => {
      lava.visible = state === 'active';
      if (state === 'safe') return;
      if (lava.visible) {
        material.uniforms.flowTime.value = elapsed * 2;
        for (let i = 0; i < 12; i++) {
          const t = (elapsed / 0.42 + i * 0.37) % 1;
          const [a, b] = patch((i % 4 - 1.5) * 0.58 + 0.27 * t, Math.sin(i * 2.4) * 0.7);
          marks.gleam(a, 0.15 + Math.sin(t * Math.PI) * (0.27 + i * 0.039), b, 0.065, 0.14, GOLD, 1 - t);
        }
      }
      lights.push(spark(x, 0.9, y, HOT, lava.visible ? 53 + 7 * Math.sin(progress * 38) : 9 + 18 * progress, 3.6));
    };
  }

  private crusher(group: THREE.Group, m: DepthsMachine): Animate {
    const across = m.axis === 'x';
    const span = across ? m.y1 - m.y0 + 1 : m.x1 - m.x0 + 1;
    group.rotation.y = across ? 0 : Math.PI / 2;
    const { model, material } = this.sheet('claw');
    const gap = model.meta.gap!;
    // Blender's -X is out towards the pier. Put the foremost tooth at the collision plane.
    const tip = -model.parts.jaw.lo[0] - model.parts.jaw.size[0];
    const origin = tip + 0.41;
    const end = span / 2;
    const pier = end - gap - 0.36;
    const part = (name: string, side = 1) => {
      const geometry = this.shape(name, () => {
        const g = model.geometry(name).clone().rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
        if (name === 'jaw') g.translate(0, 0, -origin);
        if (name === 'ram') g.translate(0, 0, -gap - 0.24);
        if (name === 'chain') g.translate(0, 0, -gap - 0.20);
        return g;
      });
      const piece = new THREE.Mesh(geometry, material);
      piece.name = name;
      piece.castShadow = name !== 'slide' && name !== 'chain';
      piece.receiveShadow = true;
      piece.scale.x = 1.27;
      if (side < 0) piece.rotation.y = Math.PI;
      group.add(piece);
      return piece;
    };
    const slide = part('slide');
    slide.scale.z = span / model.parts.slide.size[0];
    slide.position.y = 0.022;
    const sides = [-1, 1].map(side => {
      part('frame', side).position.z = side * pier;
      const jaw = part('jaw', side), ram = part('ram', side), chain = part('chain', side);
      return (offset: number) => {
        jaw.position.z = side * offset;
        const face = offset - origin + gap;
        // Telescope the plungers to the ends of the slide. Keep the eyes on the two castings.
        ram.position.z = side * (face + 0.24);
        ram.scale.z = (end - face - 0.24) / model.parts.ram.size[0];
        chain.position.z = side * (face + 0.20);
        chain.scale.z = (pier + gap + 0.725 - face - 0.20) / 0.525;
      };
    });
    const { x, z: y } = group.position;
    return (beat, marks, lights) => {
      const { state } = beat;
      const { closed, offset, sinceImpact } = crusherAt(m, beat);
      for (const set of sides) set(offset);
      if (state === 'safe') return;
      const impact = sinceImpact < 0 ? 0 : Math.exp(-sinceImpact * 20);
      if (state === 'active') {
        marks.gleam(x, 0.91, y, across ? 1.4 : 0.35, across ? 0.35 : 1.4, GOLD, impact, false);
      }
      lights.push(spark(x, 1.12, y, state === 'warn' ? GOLD : HOT, state === 'warn' ? 9 + 20 * closed : 22 + 44 * impact, 3));
    };
  }

  private orecart(group: THREE.Group, m: DepthsMachine): Animate {
    const across = m.axis === 'x', n = across ? m.x1 - m.x0 + 1 : m.y1 - m.y0 + 1;
    const { geometry, material, put } = this.sheet('orecart');
    const track = new THREE.InstancedMesh(geometry('track'), material, n);
    track.name = 'track';
    track.receiveShadow = true;
    const mat = new THREE.Matrix4().makeRotationY(across ? Math.PI / 2 : 0);
    for (let i = 0; i < n; i++) {
      const at = i - (n - 1) / 2;
      track.setMatrixAt(i, mat.setPosition(across ? at : 0, 0, across ? 0 : at));
    }
    group.add(track);
    const cart = put(group, 'orecart');
    const wheels = [-1, 1].flatMap(side => [-1, 1].map(end => {
      const wheel = put(cart, 'wheel');
      wheel.position.set(end * 0.281, 0.251, side * 0.405);
      return wheel;
    }));
    cart.rotation.y = across ? 0 : -Math.PI / 2;
    return (beat, marks, lights) => {
      const { x, y, dir } = cartAt(m, beat);
      const moving = beat.state === 'active';
      cart.position.set(x - group.position.x, 0, y - group.position.z);
      const distance = across ? x - m.x0 - 0.5 : y - m.y0 - 0.5;
      for (const wheel of wheels) wheel.rotation.z = -distance / 0.164;
      marks.shining(false).gleam(x, 0.098, y, 0.86, 0.7, [0, 0, 0], 0.75, false);
      if (beat.state === 'safe') return;
      const dx = Math.cos(dir), dy = Math.sin(dir);
      lights.push(spark(x + dx * 0.58, 0.72, y + dy * 0.58, moving ? HOT : GOLD, 27, 2.3));
    };
  }

  update(tick: number, view: View, marks: Marks, lights: Spark[], offset: number, warn: (id: number, on: boolean, at: { x: number; y: number }) => void) {
    for (const { m, group, animate } of this.rigs) {
      group.visible = m.x1 + 2 >= view.x0 && m.y1 + 2 >= view.y0 && m.x0 <= view.x1 + 1 && m.y0 <= view.y1 + 1;
      const beat = machineAt(m, tick);
      const { x, z: y } = group.position;
      warn(offset + m.id, group.visible && beat.state === 'warn', { x, y });
      if (!group.visible) continue;
      animate(beat, marks, lights);
    }
  }

  dispose() {
    for (const shape of this.shapes.values()) shape.dispose();
    for (const material of this.finishes.values()) material.dispose();
    for (const material of this.meltFinishes) material.dispose();
  }
}