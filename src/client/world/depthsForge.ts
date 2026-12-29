/** A small foundry for the Depths. Each pattern is baked once, including its metal, wear and heat,
 * then placed as one instanced draw, not a draw per tooth, bolt, or facet. Local +Z faces the room. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const copper = 0xd47740, brass = 0xf4b863, patina = 0x448078, iron = 0x414052;
const coal = 0x211f2d, oak = 0x865137, cut = 0xae744b;

class Pattern {
  private pieces: THREE.BufferGeometry[] = [];
  private piece(g: THREE.BufferGeometry, dye: number, glow = 0) {
    const metal = [copper, brass, patina, iron].includes(dye);
    const count = g.getAttribute('position').count;
    const colour = new THREE.Color(dye);
    const colours = new Float32Array(count * 3), finish = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colour.toArray(colours, 3 * i);
      finish.set([metal ? 0.64 : 0.02, metal ? 0.36 : 0.82, glow], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    g.setAttribute('finish', new THREE.BufferAttribute(finish, 3));
    g.deleteAttribute('uv');
    this.pieces.push(g);
    return g;
  }
  box(dye: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, glow = 0) {
    const edge = Math.min(w, h, d);
    const g = edge > 0.13 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(0.054, edge * 0.19)) : new THREE.BoxGeometry(w, h, d);
    if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
    return this.piece(g.rotateZ(roll).translate(x, y, z), dye, glow);
  }
  drum(dye: number, x: number, y: number, z: number, r: number, d: number, glow = 0) {
    this.piece(new THREE.CylinderGeometry(r, r, d, 12).rotateX(Math.PI / 2).translate(x, y, z), dye, glow);
  }
  tube(dye: number, radius: number, points: [number, number, number][], glow = 0) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    return this.piece(new THREE.TubeGeometry(path, points.length * 3, radius, 8, false), dye, glow);
  }
  pipe(dye: number, x: number, y: number, z: number, r: number, h: number, glow = 0) {
    return this.piece(new THREE.CylinderGeometry(r, r, h, 16).translate(x, y, z), dye, glow);
  }
  ring(dye: number, x: number, y: number, z: number, r: number, tube: number, glow = 0) {
    return this.piece(new THREE.TorusGeometry(r, tube, 6, 24).translate(x, y, z), dye, glow);
  }
  /** Broken prism grown through a series of rings. Split vertices give the facets hard edges. */
  prism(dye: number, sides: number, rings: [height: number, radius: number, offset: number][], glow = 0) {
    const positions: number[] = [];
    for (const [j, [h, radius, shift]] of rings.entries()) {
      for (let i = 0; i < sides; i++) {
        const a = TAU * i / sides;
        const r = radius * (1 + 0.09 * Math.sin(i * 17 + j));
        positions.push(shift + Math.cos(a) * r, h + radius * 0.12 * Math.sin(i * 13 + j), Math.sin(a) * r);
      }
    }
    const p = new THREE.Float32BufferAttribute(positions, 3);
    const g = new THREE.BufferGeometry();
    const indices: number[] = [];
    for (let i = 0; i < sides; i++) {
      for (let j = 0; j < rings.length - 1; j++) {
        const a = j * sides + i, b = j * sides + (i + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
      const top = (rings.length - 1) * sides;
      if (i > 0 && i < sides - 1) indices.push(top, top + i + 1, top + i);
    }
    g.setAttribute('position', p);
    g.setIndex(indices);
    const solid = this.piece(g.toNonIndexed(), dye, glow);
    solid.computeVertexNormals();
    solid.setIndex(Array.from({ length: indices.length }, (_, i) => i));
    const color = solid.getAttribute('color');
    for (let i = 0; i < color.count; i++) {
      const k = Math.max(0.16, 0.45 + 0.6 * solid.getAttribute('position').getY(i)) * (1 + 0.17 * Math.sin(Math.floor(i / 3) * 7));
      color.setXYZ(i, k * color.getX(i), k * color.getY(i), k * color.getZ(i));
    }
    return solid;
  }
  mount(g: THREE.BufferGeometry) { this.pieces.push(g); }
  bake(name: string) {
    const g = mergeGeometries(this.pieces);
    g.name = name;
    if (name === 'ledge') {
      const finish = g.getAttribute('finish');
      for (let i = 0; i < finish.count; i++) finish.setY(i, 0.98);
    }
    if (name === 'windlass') {
      const finish = g.getAttribute('finish');
      for (let i = 0; i < finish.count; i++) finish.setZ(i, -1);
    }
    return g;
  }
}

/** The seam's heart. A double-terminated sapphire nested in a crescent of cleaved amethyst. */
function heart(p: Pattern) {
  for (let i = -10; i <= 10; i++) {
    const a = i * 0.224, w = 1.2 + Math.sin(i * 77) * 0.32;
    const x = 1.37 * Math.sin(a), h = 1.94 - 1.3 * Math.cos(a);
    p.prism(0x474867, 7, [[-0.61, 0.19, 0], [-0.31, 0.34, 0], [0.17, 0.28, 0.06], [0.38, 0.19, 0.03]])
      .scale(1.25, w, 1.3).rotateZ(a).translate(x, h, -0.04);
    p.prism(i % 3 === 0 ? 0x61cbff : 0x9264eb, 5, [[-0.09, 0.135, 0], [0.32, 0.14, 0.02], [0.65, 0.004, -0.025]], 1.14)
      .scale(1, w, 1).rotateZ(a + 0.18).translate(x, h, 0.27);
  }
  // A broken, gilded armillary cage, the remnants of an attempt to contain it.
  p.ring(patina, 0, 1.93, 0.31, 1.16, 0.073);
  p.ring(0x63ffee, 0, 1.93, 0.37, 1.15, 0.017, 1.58);
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12;
    p.box(brass, 1.16 * Math.cos(a), 1.93 + 1.16 * Math.sin(a), 0.39, 0.16, 0.1, 0.08, a);
  }
  const gem = p.prism(0x3376ff, 7, [[-1, 0.004, 0], [-0.51, 0.42, 0.01], [0.41, 0.53, 0.01], [1.16, 0.004, 0]], 1.27);
  const col = gem.getAttribute('color'), pos = gem.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i), flash = 0.2 + 0.8 * Math.sin(13 * Math.floor(i / 6));
    col.setXYZ(i, 0.075 + Math.max(0, -h) * 0.35, 0.13 + (h + 1) * (0.25 + 0.23 * flash), 0.67 + 0.48 * flash);
  }
  gem.rotateY(0.35).translate(0, 1.9, 0.42);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      p.prism(i === 1 ? 0x654bcc : 0x4dcbe4, 5, [[0, 0.18, 0], [0.74, 0.13, 0], [1, 0.01, 0]], 0.78)
        .scale(1, 1.6 - i * 0.46, 1).rotateZ(-s * (0.41 + i * 0.36)).translate(s * (1.45 + i * 0.16), 0.01, 0.12);
    }
  }
}

