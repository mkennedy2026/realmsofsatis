/** Set dressing for Dongs Depths. Uses the visible tiles (including the veil) and never writes to the dungeon. */
import * as THREE from 'three';
import { type Dungeon, type Room, Tile, isFloor, tileAt } from '../../sim/dungeon/types';
import { Crowd, type View } from './crowd';
import { type Lamp, heightOf, WALL_TOP } from './field';
import { Contacts } from './depthsPatina';
import { Heat } from './depthsHeat';
import { forge } from './depthsForge';
import { lit, shared } from './shade';
import type { Kit } from './level';
import type { DepthsDungeon } from '../../sim/dungeon/dongs';

type District = 'mine' | 'cavern' | 'foundry';
const ore = {
  mine: [1.25, 0.94, 0.78],
  cavern: [0.56, 0.93, 1.63],
  foundry: [0.69, 0.65, 0.85],
};

/** Natural earth in the deep exposes the seam. No dependence on translated room names. */
function district(d: Dungeon, r: Room): District {
  if (r.role === 'hall') return 'foundry';
  if (r.role === 'shrine' || d.secretRooms.includes(r.id)) return 'cavern';
  if (r.role) return 'mine';
  const stage = (d as Partial<DepthsDungeon>).stages?.[r.id];
  const deep = stage === 3 || (stage === undefined && (r.depth ?? 0) >= 0.66);
  if (!deep && stage !== 2) return 'mine';
  for (let y = r.y0; y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) {
      if (!isFloor(d, x, y)) continue;
      const floor = tileAt(d, x, y);
      if (deep && floor === Tile.Earth) return 'cavern';
      return floor === Tile.Flagstone ? 'foundry' : 'mine';
    }
  }
  return 'mine';
}

const workings = /* glsl */ `
  uniform sampler2D grain; uniform sampler2D strata;
  varying vec3 vFinish; varying float vHeat;
`;

/** A single material for all the prefabs. Keep the host game's field, shadowing and player cutaway. */
function metalwork(kit: Kit, warmth: THREE.IUniform, eye: THREE.IUniform, cutaway: (f: string) => string) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, envMap: kit.stuff.hall.envMap, envMapIntensity: 1.7 });
  return lit(m, {
    key: 'depths', shines: true, off: 0.14,
    uniforms: { warmth, grain: { value: kit.floors.earth.map }, strata: { value: kit.floors.earth.normalMap }, seeThrough: eye, thin: { value: 0 }, clock: shared.seconds },
    vertex: v => v.replace('#include <common>', `#include <common>
      attribute vec3 finish; varying vec3 vFinish; uniform float clock; uniform sampler2D warmth; varying float vHeat;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vFinish = finish;
        vHeat = 0.;
        if (finish.y > 0.95) {
          vec2 dim = vec2(textureSize(warmth, 0));
          vHeat = texture2D(warmth, instanceMatrix[3].xz / dim).r;
        }
        float a = -clock * 0.18;
        mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
        if (finish.z < 0.) objectNormal.xy = turn * objectNormal.xy;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (finish.z < 0.) transformed.xy = turn * (transformed.xy - vec2(0.,1.43)) + vec2(0.,1.43);`),
    fragment: f => cutaway(f).replace('#include <common>', `#include <common>
${workings}`)
      .replace('#include <roughnessmap_fragment>', `
        vec2 uvRock = vAt.xz + vec2(0.42, 0.81) * vAt.y;
        float wear = clamp(texture2D(grain, uvRock * 0.31).r * 5., 0., 1.);
        float band = texture2D(grain, vec2(vAt.x + vAt.z, vAt.y * 4. - vAt.x * 0.3) * 0.18).g;
        diffuseColor.rgb *= 0.62 + 0.66 * wear + min(0.48, 3. * band);
        diffuseColor.rgb *= mix(vec3(0.74,0.76,0.86),vec3(1.19,1.01,0.78), smoothstep(0.015,0.14,band));
        float roughnessFactor = clamp(vFinish.y + 0.23 * (wear - 0.6), 0.1, 1.);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 chip = texture2D(strata, uvRock * 0.49).xy - 0.5;
        normal = normalize(normal + vec3(chip * mix(0.68,0.26,vFinish.x),0.));`)
      .replace('#include <opaque_fragment>', `
        float fall = 1. - smoothstep(-5.5, 0.65, vAt.y);
        outgoingLight = mix(outgoingLight, vec3(0.012,0.032,0.061) * (0.37 + wear), fall * 0.79);
        if (vFinish.y > 0.95) {
          float reflected = vHeat * vHeat * (1. - smoothstep(-0.7, 1.8, vAt.y));
          outgoingLight += vec3(0.016,0.026,0.047) * (0.35 + wear) * (0.76 + normal.y * 0.25);
          outgoingLight += vec3(0.58,0.060,0.009) * reflected * (0.32 + wear) * (0.75 - 0.45 * normal.y);
        }
        #include <opaque_fragment>`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.x;')
      .replace('#include <emissivemap_fragment>', `
        float shine = max(vFinish.z, 0.);
        if (shine > 8.) {
          vec2 current = vAt.xz * 0.32 + seconds * vec2(0.033,0.018);
          vec2 wave = texture2D(grain, current).rg;
          float slag = texture2D(grain, current + wave * 0.54).r;
          shine = 0.13 + 4.9 * smoothstep(0.04, 0.19, slag);
          diffuseColor.rgb = mix(vec3(0.25,0.007,0.002), vec3(1.,0.24,0.018), smoothstep(0.035, 0.27, slag));
        }
        totalEmissiveRadiance += diffuseColor.rgb * shine * (1. + 0.09 * sin(seconds * 1.7 + vAt.x));`),
  });
}

