/** A shared, offscreen portrait studio. It uses the same rig, packed art and dyes as the world. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cleanLook, defaultLook, LOOK_KEYS, type Look } from '../../meta/characters';
import { choices, type BaseId } from '../../sim/data/arms';
import { CLASS_IDS } from '../../sim/data/classes';
import type { SuitId } from '../../sim/data/worn';
import { plain } from '../../sim/items';
import type { ClassId } from '../../sim/types';
import { assetHref, HERO_MODEL_CLASSES } from '../assets';
import { type Arms, type Cast, loadArms, loadCast, suitPack } from './cast';
import { Figure } from './figure';

const WIDTH = 432, HEIGHT = 512;
const CACHE_SIZE = 64;
const IDLE = 30_000;

interface StandingHero {
  classId: ClassId;
  suit: SuitId;
  look: Look;
  weapon: BaseId;
  offhand: BaseId;
}

interface StandFrame {
  host: HTMLElement;
  key: string;
  hero: StandingHero;
  figure?: Figure;
}

class Studio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly env: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8);
  private readonly casts = new Map<string, Promise<Cast>>();
  private readonly key = new THREE.DirectionalLight(0xffe5c8, 3);
  private readonly target = new THREE.Vector3();
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private kit?: Promise<Arms>;
  private stand?: StandFrame;
  private frame = 0;
  private facing = 0;
  private pointer: { id: number; x: number } | undefined;
  private last = 0;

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
    const canvas = r.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', this.contextLost);
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      this.pointer = { id: e.pointerId, x: e.clientX };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (this.pointer?.id !== e.pointerId) return;
      this.facing = (this.facing - (e.clientX - this.pointer.x) * 0.012) % (2 * Math.PI);
      this.pointer.x = e.clientX;
    });
    canvas.addEventListener('lostpointercapture', () => { this.pointer = undefined; });
  }

  private contextLost = (): void => {
    this.clearStand();
    releaseWhenIdle();
  };

  private load(classId: ClassId, suit?: SuitId): Promise<Cast> {
    const key = suitPack(classId, suit);
    let pending = this.casts.get(key);
    if (!pending) {
      pending = loadCast(classId, this.env.texture, suit);
      this.casts.set(key, pending);
      void pending.catch(() => this.casts.delete(key));
    }
    return pending;
  }

  private arms(): Promise<Arms> {
    this.kit ??= loadArms(this.env.texture).catch(error => {
      this.kit = undefined;
      throw error;
    });
    return this.kit;
  }

  get standing(): boolean { return !!this.stand; }

  show(host: HTMLElement, hero: StandingHero): void {
    if (this.renderer.getContext().isContextLost()) {
      this.contextLost();
      return;
    }
    const key = suitPack(hero.classId, hero.suit);
    if (this.stand?.key === key) {
      const stand = this.stand;
      stand.hero = hero;
      this.moveCanvas(stand, host);
      if (stand.figure) this.dress(stand.figure, hero);
      return;
    }
    const facing = this.stand?.hero.classId === hero.classId ? this.facing : 0;
    this.clearStand();
    this.facing = facing;
    const stand: StandFrame = this.stand = { host, key, hero };
    this.moveCanvas(stand, host);
    void Promise.all([this.load(hero.classId, hero.suit), this.arms()]).then(([cast, arms]) => {
      if (stand !== this.stand) return; // a newer hover or menu page won
      const figure = stand.figure = new Figure(cast, arms, { kind: 'player', facing: 0, look: cleanLook(stand.hero.look, hero.classId) }, true);
      this.dress(figure, stand.hero);
      this.drawStand(performance.now());
      stand.host.classList.add('live');
      this.frame = requestAnimationFrame(this.animate);
    }).catch(() => {
      if (stand !== this.stand) return;
      this.clearStand();
      releaseWhenIdle();
    });
  }

  private moveCanvas(stand: StandFrame, host: HTMLElement): void {
    const canvas = this.renderer.domElement;
    if (canvas.parentElement === host) return;
    stand.host.classList.remove('live');
    stand.host = host;
    this.pointer = undefined;
    host.append(canvas);
    if (stand.figure) host.classList.add('live');
  }

  private dress(figure: Figure, hero: StandingHero): void {
    figure.restyle(cleanLook(hero.look, hero.classId));
    figure.carry({ weapon: plain(hero.weapon), offhand: plain(hero.offhand) });
  }

  private animate = (now: number): void => {
    if (!this.stand?.figure) return;
    try {
      if (now - this.last >= 32) this.drawStand(now);
      this.frame = requestAnimationFrame(this.animate);
    } catch {
      this.clearStand();
      releaseWhenIdle();
    }
  };

  private drawStand(now: number): void {
    const stand = this.stand;
    const figure = stand?.figure;
    if (!stand || !figure) return;
    if (this.renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
    const { clientWidth, clientHeight } = stand.host;
    if (!clientWidth || !clientHeight) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.round(clientWidth * dpr), height = Math.round(clientHeight * dpr);
    const aspect = width / height;
    const { tall } = figure;
    const half = tall * Math.max(0.56, 0.33 / aspect);
    this.size(width, height);
    const target = this.target.set(0, tall * 0.5, 0);
    this.aim(target, half, aspect, 0.16, 1.42);
    figure.still(null, this.motion.matches ? 0 : now / 1000, this.facing);
    this.scene.add(figure.group);
    try {
      this.renderer.render(this.scene, this.camera);
      this.last = now;
    } finally {
      figure.group.removeFromParent();
    }
  }

  private size(width: number, height: number): void {
    const canvas = this.renderer.domElement;
    if (canvas.width !== width || canvas.height !== height) this.renderer.setSize(width, height, false);
  }

  private aim(target: THREE.Vector3, half: number, aspect: number, lift: number, side: number): void {
    const wide = half * aspect;
    const camera = this.camera;
    Object.assign(camera, { left: -wide, right: wide, top: half, bottom: -half });
    camera.updateProjectionMatrix();
    camera.position.set(target.x + 2.6, target.y + lift, target.z + side);
    camera.lookAt(target);
    this.key.target.position.copy(target);
    this.key.position.set(target.x + 2.3, target.y + 2.0, target.z + 1.9);
    const shadow = Math.max(0.85, half * 1.6);
    Object.assign(this.key.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow });
    this.key.shadow.camera.updateProjectionMatrix();
  }

  clearStand(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.stand?.host.classList.remove('live');
    this.stand?.figure?.dispose();
    this.stand = undefined;
    this.pointer = undefined;
    this.renderer.domElement.remove();
    this.renderer.renderLists.dispose();
  }

  async take(classId: ClassId, look: Look): Promise<string> {
    const cast = await this.load(classId);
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
      this.size(WIDTH, HEIGHT);
      this.aim(target, half, WIDTH / HEIGHT, 0.06, 1.42);
      this.key.target.position.copy(face);
      this.key.position.set(face.x + 2.3, face.y + 2.0, face.z + 1.9);
      this.scene.add(figure.group);
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/webp', 0.93);
    } finally {
      figure.dispose();
      this.renderer.renderLists.dispose();
      // Return the shared canvas to the stand before the browser can paint the bust.
      this.drawStand(performance.now());
    }
  }

  dispose(): void {
    this.clearStand();
    this.key.shadow.dispose();
    this.env.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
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
let studioUnavailable = false;

function getStudio(): Studio | undefined {
  if (studioUnavailable) return;
  if (!studio) {
    try { studio = new Studio(); } catch { studioUnavailable = true; }
  }
  return studio;
}

function releaseWhenIdle(): void {
  clearTimeout(idle);
  if (active || !studio || studio.standing) return;
  idle = setTimeout(() => {
    const previous = studio;
    studio = undefined;
    previous?.dispose();
  }, IDLE);
}

/** The only visible consumer of the portrait studio. Busts still return cached images. */
export function showStandingHero(host: HTMLElement | null, hero?: StandingHero): void {
  if (host && hero) {
    clearTimeout(idle);
    getStudio()?.show(host, hero);
  } else if (studio?.standing) {
    studio.clearStand();
    releaseWhenIdle();
  }
}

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
    return await getStudio()?.take(classId, look) ?? '';
  } catch {
    return '';
  } finally {
    active--;
    releaseWhenIdle();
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
