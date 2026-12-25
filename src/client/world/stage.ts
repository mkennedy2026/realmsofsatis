/** The eye that looks down on the level, the lights that move with you, and how much work the picture may be. */
import * as THREE from 'three';
import type { View } from './crowd';
import type { Field, Lamp } from './field';
import { model, small } from './load';
import { seeThrough } from './level';
import { PER_WATT, shared } from './shade';

/** Looks down at 47.5 degrees, as the art always has. */
const PITCH = (47.5 * Math.PI) / 180;
const UP = Math.sin(PITCH);
const BACK = Math.cos(PITCH);
const FOV = 28;
const TALL = 2 * Math.tan((FOV * Math.PI) / 360);

/** Metres from the eye to what it looks at, for the setting (0 near, 1 far) and the shape of the screen. */
export function distanceFor(zoom: number, width: number, height: number): number {
  const aspect = width / height;
  const high = height < 520 ? 0.88 : 1; // on a phone lying on its side everything is small already
  const base = (18.5 + zoom * 13) * high;
  // Never less than this many metres across, or a phone held upright would show too little
  const across = 7.4 + zoom * 5.2;
  return Math.max(base, across / (aspect * TALL));
}

/** Lights that come and go: spells, explosions, relics. */
const SPARE = small ? 2 : 3;
export interface Spark {
  x: number;
  y: number;
  h: number;
  /** Metres it reaches, and its colour with its brightness. */
  reach: number;
  colour: [number, number, number];
}