export class Depths {
  readonly group = new THREE.Group();
  private readonly contacts = new Contacts();
  private readonly heat = new Heat();
  private readonly vents: number[] = [];
  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private readonly material: THREE.Material;
  private readonly crowd: Crowd;
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();

  constructor(kit: Kit, eye: THREE.IUniform, cutaway: (f: string) => string, private readonly hash: (x: number, y: number, salt: number) => number) {
    this.material = metalwork(kit, this.heat.warmth, eye, cutaway);
    this.crowd = new Crowd(name => {
      if (!this.shapes.has(name)) this.shapes.set(name, forge(name));
      return this.shapes.get(name)!;
    }, this.material);
    this.group.add(this.crowd.group, this.heat.group, this.contacts.mesh);
  }

  private put(name: string, x: number, h: number, z: number, yaw = 0, w = 1, height = w, d = w, tone = 1) {
    this.matrix.makeRotationY(yaw).scale(this.scale.set(w, height, d)).setPosition(x, h, z);
    this.crowd.add(name, this.matrix, tone);
    if (name === 'scree') this.contacts.put(x, z, w * 0.62, w * 0.53, 0.32);
    if (name === 'pithead' || name === 'furnace') this.contacts.put(x, z, 2.42, 1.15, 0.79);
  }

  private arches(d: Dungeon, r: Room) {
    // Doorways opening north; leave gates, bars, hidden walls and wider chambers to the fixtures.
    const y = r.y0 - 1;
    for (let x = r.x0; x <= r.x1; x++) {
      if (!isFloor(d, x, y) || tileAt(d, x - 1, y) !== Tile.Wall) continue;
      const start = x;
      while (isFloor(d, x, y)) x++;
      const span = x - start;
      if (span < 2 || span > 5 || tileAt(d, x, y) !== Tile.Wall) continue;
      if (d.barriers.some(b => b.x0 <= x && b.x1 >= start - 1 && b.y0 <= y + 1 && b.y1 >= y - 1)) continue;
      // Its crown would hang right over the tines of a trap just beyond.
      if (d.traps.some(t => t.kind === 'spikes' && t.x1 >= start && t.x0 < x && t.y1 >= y - 4 && t.y0 <= y + 1)) continue;
      this.put('arch', start + span / 2, 0, y + 0.92, 0, span / 3, 1, 1);
    }
  }

