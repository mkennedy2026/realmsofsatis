/** Shoulder-only fabric of the keep. All masonry, mouldings and growth in a block share a draw. */
import * as T from 'three';
import { type Dungeon, isFloor } from '../../sim/dungeon/types';
import { CEILING_HIGH, CEILING_LOW, THRONE_ROOF_SCALE, inThroneRoof, throneRoomOf } from '../camera/ceiling';
import type { Flame } from './flames';
import type { Skin } from './load';
import { hash, upright, type Kit } from './level';
import { lit } from './shade';
import { coronas, type Crown } from './castleIron';

const BAY = 8;

/** A conservative sight test for whole chunks and crowns. Narrow the cone to
 * the first and last open tile on each intervening row. Only reject a block
 * when no straight line to any part of its bounds can pass through the walls. */
function behindWall(d: Dungeon, eye: T.Vector3, x: number, z: number, w: number, h: number): boolean {
  const alongX = Math.abs(x - eye.x) - w > Math.abs(z - eye.z) - h;
  const origin = alongX ? eye.x : eye.z, side = alongX ? eye.z : eye.x;
  const delta = (alongX ? x : z) - origin, dir = Math.sign(delta);
  const near = Math.abs(delta) - (alongX ? w : h), far = Math.abs(delta) + (alongX ? w : h);
  if (near < 2) return false;
  const offset = (alongX ? z : x) - side;
  const a = offset - (alongX ? h : w), b = offset + (alongX ? h : w);
  let low = Math.min(a / near, a / far), high = Math.max(b / near, b / far);
  for (let i = Math.floor(origin) + dir; Math.abs(i + 0.5 - origin) < near; i += dir) {
    const distance = Math.abs(i + 0.5 - origin);
    let lo = Math.floor(side + low * distance - 0.001), hi = Math.floor(side + high * distance + 0.001);
    while (lo <= hi && !(alongX ? isFloor(d, i, lo) : isFloor(d, lo, i))) lo++;
    if (lo > hi) return true;
    while (hi > lo && !(alongX ? isFloor(d, i, hi) : isFloor(d, hi, i))) hi--;
    low = Math.max(low, (lo - side) / distance);
    high = Math.min(high, (hi + 1 - side) / distance);
  }
  return false;
}

const span = (v: number) => Math.abs(v - BAY * Math.round(v / BAY));
// Groin vault: the union of two segmental barrel vaults. Their intersection
// falls on tile diagonals; split the roof along those lines, never across them.
function rise(x: number, z: number): number {
  const d = Math.min(span(x), span(z)) / (BAY / 2);
  return CEILING_HIGH - (CEILING_HIGH - CEILING_LOW) * d * d;
}