/** Refractory pot, riveted lip, oxidised feed pipes, caged pour and pressure wheels. */
function crucible(p: Pattern) {
  p.pipe(iron, 0, 2.72, -0.26, 1.03, 0.92);
  for (const y of [2.35, 2.62, 3.1, 3.26]) p.pipe(y === 2.62 ? patina : copper, 0, y, -0.26, 1.11, 0.105);
  p.pipe(0xff4c09, 0, 3.33, -0.26, 0.99, 0.037, 9);
  p.ring(0xffb025, 0, 0, 0, 0.9, 0.018, 3.8).rotateX(Math.PI / 2).translate(0, 3.36, -0.26);
  for (let i = 0; i < 19; i++) {
    const a = i * Math.PI / 18;
    p.drum(brass, 1.082 * Math.cos(a), 3.1, 1.082 * Math.sin(a) - 0.24, 0.03, 0.06);
  }
  for (const s of [-1, 1]) {
    p.tube(copper, 0.115, [[s * 1.3, 2.1, 0.18], [s * 1.36, 3.46, 0.18], [s * 1.6, 3.85, 0.13],
      [s * 1.95, 3.8, -0.14], [s * 2.25, 3.3, -0.19], [s * 2.75, 3.14, -0.2], [s * 3.23, 3.08, -0.32], [s * 3.42, 2.2, -0.36]]);
    p.tube(patina, 0.067, [[s * 0.84, 2.83, 0.21], [s * 1.1, 3.58, 0.21], [s * 1.46, 3.97, 0.12], [s * 2.14, 4.01, -0.16], [s * 2.42, 2.23, -0.47]]);
    p.ring(copper, s * 1.32, 1.55, 0.48, 0.32, 0.049);
    for (let i = 0; i < 3; i++) p.box(brass, s * 1.32, 1.55, 0.48, 0.59, 0.038, 0.05, i * Math.PI / 3);
    p.drum(patina, s * 1.32, 1.55, 0.47, 0.099, 0.16);
    for (let i = 0; i < 3; i++) p.pipe(brass, s * 1.332, 3.16 + i * 0.11, 0.18, 0.154, 0.043);
    p.box(iron, s * 0.31, 2.73, 0.84, 0.1, 0.83, 0.22);
  }
  p.box(ember, 0, 2.77, 0.805, 0.48, 0.87, 0.078, 0, 2.61);
  for (const h of [2.45, 2.66, 2.87, 3.08]) p.box(iron, 0, h, 0.86, 0.59, 0.049, 0.058);
}

