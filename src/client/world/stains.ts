/** What a fight leaves on the floor: blood, scorch marks, cracks. They lie in the light like the floor they are on. */
import * as THREE from 'three';
import { small } from './load';
import { lit } from './shade';

const MOST = small ? 56 : 110;
/** Which squares of the picture (tools/art/stains.py) are what, and how rough each is. */
const CELLS = { blood: [0, 5, 0.32], pool: [5, 1, 0.28], scorch: [6, 1, 0.95], cracks: [7, 1, 0.95] } as const;

export class Stains {
  private readonly mesh: THREE.InstancedMesh;
  private readonly how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private next = 0;
  private readonly turn = new THREE.Matrix4();

  constructor(scene: THREE.Scene, picture: THREE.Texture) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    g.setAttribute('how', this.how);
    const m = lit(new THREE.MeshStandardMaterial({ map: picture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 1, metalness: 0 }), {
      off: 0.04,
      key: 'stain',
      vertex: (v) => v.replace('#include <common>', '#include <common>\nattribute vec3 how; varying vec2 vHow;').replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvMapUv = ( vec2( uv.x, uv.y ) + vec2( mod( how.x, 4.0 ), 1.0 - floor( how.x / 4.0 ) ) ) / vec2( 4.0, 2.0 ); vHow = how.yz;'),
      fragment: (f) => f.replace('#include <common>', '#include <common>\nvarying vec2 vHow;').replace('#include <alphatest_fragment>', 'diffuseColor.a *= vHow.x; if ( diffuseColor.a < 0.01 ) discard;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vHow.y;'),
    });
    this.mesh = new THREE.InstancedMesh(g, m, MOST);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** size: metres across. The oldest makes room for the newest. */
  add(kind: keyof typeof CELLS, x: number, y: number, facing: number, size: number, alpha: number): void {
    const i = this.next % MOST;
    this.next++;
    const [first, n, rough] = CELLS[kind];
    this.turn.makeRotationY(-facing).scale(new THREE.Vector3(size, 1, size)).setPosition(x, 0.008 + (i % 16) * 0.0004, y);
    this.mesh.setMatrixAt(i, this.turn);
    this.how.setXYZ(i, first + Math.floor(Math.random() * n), alpha, rough);
    this.how.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = Math.min(MOST, this.next);
  }

  clear(): void {
    this.mesh.count = this.next = 0;
  }
}