  private headstock(d: Dungeon, r: Room, lamps: Lamp[], foundry: boolean) {
    // A run of three sound wall tiles for the headstocks. The cracked face must remain readable.
    const z = r.y0, middle = (r.x0 + r.x1) / 2;
    const hall = r.role === 'hall';
    const bays = foundry ? [-1, 1] : [0];
    for (const bay of bays) {
      const target = middle + bay * (r.x1 - r.x0) * 0.26;
      const x = this.wallBay(d, r, target, bay);
      if (x === null) continue;
      if (foundry) {
        this.put('furnace', x, 0, z);
        if (!hall) {
          this.put('crucible', x, 0, z);
          lamps.push({ x, y: z - 0.21, h: 3.73, colour: [14, 2.72, 0.46], reach: 5 });
        }
        for (let i = 0; i < 27; i++) this.vents.push(x + this.hash(x, z, i) * 1.46 - 0.73, 0.43, z + 0.62);
        lamps.push({ x, y: z + 0.74, h: 1.24, colour: [16, 2.42, 0.49], reach: 7.4 });
      } else this.mine(d, r, lamps, x);
    }
    if (hall) {
      this.put('seal', middle + 0.5, 0.008, (r.y0 + r.y1 + 1) / 2 + 1.1);
      for (const p of d.props) {
        if (p.kind !== 'throne' || p.x < r.x0 || p.x >= r.x1 + 1 || p.y < z || p.y >= r.y1 + 1) continue;
        this.put('throne', p.x, 0, p.y);
        lamps.push({ x: p.x, y: p.y + 0.81, h: 2.68, colour: [9, 3.6, 0.91], reach: 6.4 });
      }
    }
  }

  private wallBay(d: Dungeon, r: Room, target: number, bay: number) {
    const z = r.y0, middle = (r.x0 + r.x1) / 2;
    let best = Infinity;
    for (let tx = r.x0 + 1; tx < r.x1; tx++) {
      if (bay && (tx - middle) * bay < 2) continue;
      if (Math.abs(tx - target) >= Math.abs(best - target)) continue;
      if (![-1, 0, 1].every(i => heightOf(d, tx + i, z - 1) === WALL_TOP && isFloor(d, tx + i, z))) continue;
      if (d.barriers.some(b => b.x0 <= tx + 1 && b.x1 >= tx - 1 && b.y0 <= z && b.y1 >= z - 1)) continue;
      if (d.lights.some(l => Math.abs(l.x - tx - 0.5) < 1.55 && Math.abs(l.y - z) < 0.7)) continue;
      best = tx;
    }
    return Number.isFinite(best) ? best + 0.5 : null;
  }

  private mine(d: Dungeon, r: Room, lamps: Lamp[], x: number) {
    const z = r.y0, best = Math.floor(x);
    this.put('pithead', x, 0, z + 0.05);
    for (const sign of [-1, 1]) lamps.push({ x: x + sign * 1.27, h: 1.66, y: z + 0.55, colour: [6, 2.9, 0.84], reach: 6 });
    if (r.role) return;
    const end = z + Math.min(6, Math.floor((r.y1 - z) * 0.52));
    for (let y = z; y < end; y++) {
      if (!isFloor(d, best, y) || tileAt(d, best, y) === Tile.Water) break;
      if ((d as Partial<DepthsDungeon>).machinery?.some(m => best >= m.x0 - 1 && best <= m.x1 + 1 && y >= m.y0 - 1 && y <= m.y1 + 1)) break;
      this.put('track', x, 0, y + 0.5);
    }
  }