/** Small broken chips and copper flakes. No large silhouettes on navigable ground. */
function scree(p: Pattern) {
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, r = 0.085 + i * 0.041, w = 0.046 + 0.083 * Math.cos(i * 19) ** 2;
    p.prism(i % 5 ? i % 3 ? 0x706776 : 0x494350 : copper, 5, [[0, 0.8, 0], [0.58, 0.47, 0.16]])
      .scale(w, w * 0.68, w * 0.73).rotateY(i).translate(r * Math.cos(a), 0.007, r * Math.sin(a));
  }
}

function ledge(p: Pattern) {
  // A tilted flake with an undercut bottom. Stack broken slabs instead of building a vertical skirt.
  p.prism(0x37425b, 9, [[-0.83, 0.37, -0.08], [-0.27, 0.66, -0.03], [-0.04, 0.62, 0.06], [0.035, 0.48, 0.1]])
    .rotateZ(0.09).scale(1.22, 1, 0.9);
}

function basalt(p: Pattern) {
  p.prism(0x514d61, 7, [[-0.12, 0.62, 0], [0.19, 0.61, 0.02], [0.66, 0.56, -0.07], [0.91, 0.54, -0.05], [1, 0.41, -0.08]]);
}

function pithead(p: Pattern) {
  // One draw including the wheel. Its negative emissive attribute selects rotation around the axle.
  p.mount(forge('windlass').translate(0, 1.43, 0.27));
  for (const s of [-1, 1]) {
    p.box(oak, s * 1.26, 1.35, 0, 0.27, 2.7, 0.36, -s * 0.055);
    p.box(cut, s * 0.93, 2.08, 0.06, 0.18, 1.08, 0.24, s * 0.82);
    for (const h of [0.2, 0.52, 2.36]) {
      const x = s * (1.19 + h * 0.055);
      p.box(iron, x, h, 0, 0.31, 0.15, 0.4);
      p.drum(brass, x, h, 0.21, 0.046, 0.04);
    }
    // Winding ropes pass behind the drive wheel.
    p.box(coal, s * 0.67, 1.1, 0.12, 0.058, 2.2, 0.05);
    p.box(copper, s * 1.27, 1.66, 0.24, 0.21, 0.44, 0.21);
    p.box(0xffc660, s * 1.27, 1.66, 0.25, 0.22, 0.3, 0.22, 0, 5);
  }
  p.box(oak, 0, 2.55, 0, 3.16, 0.28, 0.38);
  p.box(cut, 0, 2.71, 0, 3.19, 0.06, 0.42);
  p.box(iron, 0, 1.43, 0, 2.45, 0.27, 0.27);
  p.drum(patina, 0, 1.43, 0.1, 0.48, 0.25);
}

