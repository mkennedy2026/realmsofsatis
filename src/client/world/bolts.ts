/** Everything that flies: quarrels, arrows, hatchets, bones, embers, and the edge of a blow that went on without the blade. */
import * as THREE from 'three';
import type { Bolt } from '../../sim/types';
import { MUZZLE } from '../../sim/aim';
import { BOLT_GIRTH, BOLT_HIGH as HIGH } from '../../sim/data/silhouettes';
import type { Arms } from './cast';
import type { Flame } from './flames';
import { type Kit, upright } from './level';
import type { Marks, Tone } from './marks';
import type { Ribbons } from './ribbons';
import type { Specks } from './specks';
import type { Spark } from './stage';

const PALE: Tone = [0.85, 0.79, 0.68];
const FIRE: Tone = [1, 0.5, 0.18];
const COLD: Tone = [0.62, 0.82, 0.92];
export const FLAT_HEIGHT = HIGH;

/** The held asset points +z from the nock; in flight the arrowhead is at the origin, facing -z. */
export function arrowFlightGeometry(held: THREE.BufferGeometry): THREE.BufferGeometry {
  const flight = held.clone().rotateY(Math.PI);
  flight.computeBoundingBox();
  return flight.translate(0, 0, -(flight.boundingBox?.min.z ?? 0));
}

/** Rewind height with the network picture, but never place a new arrow behind its launch. */
export function drawnFlight(b: Bolt, at: { x: number; y: number }) {
  const speed = Math.hypot(b.vx, b.vy);
  const ux = speed ? b.vx / speed : 0, uy = speed ? b.vy / speed : 0;
  const climb = speed ? (b.vh ?? 0) / speed : 0;
  const launch = b.from;
  const before = launch && (at.x - launch.x) * ux + (at.y - launch.y) * uy < 0;
  const { x, y } = before ? launch : at;
  const h = (b.h ?? (launch && b.kind === 'arrow' ? MUZZLE.high : HIGH)) + climb * ((x - b.x) * ux + (y - b.y) * uy);
  return { x, y, h, climb };
}

/** Which way round each is made: an arrow lies along z, a quarrel along x with its head at the far end, and the rest turn end over end. */
const MADE = {
  arrow: { long: 0.81, scale: 1.05 },
  bolt: { long: 0.45, scale: 1.35 },
  axe: { long: 0.5, scale: 1.2 },
  bone: { long: 0.4, scale: 1 },
} as const;

/** The colour of a warlock's bolt: a bruised violet. */
const SHADOW: Tone = [0.55, 0.2, 0.9];

export class Bolts {
  readonly group = new THREE.Group();
  private readonly flying = new Map<number, THREE.Mesh>();
  private readonly shapes: Record<keyof typeof MADE, [THREE.BufferGeometry, THREE.Material]>;
  /** What burns, and what gives light, from the last update. */
  flames: Flame[] = [];
  lights: Spark[] = [];