  private crystals(d: Dungeon, r: Room, lamps: Lamp[]) {
    const cluster = (x: number, z: number, h: number, size: number, dx: number, dz: number) => {
      const k = this.hash(x, z, 25);
      this.put('geode', x, h, z, k * 6, size, size * (0.86 + k * 0.43), size);
      lamps.push({ x: x + dx, y: z + dz, h: h + size * 1.18, reach: size * 4 + 2,
        colour: k < 0.3 ? [2.8, 1.5, 10] : [0.19, 4.8, 8.6] });
    };
    // A cracked centre wall gets a smaller, off-axis shoulder setting, never a cap over the seam.
    const middle = (r.x0 + r.x1 + 1) / 2;
    let cx = this.wallBay(d, r, middle - 0.5, 0);
    const size = cx === null ? 0.78 : 1;
    if (cx === null) {
      for (let tx = r.x0 + 1; tx < r.x1; tx++) {
        if (cx !== null && Math.abs(tx + 0.5 - middle) >= Math.abs(cx - middle)) continue;
        if (![-1, 0, 1].every(i => heightOf(d, tx + i, r.y0 - 1) === WALL_TOP && isFloor(d, tx + i, r.y0))) continue;
        if (d.barriers.some(b => b.x0 <= tx + 1 && b.x1 >= tx - 1 && b.y0 <= r.y0 && b.y1 >= r.y0 - 1)) continue;
        cx = tx + 0.5;
      }
    }
    if (cx !== null && !r.role && r.x1 - r.x0 > 12) {
      this.put('heart', cx, 0, r.y0 + 0.04, 0, size, 1.07, 0.75);
      this.contacts.put(cx, r.y0, 2.4, 0.98, 0.7);
      lamps.push({ x: cx, y: r.y0 + 0.94, h: 1.68, colour: [0.24, 12.5, 20.1], reach: 8.2 });
    }
    // Only solid props can anchor a tall crystal inside the arena.
    for (const p of d.props) {
      if (p.x < r.x0 || p.x >= r.x1 + 1 || p.y < r.y0 || p.y >= r.y1 + 1) continue;
      if (p.kind === 'rock') cluster(p.x, p.y, 0.36, 0.77, 0, 0);
      if (p.kind === 'pillar') {
        this.put('basalt', p.x, 0, p.y, p.x, 0.79, 1.61, 0.79);
        cluster(p.x, p.y, 1.24, 0.86, 0, 0.47);
      }
    }
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (!isFloor(d, x, y) || (x + y * 3) % 4 !== 0) continue;
        for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
          if (tileAt(d, x + dx, y + dy) !== Tile.Wall) continue;
          if (cx !== null && Math.abs(x + 0.5 - cx) < 2.09 && y === r.y0) continue;
          if (d.barriers.some(b => x + dx >= b.x0 && x + dx <= b.x1 && y + dy >= b.y0 && y + dy <= b.y1)) continue;
          const size = dy === 1 ? 0.36 : 0.96 + this.hash(x, y, 62) * 0.73;
          cluster(x + 0.5 + dx * 0.74, y + 0.5 + dy * 0.74, dy === 1 ? 0.36 : 0.68, size, -dx * 0.83, -dy * 0.83);
          break;
        }
      }
    }
  }

  build(d: Dungeon, revealed: boolean, lamps: Lamp[], ground: THREE.Group) {
    this.crowd.clear();
    this.vents.length = 0;
    const visible = d.rooms.filter(r => revealed || !d.secretRooms.includes(r.id));
    const districts = visible.map(r => ({ r, zone: district(d, r) }));
    const hot = districts.filter(item => item.zone === 'foundry').map(item => item.r);
    const stride = d.width + 1;
    const tints = new Array<District>(stride * (d.height + 1));
    // Chebyshev distance from the *visible* rock face. Only a sparse scatter remains at depth.
    const depth = new Uint8Array(d.width * d.height).fill(20);
    for (let i = 0; i < d.tiles.length; i++) if (d.tiles[i] !== Tile.Void) depth[i] = 0;
    for (const direction of [1, -1]) {
      for (let j = 0; j < depth.length; j++) {
        const i = direction === 1 ? j : depth.length - j - 1;
        if (!depth[i]) continue;
        const next = i - direction * d.width;
        depth[i] = Math.min(depth[i], 1 + Math.min(depth[next] ?? 20, depth[next - direction] ?? 20,
          depth[next + direction] ?? 20, depth[i - direction] ?? 20));
      }
    }
    for (let y = 0; y < d.height; y++) {
      for (let x = 0; x < d.width; x++) {
        const steps = depth[y * d.width + x];
        if (steps > 0) {
          const n = this.hash(x, y, 3), k = this.hash(x, y, 55);
          if (steps > 1 && n < 0.46 + steps * 0.047) continue;
          const overFire = hot.some(r => x >= r.x0 - 5 && x <= r.x1 + 5 && y >= r.y0 - 5 && y <= r.y1 + 5);
          const top = Math.max(-5.6, 1.24 - steps * 1.23 + k * 1.76 - (overFire ? 1.21 : 0));
          const w = 1.07 + 0.9 * n;
          this.put('ledge', x + 0.5, top, y + 0.5, k * 5, w, 2.75 + n, w * 0.91, 1.65 + k);
          if (steps === 1 && !overFire) this.put('ledge', x + 0.5, top - 0.66, y + 0.5, n * 5, 2.51, 3.4, 2.14, 1.5 + n);
          continue;
        }
        const h = heightOf(d, x, y);
        if (!h || d.barriers.some(b => b.kind === 'cracked' && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)) continue;
        const south = isFloor(d, x, y + 1);
        const n = this.hash(x, y, d.seed), k = this.hash(x, y, 51);
        // Stagger the fracture line; taper the colonnade towards the cutaway in front of the player.
        const tall = h * (0.94 + 0.45 * k);
        this.put('basalt', x + 0.4 + 0.2 * n, 0, y + 0.5, n * 6, 0.87 + k * 0.53, tall, 0.94 + n * 0.34, 0.75 + n * 0.56);
        if (south && n > 0.28) this.put('basalt', x + 0.24, 0, y + 0.88, k * 6, 0.54, tall * (0.64 + n * 0.46), 0.49);
      }
    }
    for (const { r, zone } of districts) {
      this.arches(d, r);
      for (let y = r.y0; y <= r.y1 + 1; y++) tints.fill(zone, y * stride + r.x0, y * stride + r.x1 + 2);
      if (zone === 'cavern') this.crystals(d, r, lamps);
      else {
        const foundry = zone === 'foundry';
        this.headstock(d, r, lamps, foundry);
        for (const p of d.props) {
          if (p.kind !== 'pillar' || p.x < r.x0 || p.x >= r.x1 + 1 || p.y < r.y0 || p.y >= r.y1 + 1) continue;
          this.put(foundry ? 'obelisk' : 'trestle', p.x, 0, p.y);
          if (foundry) lamps.push({ x: p.x, y: p.y + 0.66, h: 1.36, colour: [3, 0.59, 0.14], reach: 3.4 });
        }
      }
    }
    for (const p of d.props) {
      if (!p.solids.length || p.kind === 'barrel' || p.kind === 'crate' || !isFloor(d, Math.floor(p.x), Math.floor(p.y))) continue;
      for (const s of p.solids) this.contacts.put(p.x + s.dx, p.y + s.dy, s.r * 2.3, s.r * 2.08, 0.65);
    }
    const machines = (d as Partial<DepthsDungeon>).machinery ?? [];
    for (let y = 1; y < d.height - 1; y++) for (let x = 1; x < d.width - 1; x++) {
      if (!isFloor(d, x, y) || tileAt(d, x, y) === Tile.Water) continue;
      const near = !isFloor(d, x - 1, y) || !isFloor(d, x + 1, y) || !isFloor(d, x, y - 1) || !isFloor(d, x, y + 1);
      const n = this.hash(x, y, 83);
      if (n > (near ? 0.68 : 0.11)) continue;
      if (machines.some(m => x >= m.x0 - 1 && x <= m.x1 + 1 && y >= m.y0 - 1 && y <= m.y1 + 1)) continue;
      if (d.traps.some(t => x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1)) continue;
      const k = this.hash(x, y, 37);
      this.put('scree', x + 0.22 + k * 0.56, 0, y + 0.22 + n * 0.79, n * 77, (near ? 1.22 : 0.69) * (0.48 + k));
    }
    this.contacts.bake();
    // Ground is newly built for every reveal; all quads sharing a corner get the same tint.
    for (const mesh of ground.children as THREE.Mesh[]) {
      if (mesh.name === 'water' || mesh.name === 'cap') continue;
      const pos = mesh.geometry.getAttribute('position'), rgb = mesh.geometry.getAttribute('color');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const [red, green, blue] = ore[tints[z * stride + x] ?? 'mine'];
        const k = rgb.getX(i) * (0.87 + 0.27 * this.hash(x, z, 46));
        rgb.setXYZ(i, k * red, k * green, k * blue);
      }
    }
    this.heat.build(d, hot, this.vents);
  }

  update(v: View) { this.crowd.show(v); }
  dispose() {
    this.group.removeFromParent();
    this.crowd.dispose();
    this.heat.clear();
    this.contacts.dispose();
    for (const g of this.shapes.values()) g.dispose();
    this.material.dispose();
  }
}