export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1.5, 90);
  readonly renderer: THREE.WebGLRenderer;
  readonly moon = new THREE.DirectionalLight(new THREE.Color(0.66, 0.8, 1), 0.85);
  readonly moonWay = new THREE.Vector3(-5, 10, 3.5).normalize();
  env!: THREE.Texture;
  field: Field | null = null;
  /** Width and height of the page, in its own units. */
  width = 1;
  height = 1;
  zoom = 0.35;
  private readonly hero = new THREE.PointLight(new THREE.Color(1, 0.72, 0.45), 78 * PER_WATT, 7.5, 2);
  private readonly casters: THREE.PointLight[] = [];
  private readonly slots: { lamp: Lamp | null; on: number }[] = [
    { lamp: null, on: 0 },
    { lamp: null, on: 0 },
  ];
  private readonly sparks: THREE.PointLight[] = [];
  private readonly look = new THREE.Vector3();
  private shake = 0;
  private dist = 20;
  private ratio: number;
  private readonly most: number;
  /** Shadows of the two lamps are drawn anew once in so many frames, by turns. */
  private every = 2;
  private drawn = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.5;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.most = this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.scene.background = new THREE.Color(0x030303);
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffffff, 1e-6, 0, 2);
      l.castShadow = true;
      l.shadow.mapSize.setScalar(small ? 256 : 512);
      l.shadow.bias = -0.004;
      l.shadow.normalBias = 0.05;
      l.shadow.radius = 4;
      l.shadow.camera.near = 0.1;
      l.shadow.camera.far = 11;
      l.shadow.autoUpdate = false;
      l.position.set(0, -50, 0);
      this.casters.push(l);
      this.scene.add(l);
    }
    this.scene.add(this.hero);
    for (let i = 0; i < SPARE; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 6, 2);
      l.position.set(0, -50, 0);
      this.sparks.push(l);
      this.scene.add(l);
    }
    this.moon.castShadow = true;
    const s = this.moon.shadow;
    s.mapSize.setScalar(small ? 1024 : 2048);
    s.bias = -0.0008;
    s.normalBias = 0.03;
    s.radius = 3;
    this.scene.add(this.moon, this.moon.target);
    this.resize();
  }

  async load(): Promise<void> {
    const { parts, meta } = await model<{ width: number; height: number; light: string }>('env');
    void parts;
    const text = atob(meta.light);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
    const sky = new THREE.DataTexture(new Uint16Array(bytes.buffer), meta.width, meta.height, THREE.RGBAFormat, THREE.HalfFloatType);
    sky.mapping = THREE.EquirectangularReflectionMapping;
    sky.minFilter = sky.magFilter = THREE.LinearFilter;
    sky.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.env = pm.fromEquirectangular(sky).texture;
    pm.dispose();
    sky.dispose();
  }

  jolt(k: number): void {
    this.shake = Math.min(1, Math.max(this.shake, k));
  }

  resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.reach();
  }

  setZoom(zoom: number): void {
    this.zoom = zoom;
    this.reach();
  }

  private reach(): void {
    this.dist = distanceFor(this.zoom, this.width, this.height);
    // The moon's shadows cover what is on the screen, and no more
    const c = this.moon.shadow.camera;
    const half = Math.min(26, this.dist * TALL * 0.5 * Math.max(1.25, this.camera.aspect) + 3);
    if (c.right !== half) {
      Object.assign(c, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 60 });
      c.updateProjectionMatrix();
    }
  }

  /** Less work for the machine: first a coarser picture, then shadows that follow a little later. */
  ease(): boolean {
    if (this.ratio > this.most * 0.45 && this.ratio > 0.7) {
      this.ratio = Math.max(0.7, this.ratio * 0.82);
      this.resize();
      return true;
    }
    if (this.every < 6) {
      this.every += 2;
      return true;
    }
    return false;
  }
  get sharpness(): number {
    return this.ratio;
  }

  /** The part of the ground that can be seen, with room for what stands south of the screen and reaches up into it. */
  view(): View {
    const { look, dist, camera } = this;
    const eyeH = UP * dist;
    const eyeZ = look.z + BACK * dist;
    const far = (a: number) => eyeZ - eyeH / Math.tan(a);
    const half = (FOV * Math.PI) / 360;
    const top = far(PITCH - half);
    const bottom = far(PITCH + half);
    const wide = (eyeH / Math.sin(PITCH - half)) * Math.cos(half) * Math.tan(half) * camera.aspect;
    return { x0: look.x - wide - 1.5, x1: look.x + wide + 1.5, y0: top - 1.5, y1: bottom + 5 };
  }

  /** How far across the screen a metre is at the feet of the player, in pixels of the page. */
  get metre(): number {
    return this.height / (TALL * this.dist);
  }

  /** me: where the player is; lead: how far the eye looks ahead. */
  update(me: { x: number; y: number }, lead: { x: number; y: number }, sparks: Spark[], seconds: number, dt: number, snap = false): void {
    const { camera, look } = this;
    const k = snap ? 1 : 1 - Math.exp(-dt * 9);
    look.x += (me.x + lead.x - look.x) * k;
    look.z += (me.y + lead.y - 0.55 - look.z) * k;
    this.shake = Math.max(0, this.shake - dt * 3.2);
    const j = this.shake * this.shake * 0.2;
    const jx = Math.sin(seconds * 71) * j;
    const jy = Math.sin(seconds * 93 + 1) * j;
    camera.position.set(look.x + jx, UP * this.dist + jy, look.z + BACK * this.dist);
    camera.lookAt(look.x + jx, jy, look.z);
    camera.updateMatrixWorld();
    seeThrough.value.set(me.x, 1.0, me.y, 1);
    shared.seconds.value = seconds;
    this.hero.position.set(me.x + 0.1, 2.6, me.y + 1.1);

    // The moon's shadow map goes along in whole steps of its own, or the edges of the shadows would crawl.
    const c = this.moon.shadow.camera;
    const step = (c.right - c.left) / this.moon.shadow.mapSize.x;
    const right = new THREE.Vector3(0, 1, 0).cross(this.moonWay).normalize();
    const over = this.moonWay.clone().cross(right);
    const at = new THREE.Vector3(look.x, 0, look.z - 0.8);
    const u = at.dot(right);
    const v = at.dot(over);
    at.addScaledVector(right, Math.round(u / step) * step - u).addScaledVector(over, Math.round(v / step) * step - v);
    this.moon.target.position.copy(at);
    this.moon.position.copy(at).addScaledVector(this.moonWay, 30);
    this.moon.target.updateMatrixWorld();

    this.follow(me, dt, snap);
    this.sparks.forEach((l, i) => {
      const s = sparks[i];
      l.intensity = s ? 1 : 0;
      if (!s) return;
      l.position.set(s.x, s.h, s.y);
      l.color.setRGB(...s.colour);
      l.distance = s.reach;
    });
  }

  /** The two lights that throw your shadow: the strongest where you stand. One hands over to the next without a jump. */
  private follow(me: { x: number; y: number }, dt: number, snap: boolean): void {
    if (!this.field) return;
    const best = this.field.strongest(me.x, me.y).slice(0, 2);
    this.slots.forEach((s, i) => {
      const other = this.slots[1 - i];
      const keep = s.lamp && best.includes(s.lamp);
      if (!keep) {
        s.on = snap ? 0 : Math.max(0, s.on - dt * 4);
        if (s.on === 0) {
          s.lamp = best.find((l) => l !== other.lamp) ?? null;
          this.casters[i].shadow.needsUpdate = true;
        }
      } else s.on = snap ? 1 : Math.min(1, s.on + dt * 4);
      const at = shared.lampAt.value[i];
      const is = shared.lampIs.value[i];
      if (s.lamp) {
        this.casters[i].position.set(s.lamp.x, s.lamp.h, s.lamp.y);
        at.set(s.lamp.x, s.lamp.h, s.lamp.y, Math.min(10.5, s.lamp.reach));
        is.set(...s.lamp.colour, s.on);
      } else is.w = 0;
    });
  }

  render(): void {
    this.drawn++;
    this.casters.forEach((l, i) => {
      if ((this.drawn + (i * this.every) / 2) % this.every === 0) l.shadow.needsUpdate = true;
    });
    this.renderer.render(this.scene, this.camera);
  }

  /** Where a spot of the world is on the page. */
  project(x: number, h: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
    out.set(x, h, y).project(this.camera);
    out.x = ((out.x + 1) / 2) * this.width;
    out.y = ((1 - out.y) / 2) * this.height;
    return out;
  }

  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** Which spot, so high above the floor, lies under a point of the page. */
  under(px: number, py: number, h: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2((px / this.width) * 2 - 1, 1 - (py / this.height) * 2), this.camera);
    this.plane.constant = -h;
    const hit = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    return hit && { x: hit.x, y: hit.z };
  }
}
