/** A shared, offscreen portrait studio. It uses the same rig, packed art and dyes as the world. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cleanLook, defaultLook, LOOK_KEYS, type Look } from '../../meta/characters';
import { choices } from '../../sim/data/arms';
import { CLASS_IDS } from '../../sim/data/classes';
import type { ClassId } from '../../sim/types';
import { assetHref, HERO_MODEL_CLASSES } from '../assets';
import { type Cast, loadCast } from './cast';
import { Figure } from './figure';

const WIDTH = 432, HEIGHT = 512;
const CACHE_SIZE = 64;
const IDLE = 30_000;

class Studio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly env: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8);
  private readonly casts = new Map<ClassId, Promise<Cast>>();
  private readonly key = new THREE.DirectionalLight(0xffe5c8, 3);

  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    r.setSize(WIDTH, HEIGHT, false);
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true;
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(r);
    try {
      this.env = pmrem.fromScene(room, 0.04);
    } catch (e) {
      r.dispose();
      r.forceContextLoss();
      throw e;
    } finally {
      pmrem.dispose();
      room.dispose();
    }
    const fill = new THREE.DirectionalLight(0xa2c9ff, 0.95);
    fill.position.set(1, 2, -3);
    const rim = new THREE.DirectionalLight(0xffd4a0, 2.35);
    rim.position.set(-2, 2.8, 0.6);
    const key = this.key;
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.normalBias = 0.002;
    key.shadow.bias = -0.00015;
    Object.assign(key.shadow.camera, { left: -0.85, right: 0.85, top: 0.85, bottom: -0.85, near: 0.1, far: 6 });
    this.scene.add(key, key.target, fill, rim, new THREE.HemisphereLight(0xf5e4d5, 0x515264, 0.65));
  }

  async take(classId: ClassId, look: Look): Promise<string> {
    let pending = this.casts.get(classId);
    if (!pending) {
      pending = loadCast(classId, this.env.texture);
      this.casts.set(classId, pending);
      void pending.catch(() => this.casts.delete(classId));
    }
    const cast = await pending;
    if (!cast.head || this.renderer.getContext().isContextLost()) return '';
    const figure = new Figure(cast, null, { kind: 'player', facing: 0, look }, true);
    try {
      figure.still(null, 0, 0);
      const bounds = new THREE.Box3().setFromObject(figure.group.getObjectByName('face')!, true);
      const headHeight = bounds.max.y - bounds.min.y;
      const face = bounds.getCenter(new THREE.Vector3());
      // Front three-quarter, slightly above eye level. Keep the pauldrons in the lower half.
      const target = face.clone().add(new THREE.Vector3(0, -headHeight * 0.44, 0));
      const half = headHeight * 1.03;
      const wide = half * WIDTH / HEIGHT;
      const camera = this.camera;
      Object.assign(camera, { left: -wide, right: wide, top: half, bottom: -half });
      camera.updateProjectionMatrix();
      camera.position.copy(target).add(new THREE.Vector3(2.6, 0.06, 1.42));
      camera.lookAt(target);
      this.key.target.position.copy(face);
      this.key.position.copy(face).add(new THREE.Vector3(2.3, 2.0, 1.9));
      this.scene.add(figure.group);
      this.renderer.render(this.scene, camera);
      return this.renderer.domElement.toDataURL('image/webp', 0.93);
    } finally {
      figure.dispose();
      this.renderer.renderLists.dispose();
    }
  }

  dispose(): void {
    this.key.shadow.dispose();
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.casts.clear();
  }
}

let studio: Studio | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let active = 0;
const cache = new Map<string, Promise<string>>();
let sprite: Promise<HTMLImageElement> | undefined;

/** Bare legacy sprite, for callers using the data-URL API outside the layered menus. */
async function legacy(classId: ClassId): Promise<string> {
  sprite ??= new THREE.ImageLoader().loadAsync(assetHref('portraits.webp'));
  const image = await sprite;
  const w = image.naturalWidth / CLASS_IDS.length;
  const h = image.naturalHeight / (1 + choices(classId, 'weapon').length + choices(classId, 'offhand').length);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(image, CLASS_IDS.indexOf(classId) * w, 0, w, h, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function render(classId: ClassId, look: Look, enabled: boolean): Promise<string> {
  if (typeof document === 'undefined' || !document.baseURI) return '';
  // Use a capture of this exact studio for the unmodified class buttons. Opening the
  // creator should not require downloading five complete animated figures.
  const original = defaultLook(classId);
  if (enabled && LOOK_KEYS.every(k => look[k] === original[k])) return assetHref(`bust_${classId}.webp`);
  // Non-enabled classes still use their original pictures. An unavailable bust returns
  // an empty string, allowing menu/HUD callers to keep the original layered equipment sprite.
  if (!enabled) {
    try { return await legacy(classId); } catch { sprite = undefined; return ''; }
  }
  clearTimeout(idle);
  active++;
  try {
    return await (studio ??= new Studio()).take(classId, look);
  } catch {
    return '';
  } finally {
    if (--active === 0 && studio) idle = setTimeout(() => {
      studio?.dispose();
      studio = undefined;
    }, IDLE);
  }
}

/** A cached data URL. Failures leave the caller's existing portrait in place. */
export function heroPortrait(classId: ClassId, look: Look): Promise<string> {
  const enabled = HERO_MODEL_CLASSES.includes(classId);
  const checked = cleanLook(look, classId);
  const key = enabled ? [classId, ...LOOK_KEYS.map(k => checked[k])].join('/') : classId;
  const found = cache.get(key);
  cache.delete(key);
  const pending = found ?? render(classId, checked, enabled);
  cache.set(key, pending);
  if (!found) void pending.then(url => {
    if (!url && cache.get(key) === pending) cache.delete(key);
  });
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return pending;
}
