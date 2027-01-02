import { describe, expect, it } from 'vitest';
import { Vector3, PerspectiveCamera } from 'three';
import { lookDirection, followCamera } from '../src/client/camera/shoulder';
import { kitOf } from '../src/sim/items';
import { arena } from './arena';
import * as depths from '../src/client/camera/shoulderInput';
import { planarReticle, rotateShoulderMove, turnShoulderLook } from '../src/client/camera/shoulderInput';

describe('Dongs Depths camera inputs', () => {
  it('defaults to shoulder view for keyboard-and-mouse players in either realm, with or without a host', () => {
    const mode = { level: 2, online: false, touch: false, gamepad: false, captureUnavailable: false };
    for (const level of [1, 2]) for (const online of [false, true]) {
      expect(depths.shouldUseShoulder({ ...mode, level, online }), `level ${level}, online ${online}`).toBe(true);
    }
    for (const excluded of [{ level: 3 }, { touch: true }, { gamepad: true }, { captureUnavailable: true }]) {
      expect(depths.shouldUseShoulder({ ...mode, ...excluded })).toBe(false);
    }
  });
  it('rotates existing movement bindings relative to the orbit without changing speed', () => {
    const forward = rotateShoulderMove(0, -1, Math.PI / 2);
    expect(forward.moveX).toBeCloseTo(1);
    expect(forward.moveY).toBeCloseTo(0);
    const diagonal = rotateShoulderMove(-0.6, 0.3, 1.17);
    expect(Math.hypot(diagonal.moveX, diagonal.moveY)).toBeCloseTo(Math.hypot(0.6, 0.3));
  });
  it('turns right when the mouse moves right and limits looking up/down', () => {
    const aim = turnShoulderLook({ yaw: 0, pitch: 0 }, 80, -10000);
    expect(aim.yaw).toBeGreaterThan(0);
    expect(aim.pitch).toBe(1.16);
    expect(turnShoulderLook(aim, 0, 10000).pitch).toBe(-1.15);
  });
  it('scales how far the view turns by the chosen look sensitivity', () => {
    const slow = turnShoulderLook({ yaw: 0, pitch: 0 }, 100, 50, 0.5);
    const fast = turnShoulderLook({ yaw: 0, pitch: 0 }, 100, 50, 2);
    expect(fast.yaw).toBeCloseTo(slow.yaw * 4);
    expect(fast.pitch).toBeCloseTo(slow.pitch * 4);
  });
  it.each(['knight', 'paladin', 'archer', 'mage', 'warlock'] as const)('only draws a missile reticle for ranged attacks: %s', (classId) => {
    const { me } = arena({ classId });
    const aim = kitOf(me).attack.ranged ? 0 : null;
    expect(Boolean(depths.shotReticle(me, aim))).toBe(classId !== 'knight' && classId !== 'paladin');
  });
  it.each(['mage', 'warlock'] as const)('the %s main shot crosses the projected reticle horizontally after a turn', (classId) => {
    const { me, press } = arena({ classId, at: { x: 15, y: 13 } });
    const yaw = Math.PI / 2, pitch = -0.15;
    const pivot = new Vector3(me.x, 1.47, me.y);
    const eye = followCamera(pivot, yaw, pitch, 5, []).position;
    const camera = new PerspectiveCamera(58, 1.6, 0.1, 55);
    camera.position.copy(eye);
    camera.lookAt(eye.clone().add(lookDirection(yaw, pitch)));
    camera.updateMatrixWorld();
    const mark = planarReticle(me, yaw, eye);
    const shot = press({ aim: mark.aim, attack: true }).find((ev) => ev.type === 'shot');
    expect(shot).toBeDefined();
    if (shot?.type !== 'shot') return;
    const drawn = depths.shotReticle(me, mark.aim)!;
    const point = new Vector3(drawn.x, depths.BOLT_HEIGHT, drawn.y).project(camera);
    const bolt = new Vector3(shot.x + 7 * Math.cos(shot.dir), depths.BOLT_HEIGHT, shot.y + 7 * Math.sin(shot.dir)).project(camera);
    expect(point.x).toBeCloseTo(0, 3);
    expect(bolt.x).toBeCloseTo(point.x, 8);
    // The previous-frame eye carries the old boom sideways after a sharp turn.
    const staleEye = followCamera(pivot, 0, pitch, 5, []).position;
    const stale = depths.shotReticle(me, planarReticle(me, yaw, staleEye).aim)!;
    expect(Math.abs(new Vector3(stale.x, depths.BOLT_HEIGHT, stale.y).project(camera).x - point.x)).toBeGreaterThan(0.05);
  });
  it('the Archer shot crosses the centre of the screen at the sighted height after a turn', () => {
    const { me, sim, step } = arena({ classId: 'archer', at: { x: 15, y: 13 } });
    const yaw = Math.PI / 2, pitch = -0.25;
    const { position, direction } = followCamera(new Vector3(me.x, 1.47, me.y), yaw, pitch, 5, []);
    const camera = new PerspectiveCamera(58, 1.6, 0.1, 55);
    camera.position.copy(position);
    camera.lookAt(position.clone().add(direction));
    camera.updateMatrixWorld();
    const { aim, sight } = depths.bowReticle(me, yaw, depths.crosshairSight(position, yaw, pitch, me, [], () => true, 13));
    step(1 / 60, { aim, sight, attack: true });
    const events = step(0.3, { aim, sight });
    expect(events.some((ev) => ev.type === 'shot')).toBe(true);
    const [b] = sim.state.bolts;
    const time = (sight.x - b.x) / b.vx;
    const projected = new Vector3(b.x + b.vx * time, b.h! + b.vh! * time, b.y + b.vy * time).project(camera);
    expect(projected.x).toBeCloseTo(0, 8);
    expect(projected.y).toBeCloseTo(0, 8);
  });
  it('aims at the flat projectile reticle, converging with the shoulder offset, never an enemy', () => {
    const sameSide = planarReticle({ x: 10, y: 20 }, 0, { x: 10.48, z: 23 });
    expect(sameSide.x).toBeCloseTo(10.48);
    expect(sameSide.y).toBeCloseTo(13);
    expect(sameSide.aim).toBeCloseTo(Math.atan2(-7, .48));
    const opposite = planarReticle({ x: 10, y: 20 }, Math.PI, { x: 9.52, z: 17 });
    expect(opposite.x).toBeCloseTo(9.52);
    expect(opposite.y).toBeCloseTo(27);
    expect(opposite.aim).toBeCloseTo(Math.atan2(7, -.48));
  });
});