function windlass(p: Pattern) {
  p.ring(copper, 0, 0, 0, 0.79, 0.099);
  p.ring(brass, 0, 0, 0.08, 0.76, 0.023);
  p.ring(patina, 0, 0, 0, 0.56, 0.035);
  for (let i = 0; i < 24; i++) {
    const a = i * TAU / 24;
    p.box(i % 3 === 0 ? brass : copper, 0.9 * Math.cos(a), 0.9 * Math.sin(a), 0, 0.16, 0.12, 0.15, a);
    if (i % 3 === 0) {
      p.box(copper, 0.45 * Math.cos(a), 0.45 * Math.sin(a), 0, 0.63, 0.094, 0.12, a);
      p.drum(brass, 0.79 * Math.cos(a), 0.79 * Math.sin(a), 0.1, 0.045, 0.04);
    }
  }
  p.drum(iron, 0, 0, 0, 0.27, 0.28);
  p.drum(brass, 0, 0, 0.15, 0.19, 0.1);
  p.drum(patina, 0, 0, 0.21, 0.12, 0.09);
}

function track(p: Pattern) {
  for (const s of [-1, 1]) {
    p.box(oak, 0, 0.014, s * 0.25, 1.19, 0.034, 0.15, 0.008 * s);
    p.box(iron, s * 0.4, 0.052, 0, 0.085, 0.065, 1);
    p.box(0x978876, s * 0.4, 0.085, 0, 0.057, 0.008, 1);
    for (const z of [-0.25, 0.25]) p.box(copper, s * 0.49, 0.039, z, 0.075, 0.035, 0.08);
  }
}

/** Splinters share the same root, but grow through each other in different directions. */
function geode(p: Pattern) {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, h = 1.95 - i * 0.17;
    const g = p.prism(i % 3 === 1 ? 0xa37bff : 0x29ddd9, 6,
      [[-0.06, 0.15, 0], [0.2, 0.238, 0], [0.77, 0.208, 0.032], [1, 0.003, 0.11]], 1);
    const pos = g.getAttribute('position'), colour = g.getAttribute('color'), finish = g.getAttribute('finish');
    for (let j = 0; j < pos.count; j++) {
      const t = Math.max(0, pos.getY(j));
      const glint = Math.pow(t, 8);
      colour.setXYZ(j, colour.getX(j) + glint * 0.5, colour.getY(j) * t + glint * 0.55, colour.getZ(j) + 0.18);
      finish.setXYZ(j, 0.18, 0.19, 0.03 + t * t * 1.3 + glint * 1.6);
    }
    g.scale(0.6 + h * 0.3, h, 0.55 + h * 0.3).rotateZ(0.11 + 0.13 * i).translate(-0.04 * i, 0, 0).rotateY(a);
  }
}

