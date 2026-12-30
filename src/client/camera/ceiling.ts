/**
 * The rock overhead, for the shoulder camera only: a rough roof over every open tile and rock faces
 * from the wall tops up to it. The overhead camera never sees it, so it is kept apart from the level.
 */
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, type Material } from 'three';
import { type Dungeon, type Room, Tile, tileAt } from '../../sim/dungeon/types';
import { heightOf } from '../world/field';

/** The roof hangs between these, in metres. The camera stays below the lower one. */
export const CEILING_LOW = 5.1;
export const CEILING_HIGH = 5.8;
/** The underside of the timber beams, the lowest thing overhead that the camera must duck. */
export const BEAM_LOW = 4.8;
const BEAM_HIGH = 5.16;
export const THRONE_ROOF_SCALE = 7 / 6;
export const throneRoomOf = (d: Dungeon): Room | undefined => d.realm === 'depths' ? d.rooms.find(r => r.role === 'hall') : undefined;
export const inThroneRoof = (r: Room | undefined, x: number, z: number): boolean => !!r && x >= r.x0 && x < r.x1 + 1 && z >= r.y0 && z < r.y1 + 1;
const BEAM_WIDE = 0.34;

const CHUNK = 10;
const CUT = 3;

/** Smooth, repeatable unevenness, the same wherever two pieces share a corner. */
function noise(x: number, y: number, z: number): number {
  return 0.5 + 0.25 * Math.sin(x * 2.17 + z * 1.31 + y * 2.9) + 0.15 * Math.sin(x * 4.7 - z * 3.9 + 1.7) + 0.1 * Math.sin(z * 7.3 + x * 6.1 + y * 5.3);
}
const roofAt = (x: number, z: number): number => CEILING_LOW + (CEILING_HIGH - CEILING_LOW) * noise(x, 0, z);

const open = (d: Dungeon, x: number, y: number): boolean => {
  const t = tileAt(d, x, y);
  return t !== Tile.Void && t !== Tile.Wall && t !== Tile.Forest;
};

type Soup = { at: number[]; uv: number[]; tint?: number[] };
type Point = [number, number, number, number, number];

function quad(out: Soup, a: Point, b: Point, c: Point, e: Point): void {
  for (const [x, y, z, u, v] of [a, b, c, a, c, e]) {
    out.at.push(x, y, z);
    out.uv.push(u, v);
  }
}

function roofTile(out: Soup, x: number, z: number, scale: number): void {
  const p = (i: number, k: number): Point => {
    const px = x + i / CUT, pz = z + k / CUT;
    return [px, roofAt(px, pz) * scale, pz, px * 0.33, pz * 0.33];
  };
  for (let i = 0; i < CUT; i++) for (let k = 0; k < CUT; k++) quad(out, p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1));
}

/** A stone riser over an open doorway; these vertices match both tessellated roof edges. */
function join(out: Soup, x0: number, z0: number, x1: number, z1: number): void {
  const p = (i: number, scale: number): Point => {
    const x = x0 + (x1 - x0) * i / CUT, z = z0 + (z1 - z0) * i / CUT;
    const h = roofAt(x, z) * scale;
    return [x, h, z, (x0 === x1 ? z : x) * 0.33, h * 0.33];
  };
  for (let i = 0; i < CUT; i++) quad(out, p(i, 1), p(i + 1, 1), p(i + 1, THRONE_ROOF_SCALE), p(i, THRONE_ROOF_SCALE));
}

/** One rock face along an edge from (x0, z0) to (x1, z1), bulging back towards (nx, nz), into the rock. */
function face(out: Soup, x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, from: number, scale: number): void {
  const p = (i: number, k: number): Point => {
    const x = x0 + ((x1 - x0) * i) / CUT, z = z0 + ((z1 - z0) * i) / CUT;
    const t = k / CUT;
    const y = from + (roofAt(x, z) * scale - from) * t;
    // nothing at the roof, so that face and roof meet without a crack
    const back = k === CUT ? 0 : 0.34 * noise(x * 1.7, y * 1.9, z * 1.7);
    return [x + nx * back, y, z + nz * back, (nx ? z : x) * 0.33, y * 0.33];
  };
  for (let i = 0; i < CUT; i++) for (let k = 0; k < CUT; k++) quad(out, p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1));
}

/** A short tooth of rock hanging from the roof. */
function fang(out: Soup, x: number, z: number, long: number, wide: number, scale: number): void {
  const top = roofAt(x, z) * scale + 0.1;
  const tip: Point = [x, top - long, z, x, 0];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, b = ((i + 1) / 5) * Math.PI * 2;
    const p = (w: number): Point => [x + Math.cos(w) * wide, top, z + Math.sin(w) * wide, w * 0.3, 0.6];
    for (const [px, y, pz, u, v] of [p(a), p(b), tip]) {
      out.at.push(px, y, pz);
      out.uv.push(u, v);
    }
  }
}