  constructor(
    kit: Kit,
    arms: Arms,
    iron: THREE.Material,
    private readonly specks: Specks,
    private readonly ribbons: Ribbons,
  ) {
    const bone = new THREE.CapsuleGeometry(0.026, 0.27, 3, 8);
    // Two knuckles at either end
    const pos = bone.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const swell = 1 + 0.95 * THREE.MathUtils.smoothstep(Math.abs(y), 0.09, 0.145);
      pos.setX(i, pos.getX(i) * swell * (Math.abs(y) > 0.13 ? 1.25 : 1));
      pos.setZ(i, pos.getZ(i) * swell);
    }
    bone.computeVertexNormals();
    this.shapes = {
      arrow: [arrowFlightGeometry(arms.model.geometry('arrow')), iron],
      bolt: [upright(kit.sheets.relics, 'quarrel'), kit.stuff.relics],
      axe: [upright(kit.sheets.relics, 'hatchet'), kit.stuff.relics],
      bone: [bone, new THREE.MeshStandardMaterial({ color: 0xb9ac8c, roughness: 0.6, emissive: 0x2a251b })],
    };
  }

  clear(): void {
    for (const m of this.flying.values()) m.removeFromParent();
    this.flying.clear();
  }

  private mesh(b: Bolt, kind: keyof typeof MADE): THREE.Mesh {
    let m = this.flying.get(b.id);
    if (!m) {
      m = new THREE.Mesh(...this.shapes[kind]);
      m.castShadow = true;
      m.scale.setScalar(MADE[kind].scale);
      m.rotation.order = 'YXZ';
      this.group.add(m);
      this.flying.set(b.id, m);
    }
    return m;
  }

  /** Call between Ribbons.begin and Ribbons.end. */
  update(bolts: readonly Bolt[], at: (b: Bolt) => { x: number; y: number }, seconds: number, dt: number, marks: Marks): void {
    this.flames = [];
    this.lights = [];
    const here = new Set<number>();
    const head = new THREE.Vector3();
    const tail = new THREE.Vector3();
    for (const b of bolts) {
      here.add(b.id);
      const { x, y, h, climb } = drawnFlight(b, at(b));
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const [ux, uy] = [b.vx / speed, b.vy / speed];
      const facing = Math.atan2(b.vy, b.vx);
      const line = (long: number, wide: number, c: Tone, k: number) => {
        if (b.from) long = Math.min(long, (x - b.from.x) * ux + (y - b.from.y) * uy);
        if (long <= 0) return;
        this.ribbons.line(head.set(x, h, y), tail.set(x - ux * long, h - climb * long, y - uy * long), wide, wide * 0.3, c, k, 0);
      };
      if (b.kind === 'ember') {
        const size = b.heavy ? 0.42 : 0.27;
        this.flames.push({ x, y: HIGH - size * 0.42, z: y, size, seed: (b.id * 0.37) % 1, glow: b.heavy ? 1.3 : 1 });
        line(b.heavy ? 1.5 : 0.9, size * 0.8, FIRE, 0.75);
        // Show the bolt itself; no unshadowed point light or cast of colour beneath the missile.
        marks.shining(true).gleam(x, HIGH, y, BOLT_GIRTH * 1.9, BOLT_GIRTH * 1.9, FIRE, b.heavy ? 0.9 : 0.65);
        if (dt > 0 && Math.random() < dt * (b.heavy ? 60 : 32)) this.specks.burst('embers', 1, x - ux * 0.2, HIGH, y - uy * 0.2);
        continue;
      }
      if (b.kind === 'hex') {
        const size = b.heavy ? 1.5 : 1;
        line(b.heavy ? 1.6 : 0.95, 0.24 * size, SHADOW, 0.85);
        marks.shining(true).gleam(x, HIGH, y, BOLT_GIRTH * 2.1, BOLT_GIRTH * 2.1, SHADOW, b.heavy ? 0.95 : 0.8);
        marks.gleam(x, HIGH, y, 0.18, 0.18, [0.80, 0.63, 1], 0.84);
        continue;
      }
      if (b.kind === 'wave') {
        for (let i = 0; i < 3; i++) marks.shining(true).crescent(x - ux * (0.5 + i * 0.16), 0.35 - i * 0.05, y - uy * (0.5 + i * 0.16), 0.95 - i * 0.1, facing, i ? COLD : [0.92, 0.96, 1], 0.42 - i * 0.14);
        continue;
      }
      const m = this.mesh(b, b.kind);
      m.position.set(x, h, y);
      marks.shining(false).gleam(x, 0.014, y, b.kind === 'arrow' ? 0.3 : 0.24, 0.14, [0, 0, 0], 0.6, false);
      if (b.kind === 'arrow') {
        // Made with its head at the far end of −z once it lies in this world
        m.rotation.set(Math.atan(climb), -facing - Math.PI / 2, 0);
        line(b.heavy ? 1.9 : 1, 0.05, PALE, b.heavy ? 0.42 : 0.26);
      } else if (b.kind === 'bolt') {
        m.rotation.set(0, -facing, 0);
        line(b.heavy ? 1.9 : 1, 0.05, PALE, 0.28);
      } else {
        // End over end
        m.rotation.set(0, -facing, -seconds * (b.kind === 'axe' ? 19 : 16) - b.id);
        line(b.kind === 'axe' ? 1.25 : 0.75, 0.16, PALE, 0.17);
      }
    }
    for (const [id, m] of this.flying) {
      if (here.has(id)) continue;
      m.removeFromParent();
      this.flying.delete(id);
    }
  }
}