type Point = [number, number, number, number, number];
class Block {
  at: number[] = [];
  uv: number[] = [];
  tint: number[] = [];
  index: number[] = [];
  quad(a: Point, b: Point, c: Point, d: Point, light = 1, green = 1, blue = 1) {
    const i = this.at.length / 3;
    for (const [x, y, z, u, v] of [a, b, c, d]) {
      this.at.push(x, y, z);
      this.uv.push(u, v);
      this.tint.push(light, light * green, light * blue);
    }
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  geometry(sites: Crown[]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.at, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.tint, 3));
    // Bake the crown's reach, not a point light per fixture. Interpolate the
    // offset, rather than brightness, to preserve the round pool across facets.
    const offset = new Float32Array(this.at.length).fill(20);
    for (let i = 0; i < this.at.length; i += 12) {
      for (const site of sites) {
        const x = (this.at[i] + this.at[i + 6]) / 2 - site.x, z = (this.at[i + 2] + this.at[i + 8]) / 2 - site.z;
        if (Math.abs(x) >= 4 || Math.abs(z) >= 4) continue;
        for (let j = i; j < i + 12; j += 3) {
          offset[j] = this.at[j] - site.x;
          offset[j + 1] = this.at[j + 1] - 5.25 * site.scale;
          offset[j + 2] = this.at[j + 2] - site.z;
        }
        break;
      }
    }
    g.setAttribute('lampOffset', new T.BufferAttribute(offset, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

function limestone(stone: Skin, earth: T.Texture) {
  return lit(new T.MeshStandardMaterial({
    map: stone.map, normalMap: stone.normalMap, roughnessMap: stone.detail,
    color: new T.Color(1.4, 1.46, 1.49), vertexColors: true, side: T.DoubleSide
  }), {
    key: 'vault', off: 0.26, uniforms: { weather: { value: earth } },
    vertex: s => s.replace('#include <common>', '#include <common>\nattribute vec3 lampOffset; varying vec3 toLamp;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\ntoLamp = lampOffset;'),
    fragment: s => s.replace('#include <common>', '#include <common>\nuniform sampler2D weather; varying vec3 toLamp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 seep = vAt.xz + vec2(.05, .12) * vAt.y;
        float wet = texture2D(weather, seep * .21).r;
        float grain = texture2D(weather, vMapUv * 2.7).g;
        float leak = .34 + .21 * sin(dot(seep, vec2(2.17, .67)) + 10. * wet) + .21 * sin(dot(seep, vec2(.43, 2.68)) + 6. * grain);
        float moss = smoothstep(.51, .79, leak * .7 + min(.5, wet * 2.8 + grain * 1.8));
        diffuseColor.rgb *= mix(vec3(1.), vec3(.24, .38, .12), moss) * (.75 + min(.6, grain * 4.));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= mix(1., .52, moss);')
      .replace('#include <emissivemap_fragment>', `
        float falloff = max(0., 1. - length(toLamp) * .25);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(2.6, .96, .22) * falloff * falloff * waver(vAt.xz);`),
  });
}

/** Carved roll and two chamfers running along a diagonal seam. */
function rib(out: Block, a: Point, b: Point) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const section = [[-0.18, -0.08], [-0.16, 0.12], [-0.08, 0.16], [-0.057, 0.225], [0.057, 0.225], [0.08, 0.16], [0.16, 0.12], [0.18, -0.08]];
  function at(p: Point, i: number): Point {
    const [w, drop] = section[i];
    return [p[0] - dz * w, p[1] - drop, p[2] + dx * w, p[0] * 0.36, i * 0.042];
  }
  for (let j = 0; j < section.length - 1; j++) out.quad(at(a, j), at(a, j + 1), at(b, j + 1), at(b, j), [0.55, 1.3, 0.74, 1.6, 0.74, 1.3, 0.55][j]);
}

/** Arched blind arcades in relief along straight runs of wall. */
function arcade(out: Block, x: number, z: number, dx: number, dz: number, length: number, scale: number) {
  const bays = Math.max(1, Math.round(length / 4.8)), width = length / bays;
  const spring = 2.63 * scale, radius = width / 2 - 0.23;
  const p = (s: number, y: number, depth: number, u: number, v: number): Point =>
    [x + s * dz - dx * depth, y, z + s * dx - dz * depth, u, v];
  for (let k = 0; k < bays; k++) {
    const middle = (k + 0.5) * width;
    const point = (i: number, w: number, depth: number): Point => {
      const a = Math.PI * i / 16;
      return p(middle + (radius + w) * Math.cos(a), spring + (2.06 * scale + w) * Math.sin(a), depth, i / 12, w * 0.5 + depth * 0.3);
    };
    const profile = [[-0.14, 0], [-0.14, 0.13], [-0.08, 0.19], [0.12, 0.19], [0.19, 0.12], [0.19, 0]];
    for (let i = 0; i < 16; i++) {
      const at = (t: number, j: number) => point(t, profile[j][0], profile[j][1]);
      for (let j = 0; j < profile.length - 1; j++) out.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [0.5, 1.48, 1.08, 1.5, 0.6][j]);
    }
    for (const s of [middle - radius, middle + radius]) {
      // Height, projection, half-width and face tone of the plinth, pier and capital.
      const pier = [
        [-0.08, 0.22, 0.21, 1], [0.21, 0.22, 0.21, 0.86], [0.27, 0.16, 0.17, 1.55],
        [spring - 0.24, 0.16, 0.17, 1.18], [spring - 0.17, 0.19, 0.20, 0.72],
        [spring - 0.11, 0.19, 0.20, 1.32], [spring - 0.07, 0.22, 0.21, 0.72], [spring, 0.22, 0.21, 1.5],
      ];
      const q = (j: number, side: number, back = false) => {
        const [h, depth, half] = pier[j], d = back ? 0 : depth;
        return p(s + side * half, h, d, (s + side * (half + depth - d)) / 5.6, (h - d * 0.25) / 3.4);
      };
      for (let i = 1; i < pier.length; i++) {
        out.quad(q(i - 1, -1), q(i - 1, 1), q(i, 1), q(i, -1), pier[i][3]);
        for (const sign of [-1, 1]) {
          out.quad(q(i - 1, sign, true), q(i - 1, sign), q(i, sign), q(i, sign, true), 0.72);
        }
      }
      const top = pier.length - 1;
      out.quad(q(top, -1), q(top, 1), q(top, 1, true), q(top, -1, true), 1.3);
    }
  }
}

/** Tapered rootlets, and fine scallops of silk spun between stone and root. */
function growth(out: Block, x: number, z: number, top: number, scale: number, dx: number, dz: number) {
  const rand = (n: number) => hash(x, z, n);
  const length = top - 4.83 * scale;
  const at = (s: number, h: number, d: number): Point => [x + dz * s - dx * d, top - h, z + dx * s - dz * d, s, h];
  for (let j = 0; j < 7; j++) {
    const root = (i: number, side: number) => {
      const t = i / 6;
      return at((j - 3) * 0.082 + 0.09 * rand(i + j) + side * 0.037 * (1 - t), length * t * (0.3 + 0.7 * rand(j)) - 0.21 * (1 - t), 0.15 + 0.3 * rand(j + 22) + 0.04 * Math.sin(i));
    };
    for (let i = 0; i < 6; i++) out.quad(root(i, -1), root(i, 1), root(i + 1, 1), root(i + 1, -1), 0.28 + rand(j) * 0.38, 1.3, 0.32);
  }
  if (rand(19) < 0.5) return;
  const thread = (a: Point, b: Point) => {
    const shift = ([x, y, z, u, v]: Point): Point => [x - dx * 0.006, y - 0.006, z - dz * 0.006, u + 0.01, v];
    out.quad(a, b, shift(b), shift(a), 3.8);
  };
  const silk = (i: number, t: number, sag = 0) => at(0, length * (t * Math.sin(i * Math.PI / 12) + sag) - 0.15, t * Math.cos(i * Math.PI / 12));
  for (let i = 0; i < 6; i++) {
    thread(silk(i, 0), silk(i, 0.94));
    for (let j = 1; j < 6; j++) {
      const t = j * 0.15, mid = silk(i + 0.5, t, 0.045);
      thread(silk(i, t), mid);
      thread(mid, silk(i + 1, t));
    }
  }
}

/** Recessed joints and chamfered voussoirs over the two great doors. */
function portal(out: Block, left: number, right: number, z: number) {
  const half = (right - left) / 2;
  const profile = [[0.19, 0.32], [0.19, 0.07], [0.13, 0], [-0.13, 0], [-0.19, 0.07], [-0.19, 0.32]];
  for (let i = 0; i < 15; i++) {
    const point = (n: number, depth: number, h: number): Point => {
      const t = n / 7.5 - 1;
      return [left + (1 + t) * half, 4.82 + 0.43 * (1 - t * t) + h, z + depth, n / 15, (h + depth) * 0.35];
    };
    const at = (n: number, j: number) => point(n, profile[j][0], profile[j][1]);
    for (let j = 0; j < profile.length - 1; j++) {
      const tone = [1.2, 1.7, 0.78, 1.7, 1.2][j] * (0.78 + 0.4 * hash(left, z, i));
      out.quad(at(i, j), at(i + 0.96, j), at(i + 0.96, j + 1), at(i, j + 1), tone);
      out.quad(at(i + 0.96, j), at(i + 1, j), at(i + 1, j + 1), at(i + 0.96, j + 1), 0.21);
    }
    for (const sign of [-1, 1]) {
      const face = (n: number, h: number) => point(n, sign * 0.14, h);
      out.quad(face(i, 0.25), face(i + 1, 0.25), face(i + 1, 1), face(i, 1), 0.74);
    }
  }
}

/** Continue authored pillar stumps, without putting any new pillars on playable ground. */
function shaft(out: Block, x: number, z: number, top: number) {
  const profile = [[2.25, 0.37], [2.38, 0.37], [2.42, 0.32], [top - 0.67, 0.32], [top - 0.54, 0.4], [top - 0.45, 0.5], [top + 0.26, 0.5]];
  const at = (i: number, j: number): Point => {
    const a = Math.PI * i / 6, [h, r] = profile[j];
    return [x + r * Math.cos(a), h, z + r * Math.sin(a), i / 24, h / 3.4];
  };
  for (let i = 0; i < 12; i++) for (let j = 1; j < profile.length; j++) {
    out.quad(at(i, j - 1), at(i + 1, j - 1), at(i + 1, j), at(i, j), j === 2 || j === 5 ? 1.5 : 0.95);
  }
}

const chunk = (x: number, z: number) => Math.floor(x / 12) + 4096 * Math.floor(z / 12);

export class Castle {
  readonly group = new T.Group();
  readonly candles: Flame[] = [];
  private readonly iron: T.InstancedMesh;
  private readonly stone: T.MeshStandardMaterial;
  private readonly sites: Crown[] = [];
  private readonly masonry: T.Mesh[] = [];

  private readonly banners?: T.InstancedMesh;
  constructor(readonly visible: Dungeon, skin: Skin, earth: T.Texture, kit?: Kit) {
    const d = visible, hall = throneRoomOf(d), court = d.rooms[0];
    const blocks = new Map<number, Block>();
    const scaleAt = (x: number, z: number) => inThroneRoof(hall, x, z) ? THRONE_ROOF_SCALE : 1;
    // Centre the first pair of vaults over the two halves of the gate court.
    const ox = court.x0 + 4, oz = court.y0 + 4;
    const at = (x: number, z: number, scale: number): Point => [x, rise(x - ox, z - oz) * scale, z, x / 4.6, z / 3.3];
    const border = (x: number, z: number, dx: number, dz: number) => isFloor(d, x, z) && !isFloor(d, x + dx, z + dz);
    for (let z = 0; z < d.height; z++) for (let x = 0; x < d.width; x++) {
      if (!isFloor(d, x, z)) continue;
      const key = chunk(x, z);
      let out = blocks.get(key);
      if (!out) blocks.set(key, out = new Block());
      const scale = scaleAt(x, z);
      const a = at(x, z, scale), b = at(x + 1, z, scale), c = at(x + 1, z + 1, scale), e = at(x, z + 1, scale);
      const u = span(x + 0.5 - ox), v = span(z + 0.5 - oz);
      const reverse = u === v && a[1] === c[1];
      if (reverse) out.quad(b, c, e, a);
      else out.quad(a, b, c, e);
      if (u === v) rib(out, reverse ? b : a, reverse ? e : c);
      if (!span(x - ox) && !span(z - oz) && [-2, 1].every(i => [-2, 1].every(j => isFloor(d, x + i, z + j) && scaleAt(x + i, z + j) === scale))) {
        const obstructed = d.props.some(p => p.kind === 'pillar' && Math.hypot(p.x - x, p.y - z) < 1.5);
        if (!obstructed) this.sites.push({ x, z, scale });
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz, step = isFloor(d, nx, nz);
        if (step && scale <= scaleAt(nx, nz)) continue;
        const x0 = x + (1 + dx - dz) / 2, z0 = z + (1 + dz - dx) / 2;
        const wall = (i: number, upper: boolean): Point => {
          const px = x0 + dz * i, pz = z0 + dx * i;
          const h = upper || step ? at(px, pz, upper ? scale : 1)[1] : -0.08;
          return [px, h, pz, (dx ? pz : px) / 5.6, h / 3.4];
        };
        out.quad(wall(0, false), wall(1, false), wall(1, true), wall(0, true));
        if (step) continue;
        if (!border(x - dz, z - dx, dx, dz) || scaleAt(x - dz, z - dx) !== scale) {
          let len = 1;
          while (border(x + len * dz, z + len * dx, dx, dz) && scaleAt(x + len * dz, z + len * dx) === scale) len++;
          if (len >= 3) arcade(out, x0, z0, dx, dz, len, scale);
        }
        if (hash(x, z, 7) > 0.91) growth(out, x0 + dz / 2, z0 + dx / 2, (wall(0, true)[1] + wall(1, true)[1]) / 2, scale, dx, dz);
      }
    }
    // Wall hardware was authored for projecting stones. Bed its plates and
    // banner rods on small dressed blocks instead of leaving daylight behind.
    const mount = (x: number, z: number, h: number, w: number, half: number, depth: number) => {
      const out = blocks.get(chunk(x, z));
      if (!out || !border(Math.floor(x), z, 0, -1)) return;
      const corner = (i: number, front: boolean): Point => {
        const bevel = front ? 0.018 : 0;
        const u = (i === 0 || i === 3 ? -1 : 1) * (w - bevel);
        const v = (i < 2 ? -1 : 1) * (half - bevel);
        return [x + u, h + v, z + (front ? depth : 0), (x + u) / 5.6, (h + v) / 3.4];
      };
      out.quad(corner(0, true), corner(1, true), corner(2, true), corner(3, true), 1.14);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        out.quad(corner(i, false), corner(j, false), corner(j, true), corner(i, true), 0.72);
      }
    };
    for (const l of d.lights) if (l.kind === 'torch') mount(l.x, Math.floor(l.y), 1.22, 0.12, 0.22, 0.058);
    for (const p of d.props) {
      if (p.kind === 'chains') mount(p.x, Math.round(p.y), 1.55, 0.32, 0.10, 0.075);
      if (p.kind === 'banner') for (const side of [-1, 1]) mount(p.x + side * 0.42, Math.round(p.y), 1.76, 0.08, 0.09, 0.125);
    }
    // Door arches sit inside the corridor at the two ends of the campaign.
    // The spandrels extend into the vault, even at a change of roof height.
    for (const room of [court, hall]) {
      if (!room) continue;
      const dir = room === hall ? 1 : -1, row = dir === 1 ? room.y1 + 1 : room.y0 - 1;
      let x = room.x0;
      while (x <= room.x1 && !isFloor(d, x, row)) x++;
      let end = x;
      while (isFloor(d, end, row)) end++;
      if (end - x < 2) continue;
      const block = blocks.get(chunk(x, row));
      if (block) portal(block, x, end, row + 0.5 + dir);
    }
    for (const p of d.props) {
      if (p.kind !== 'pillar' || !isFloor(d, Math.floor(p.x), Math.floor(p.y))) continue;
      const block = blocks.get(chunk(p.x, p.y));
      if (block) shaft(block, p.x, p.y, at(p.x, p.y, scaleAt(p.x, p.y))[1]);
    }
    if (hall && kit) {
      const banners = new T.InstancedMesh(upright(kit.sheets.hall, 'banner0'), kit.stuff.hall, 4);
      const cx = (hall.x0 + hall.x1 + 1) / 2;
      for (const [i, offset] of [-10, -3, 3, 10].entries()) {
        banners.setMatrixAt(i, new T.Matrix4().makeScale(1.9, 2, 1).setPosition(cx + offset, 1.54, hall.y0 + 0.18));
        for (const side of [-1, 1]) mount(cx + offset + side * 0.42 * 1.9, hall.y0, 5.06, 0.12, 0.14, 0.25);
      }
      this.banners = banners;
      this.group.add(banners);
    }
    this.stone = limestone(skin, earth);
    for (const block of blocks.values()) {
      const mesh = new T.Mesh(block.geometry(this.sites), this.stone);
      mesh.geometry.computeBoundingBox();
      mesh.name = 'vault';
      this.group.add(mesh);
      this.masonry.push(mesh);
    }
    this.iron = coronas(this.sites, earth, this.candles);
    this.group.add(this.iron);
  }

  private readonly frustum = new T.Frustum();
  private readonly transform = new T.Matrix4();
  private readonly bounds = new T.Sphere(new T.Vector3(), 1.5);

  /** Restrict the shared flame budget and the detailed links to visible crowns. */
  update(camera: T.Camera, flames: Flame[]) {
    const m = this.transform;
    this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const child of this.masonry) {
      const box = child.geometry.boundingBox!;
      const { min, max } = box;
      child.visible = this.frustum.intersectsBox(box) && !behindWall(this.visible, camera.position,
        (min.x + max.x) / 2, (min.z + max.z) / 2, (max.x - min.x) / 2, (max.z - min.z) / 2);
    }
    this.iron.count = 0;
    this.sites.forEach(({ x, z, scale }, i) => {
      this.bounds.center.set(x, 5.25 * scale, z);
      if (!this.frustum.intersectsSphere(this.bounds) || behindWall(this.visible, camera.position, x, z, 1, 1)) return;
      this.iron.setMatrixAt(this.iron.count++, m.makeScale(scale, scale, scale).setPosition(x, 0, z));
      if (camera.position.distanceToSquared(this.bounds.center) < 24 * 24) {
        for (let j = 0; j < 8; j++) flames.push(this.candles[i * 8 + j]);
      }
    });
    this.iron.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.banners?.dispose(); // shared kit owns the geometry and material
    for (const child of this.masonry) child.geometry.dispose();
    this.iron.geometry.dispose();
    this.stone.dispose();
    this.iron.dispose();
    (this.iron.material as T.Material).dispose();
  }
}