/** A squared timber from (x0, z0) to (x1, z1) and the two wedges that hold it to the rock. */
function beam(out: Soup, x0: number, z0: number, x1: number, z1: number, scale: number): void {
  const along = x1 !== x0, half = BEAM_WIDE / 2;
  const box = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, upright = false): void => {
    const indexed = new BoxGeometry(bx - ax, by - ay, bz - az);
    const g = indexed.toNonIndexed();
    indexed.dispose();
    g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    const at = g.getAttribute('position'), n = g.getAttribute('normal');
    const weathering = 0.77 + 0.23 * noise(ax, ay, az);
    const tint = out.tint ??= [];
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
      const cap = upright ? n.getY(i) : along ? n.getX(i) : n.getZ(i);
      const side = along ? z : x;
      out.at.push(x, y, z);
      // Use both dimensions on the sawn ends; stretch the grain along the rest.
      if (cap) out.uv.push(side * 0.9, (upright ? (along ? x : z) : y) * 0.9);
      else if (upright) out.uv.push(y * 0.5, (n.getX(i) ? z : x) * 0.9);
      else out.uv.push((along ? x : z) * 0.5, (n.getY(i) ? side : y) * 0.9);
      const shade = weathering * (cap ? 0.72 : n.getY(i) < 0 ? 0.86 : 1);
      tint.push(shade, shade, shade);
    }
    g.dispose();
  };
  const low = BEAM_LOW * scale, high = BEAM_HIGH * scale;
  if (along) box(x0, low, z0 - half, x1, high, z0 + half);
  else box(x0 - half, low, z0, x0 + half, high, z1);
  for (const t of [0.22, 0.78]) {
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    box(x - 0.13, high, z - 0.13, x + 0.13, roofAt(x, z) * scale + 0.08, z + 0.13, true);
  }
}

/** Where beams go: across every sixth row, and across narrow ways that run east to west. */
function timbering(d: Dungeon, hall: Room | undefined, add: (x: number, z: number, x1: number, z1: number, raised: boolean) => void): void {
  const run = (alongX: boolean, line: number, limit: number): void => {
    const isOpen = (i: number) => alongX ? open(d, i, line) : open(d, line, i);
    const raisedAt = (i: number) => alongX ? inThroneRoof(hall, i, line) : inThroneRoof(hall, line, i);
    for (let i = 0; i < limit;) {
      if (!isOpen(i)) { i++; continue; }
      const from = i, raised = raisedAt(i);
      while (i < limit && isOpen(i) && raisedAt(i) === raised) i++;
      if (i - from < 2 || (alongX ? !raised && i - from > 14 : i - from > 6)) continue;
      // Set into solid rock, but stop at an open step between ceiling heights.
      const a = from - (isOpen(from - 1) ? 0 : 0.2), b = i + (isOpen(i) ? 0 : 0.2);
      if (alongX) add(a, line + 0.5, b, line + 0.5, raised);
      else add(line + 0.5, a, line + 0.5, b, raised);
    }
  };
  for (let z = 2; z < d.height; z += 6) run(true, z, d.width);
  for (let x = 3; x < d.width; x += 6) run(false, x, d.height);
}

export class DungeonCeiling {
  readonly group = new Group();

  constructor(readonly visible: Dungeon, material: Material, timber: Material) {
    const d = visible, hall = throneRoomOf(d);
    const chunks = new Map<number, Soup>();
    for (let z = 0; z < d.height; z++) {
      for (let x = 0; x < d.width; x++) {
        const here = open(d, x, z);
        // Over the lip of the walls too, so that nothing shows past a bulge in the rock face.
        let lip = false, raised = inThroneRoof(hall, x, z);
        if (!here) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (!open(d, x + dx, z + dz)) continue;
          lip = true;
          raised ||= inThroneRoof(hall, x + dx, z + dz);
        }
        const scale = raised ? THRONE_ROOF_SCALE : 1;
        if (!here && !lip) continue;
        const key = Math.floor(z / CHUNK) * 4096 + Math.floor(x / CHUNK);
        let out = chunks.get(key);
        if (!out) chunks.set(key, (out = { at: [], uv: [] }));
        roofTile(out, x, z, scale);
        if (!here) continue;
        for (const [dx, dz, x0, z0, x1, z1] of [[0, -1, x, z, x + 1, z], [0, 1, x, z + 1, x + 1, z + 1], [-1, 0, x, z, x, z + 1], [1, 0, x + 1, z, x + 1, z + 1]]) {
          if (open(d, x + dx, z + dz)) {
            if (raised && !inThroneRoof(hall, x + dx, z + dz)) join(out, x0, z0, x1, z1);
            continue;
          }
          // from a little under the wall's own top, which is lower where the overhead camera looks past it
          face(out, x0, z0, x1, z1, dx, dz, Math.max(0, heightOf(d, x + dx, z + dz) - 0.35), scale);
        }
        const k = noise(x * 13.7, 3, z * 9.1);
        if (k > 0.76) fang(out, x + 0.3 + 0.4 * noise(z, x, 1), z + 0.3 + 0.4 * noise(x, z, 2), 0.2 + (k - 0.76) * 1.4, 0.16, scale);
      }
    }
    const beams = new Map<number, Soup>();
    timbering(d, hall, (x0, z0, x1, z1, raised) => {
      const key = (Math.floor(z0 / CHUNK) * 4096 + Math.floor(x0 / CHUNK)) * 2 + Number(raised);
      let out = beams.get(key);
      if (!out) beams.set(key, (out = { at: [], uv: [] }));
      beam(out, x0, z0, x1, z1, raised ? THRONE_ROOF_SCALE : 1);
    });
    for (const [soup, skin] of [...[...chunks.values()].map((s) => [s, material] as const), ...[...beams.values()].map((s) => [s, timber] as const)]) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(soup.at, 3));
      g.setAttribute('uv', new Float32BufferAttribute(soup.uv, 2));
      if (soup.tint) g.setAttribute('color', new Float32BufferAttribute(soup.tint, 3));
      g.computeVertexNormals();
      this.group.add(new Mesh(g, skin));
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of this.group.children as Mesh[]) m.geometry.dispose();
  }
}