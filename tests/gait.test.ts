import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type Body, Gait, type Walk } from '../src/client/world/gait';
import { AT, POSE_SIZE, type Pose, type Raw, Rig, type RigShape, toPose } from '../src/client/world/rig';
import { CLASSES } from '../src/sim/data/classes';

interface Figure {
  bones: string[];
  scale: number;
  base: Raw;
  clips: Record<string, Raw[]>;
  gait: Record<string, Walk>;
  rig: RigShape;
}
const figure = (name: string) => JSON.parse(readFileSync(`public/assets/${name}.json`, 'utf8')) as Figure;

/** Walks a figure along and notes, frame by frame, where the sole of each foot really is in the world. */
function walk(name: string, path: (t: number) => Body, seconds: number, dt = 1 / 60, moving: (t: number) => boolean = () => true) {
  const m = figure(name);
  const rig = new Rig(m.bones, m.rig);
  const gait = new Gait(m.rig, m.scale, Object.hasOwn(CLASSES, name));
  const idle = toPose(m.clips.idle[0], m.base);
  const q: Pose = new Float32Array(POSE_SIZE);
  const world = new Matrix4();
  const at = new Vector3();
  const frames: { t: number; feet: { x: number; y: number; h: number; up: boolean; tilt: number }[]; hips: number; fell: number }[] = [];
  for (let t = 0; t < seconds; t += dt) {
    const b = path(t);
    q.set(idle);
    gait.update(b, q, dt, moving(t) ? m.gait.walk : null);
    rig.pose(q);
    // model space (x forward, y left, z up) to the world (x east, y south)
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const k = m.scale;
    world.set(c * k, s * k, 0, b.x, s * k, -c * k, 0, b.y, 0, 0, k, 0, 0, 0, 0, 1);
    const feet = (['footL', 'footR'] as const).map((n, i) => {
      at.setFromMatrixPosition(rig.bone(n)).applyMatrix4(world);
      return { x: at.x, y: at.y, h: at.z - m.rig.ankle * k, up: gait.feet[i].up, tilt: Math.abs(q[AT[i ? 'toeR' : 'toeL']]) };
    });
    at.setFromMatrixPosition(rig.bone('pelvis')).applyMatrix4(world);
    frames.push({ t, feet, hips: at.z, fell: gait.fell.length });
  }
  return frames;
}
type Frames = ReturnType<typeof walk>;

/** The furthest a foot moves over the ground from the moment it is flat on it until its heel begins to rise. */
function slide(frames: Frames, from = 0.6): number {
  let worst = 0;
  for (const i of [0, 1]) {
    let a: { x: number; y: number } | null = null;
    for (const f of frames) {
      const foot = f.feet[i];
      if (foot.up || foot.h > 0.012 || f.t < from) {
        a = null;
        continue;
      }
      a ??= foot;
      worst = Math.max(worst, Math.hypot(foot.x - a.x, foot.y - a.y));
    }
  }
  return worst;
}
const steps = (frames: Frames) => frames.reduce((n, f) => n + f.fell, 0);

const FOLK = ['knight', 'mage', 'archer', 'paladin', 'skeleton', 'bandit', 'armored', 'crossbow', 'warlord', 'bonecaller', 'twin', 'thief', 'dutchman', 'sailor'];
const SPEED: Record<string, number> = { knight: 3.7, mage: 3.6, archer: 3.8, paladin: 3.45, skeleton: 2.5, bandit: 3.4, armored: 1.9, crossbow: 2.9, warlord: 2.1, bonecaller: 2.6, twin: 2.25, thief: 4.5, dutchman: 2.7, sailor: 2.2 };

describe('walking', () => {
  it.each(FOLK)('%s does not slide, going straight on', (name) => {
    const frames = walk(name, (t) => ({ x: t * SPEED[name], y: 0, yaw: 0 }), 4);
    expect(slide(frames)).toBeLessThan(0.03 * figure(name).scale);
    expect(steps(frames)).toBeGreaterThan(6);
  });

  it.each([60, 90, 135, 180, -90])('the knight does not slide going %d degrees off where he looks', (deg) => {
    const a = (deg * Math.PI) / 180;
    const frames = walk('knight', (t) => ({ x: Math.cos(a) * t * 3.7, y: Math.sin(a) * t * 3.7, yaw: 0 }), 4);
    expect(slide(frames)).toBeLessThan(0.03);
  });

  it('nor in a circle', () => {
    const frames = walk('knight', (t) => ({ x: Math.cos(t) * 3, y: Math.sin(t) * 3, yaw: t + Math.PI / 2 }), 6);
    expect(slide(frames)).toBeLessThan(0.03);
  });

  it('stops with both feet under the body', () => {
    const at = (t: number) => Math.min(t, 1.5) * 3.7;
    const frames = walk('knight', (t) => ({ x: at(t), y: 0, yaw: 0 }), 3, 1 / 60, (t) => t < 1.5);
    const end = frames.at(-1)!;
    for (const f of end.feet) {
      expect(Math.hypot(f.x - at(9), f.y)).toBeLessThan(0.36);
      expect(f.up).toBe(false);
      expect(f.h).toBeLessThan(0.02);
    }
    expect(slide(frames.filter((f) => f.t > 1.5))).toBeLessThan(0.03);
  });

  it('turns on the spot by stepping', () => {
    const frames = walk('knight', (t) => ({ x: 0, y: 0, yaw: Math.min(Math.PI, t * 2) }), 3, 1 / 60, () => false);
    expect(steps(frames)).toBeGreaterThan(4);
    expect(slide(frames)).toBeLessThan(0.03);
  });

  it('moves smoothly: no foot and no hip jumps from one frame to the next', () => {
    // starts, runs, turns, strafes, stops
    const path = (t: number): Body => {
      const run = Math.max(0, Math.min(t - 0.5, 3));
      const side = Math.max(0, Math.min(t - 2, 1.5));
      return { x: run * 3.7 - side * 1.2, y: side * 3.2, yaw: side * 0.9 };
    };
    const frames = walk('knight', path, 5, 1 / 60, (t) => t > 0.5 && t < 3.5);
    for (let i = 1; i < frames.length; i++) {
      for (const k of [0, 1]) {
        const [a, b] = [frames[i - 1].feet[k], frames[i].feet[k]];
        expect(Math.hypot(b.x - a.x, b.y - a.y, b.h - a.h), `foot ${k} at ${frames[i].t.toFixed(2)}`).toBeLessThan(0.26);
      }
      expect(Math.abs(frames[i].hips - frames[i - 1].hips), `hips at ${frames[i].t.toFixed(2)}`).toBeLessThan(0.05);
    }
  });
});