const ember = 0xff5714;
function furnace(p: Pattern) {
  // Horseshoe arch over a bank of incandescent firebrick, with a copper flue on each side.
  p.box(coal, 0, 1.14, 0, 2.45, 2.28, 0.42);
  p.drum(ember, 0, 1.13, 0.21, 0.81, 0.08, 3);
  p.box(ember, 0, 0.69, 0.22, 1.61, 1.03, 0.1, 0, 4);
  for (let i = -4; i <= 4; i++) {
    const h = 1.07 + Math.sqrt(0.81 - (i * 0.18) ** 2);
    p.box(iron, i * 0.18, h / 2, 0.31, 0.078, h, 0.075);
  }
  for (const y of [0.23, 0.71, 1.18]) p.box(copper, 0, y, 0.36, 1.65, 0.065, 0.048);
  for (let i = -5; i <= 5; i++) {
    const a = i * Math.PI / 11, x = Math.sin(a), y = Math.cos(a) + 1.11;
    p.box(i % 2 ? iron : 0x6a5360, x, y, 0.26, 0.273, i === 0 ? 0.62 : 0.44, 0.42, -a);
    p.drum(i === 0 ? ember : brass, x, y, 0.48, i === 0 ? 0.093 : 0.046, 0.05, i === 0 ? 3 : 0);
  }
  for (const s of [-1, 1]) {
    p.box(iron, s, 0.59, 0.24, 0.42, 1.18, 0.4);
    p.box(copper, s, 0.61, 0.45, 0.12, 1.09, 0.055);
    const x = s * 1.31;
    for (const [h, r, length, dye] of [[1.53, 0.16, 3.06, copper], [0.32, 0.21, 0.23, iron], [1.49, 0.2, 0.13, patina], [2.64, 0.21, 0.16, brass], [3.04, 0.23, 0.12, iron]]) {
      p.pipe(dye, x, h, 0.18, r, length);
    }
    p.pipe(ember, x, 3.1, 0.18, 0.14, 0.025, 2.5);
  }
  p.box(iron, 0, 0.12, 0.22, 2.57, 0.25, 0.66);
}

function throne(p: Pattern) {
  // A basalt fan in a split sun. The narrow seat follows the collision prop; the crest rises behind it.
  for (let i = 0; i < 3; i++) {
    p.box(iron, 0, i * 0.085 + 0.045, 0, 2.74 - i * 0.42, 0.09, 2.32 - i * 0.39);
    p.box(brass, 0, i * 0.085 + 0.08, 1.16 - i * 0.195, 2.7 - i * 0.42, 0.018, 0.018);
  }
  p.ring(copper, 0, 2.33, -0.73, 1.39, 0.104);
  p.ring(ember, 0, 2.33, -0.7, 1.22, 0.036, 3.6);
  for (let i = -7; i <= 7; i++) {
    const a = i * 0.267;
    p.box(brass, 1.49 * Math.sin(a), 2.33 + 1.49 * Math.cos(a), -0.7, 0.09, i % 2 ? 0.4 : 0.68, 0.11, -a);
  }
  for (let i = -3; i <= 3; i++) {
    const h = 3.8 - Math.abs(i) * 0.46;
    p.prism(iron, 5, [[0, 0.21, 0], [0.86, 0.2, 0], [1, 0.002, 0]]).scale(1, h, 1).rotateZ(-i * 0.079).translate(i * 0.21, 0.23, -0.44);
    p.box(brass, i * 0.278, h * 0.49 + 0.21, -0.24, 0.048, h * 0.88, 0.06, -i * 0.079);
  }
  p.box(0x771b27, 0, 1.43, -0.13, 0.91, 1.62, 0.24);
  p.box(copper, 0, 0.5, 0.1, 1.21, 0.5, 0.94);
  p.box(0x921630, 0, 0.76, 0.19, 1.09, 0.17, 0.87);
  for (const s of [-1, 1]) {
    p.box(iron, s * 0.56, 0.97, 0.13, 0.2, 0.42, 0.89);
    p.box(brass, s * 0.56, 1.2, 0.13, 0.23, 0.083, 0.99);
    p.drum(ember, s * 0.56, 1.02, 0.6, 0.069, 0.08, 2);
  }
  p.box(brass, 0, 2.67, -0.14, 0.57, 0.57, 0.15, Math.PI / 4);
  p.box(ember, 0, 2.67, -0.04, 0.43, 0.43, 0.12, Math.PI / 4, 3.8);
}

