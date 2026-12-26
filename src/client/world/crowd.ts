/** Many copies of a few things. Every copy is noted down by where it stands, and only those near the eye are handed to the graphics card. */
import * as THREE from 'three';

export interface View {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const CELL = 8;

interface Copy {
  matrix: THREE.Matrix4;
  tone: number;
}
interface Batch {
  mesh: THREE.InstancedMesh;
  room: number;
}

/** Everything in it shares one material. */
export class Crowd {
  private readonly cells = new Map<number, Map<string, Copy[]>>();
  private readonly batches = new Map<string, Batch>();
  private shown = '';
  readonly group = new THREE.Group();

  constructor(
    private readonly shape: (part: string) => THREE.BufferGeometry,
    private readonly material: THREE.Material,
    private readonly shadows = true,
  ) {}

  clear(): void {
    this.cells.clear();
    this.shown = '';
  }

  /** Something noted down has been changed: hand it all over afresh next time. */
  stir(): void {
    this.shown = '';
  }

  add(part: string, matrix: THREE.Matrix4, tone = 1): Copy {
    const key = Math.floor(matrix.elements[14] / CELL) * 1000 + Math.floor(matrix.elements[12] / CELL);
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = new Map()));
    const copy = { matrix: matrix.clone(), tone };
    const list = cell.get(part);
    if (list) list.push(copy);
    else cell.set(part, [copy]);
    return copy;
  }

  /** Shows what stands inside the view, if that has changed since last time. */
  show(v: View): void {
    const [x0, y0, x1, y1] = [v.x0, v.y0, v.x1, v.y1].map((n) => Math.floor(n / CELL));
    const key = `${x0} ${y0} ${x1} ${y1}`;
    if (key === this.shown) return;
    this.shown = key;
    const wanted = new Map<string, Copy[]>();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (const [part, list] of this.cells.get(y * 1000 + x) ?? []) {
          const all = wanted.get(part);
          if (all) all.push(...list);
          else wanted.set(part, [...list]);
        }
      }
    }
    for (const [part, b] of this.batches) if (!wanted.has(part)) b.mesh.visible = false;
    for (const [part, list] of wanted) this.fill(part, list);
  }

  private fill(part: string, list: Copy[]): void {
    let b = this.batches.get(part);
    if (!b || b.room < list.length) {
      if (b) {
        b.mesh.removeFromParent();
        b.mesh.dispose();
      }
      const room = Math.ceil(list.length * 1.5) + 4;
      const mesh = new THREE.InstancedMesh(this.shape(part), this.material, room);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
      mesh.frustumCulled = false;
      mesh.receiveShadow = this.shadows;
      this.group.add(mesh);
      this.batches.set(part, (b = { mesh, room }));
    }
    const { mesh } = b;
    list.forEach((c, i) => {
      c.matrix.toArray(mesh.instanceMatrix.array, i * 16);
      mesh.instanceColor!.array.fill(c.tone, i * 3, i * 3 + 3);
    });
    mesh.count = list.length;
    mesh.visible = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const b of this.batches.values()) b.mesh.dispose();
    this.batches.clear();
  }
}