/** Gate spans are three metres before scaling. The piers sit outside the opening. */
function arch(p: Pattern) {
  for (let i = -7; i <= 7; i++) {
    const a = i * Math.PI / 15;
    const x = Math.sin(a) * 1.71, y = 1.98 + Math.cos(a) * 1.32;
    p.box(i % 2 ? 0x584b4c : iron, x, y, 0, 0.36, i === 0 ? 0.65 : 0.46, 0.49, -a);
    p.box(copper, x, y, 0.26, 0.345, 0.08, 0.049, -a);
    if (i % 2 === 0) p.drum(brass, x, y, 0.3, 0.045, 0.05);
  }
  p.box(brass, 0, 3.3, 0.33, 0.38, 0.38, 0.09, Math.PI / 4);
  p.box(ember, 0, 3.3, 0.4, 0.24, 0.24, 0.09, Math.PI / 4, 2.4);
  for (const s of [-1, 1]) {
    p.box(iron, s * 1.71, 1.04, 0, 0.41, 2.08, 0.46);
    p.box(copper, s * 1.71, 1.02, 0.23, 0.135, 1.85, 0.09);
    for (const h of [0.21, 1.88]) p.box(brass, s * 1.71, h, 0, 0.48, 0.14, 0.55);
  }
}

function trestle(p: Pattern) {
  for (const s of [-1, 1]) {
    p.box(oak, s * 0.15, 1.28, 0, 0.29, 2.56, 0.56);
    p.box(cut, s * 0.38, 2.08, 0, 0.17, 0.9, 0.34, -s * 0.74);
  }
  p.box(oak, 0, 2.52, 0, 1.59, 0.23, 0.5);
  p.box(cut, 0, 2.65, 0, 1.62, 0.05, 0.51);
  for (const h of [0.15, 0.5, 1.69, 2.28]) {
    p.box(iron, 0, h, 0, 0.65, 0.15, 0.63);
    for (const x of [-0.21, 0.21]) p.drum(copper, x, h, 0.33, 0.047, 0.043);
  }
}

function obelisk(p: Pattern) {
  p.prism(iron, 8, [[0, 0.46, 0], [0.24, 0.39, 0], [0.93, 0.35, 0], [1, 0.32, 0]]).scale(1, 2.49, 1);
  for (let i = 0; i < 8; i++) {
    const x = Math.cos(i * TAU / 8) * 0.37, z = Math.sin(i * TAU / 8) * 0.37;
    p.pipe(copper, x, 1.34, z, 0.044, 1.72);
  }
  for (const h of [0.15, 0.46, 2.14, 2.4]) p.pipe(copper, 0, h, 0, 0.47, 0.13);
  p.pipe(ember, 0, 2.26, 0, 0.41, 0.08, 2.9);
  p.pipe(coal, 0, 2.48, 0, 0.38, 0.055);
  p.box(brass, 0, 1.29, 0.4, 0.46, 0.46, 0.09, Math.PI / 4);
  p.box(ember, 0, 1.29, 0.46, 0.31, 0.31, 0.09, Math.PI / 4, 1.3);
}

/** A hammered sun inlaid in the throne-room paving, beneath all combat marks. */
function seal(p: Pattern) {
  for (const r of [1.79, 2.64, 2.92]) p.ring(copper, 0, 0, 0, r, 0.055).rotateX(Math.PI / 2).scale(1, 0.12, 1);
  for (let i = 0; i < 32; i++) {
    const a = i * TAU / 32;
    p.box(i % 4 ? copper : brass, 0, 0, 2.21, i % 4 ? 0.072 : 0.22, 0.009, i % 2 ? 0.33 : 0.69).rotateY(a);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * TAU / 4;
    p.box(brass, 0, 0, 0.98, 1.96, 0.01, 0.09).rotateY(a);
    p.box(copper, 0, 0, 0.55, 1.1, 0.01, 0.052).rotateY(a);
  }
}

const patterns: Record<string, (p: Pattern) => void> = { basalt, pithead, windlass, track, geode, furnace, throne, trestle, obelisk, arch, seal, ledge, heart, crucible, scree };
export function forge(name: string) {
  const p = new Pattern();
  patterns[name](p);
  return p.bake(name);
}