import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  CAMERA_CLEARANCE, DEFAULT_CAMERA_PITCH, followCamera, followDistance, lookDirection,
} from '../src/client/camera/shoulder';

describe('third-person camera basis', () => {
  it('faces -Z at rest and turns toward +X with positive yaw', () => {
    expect(lookDirection(0, 0).distanceTo(new Vector3(0, 0, -1))).toBeCloseTo(0);
    expect(lookDirection(Math.PI / 2, 0).distanceTo(new Vector3(1, 0, 0))).toBeCloseTo(0);
  });

  it.each([-0.6, 0.6])('uses pitch %s without changing the direction length', (pitch) => {
    const direction = lookDirection(0.3, pitch);
    expect(direction.y).toBeCloseTo(Math.sin(pitch));
    expect(direction.length()).toBeCloseTo(1);
  });

  it('maps the clamped slider to meters of follow distance', () => {
    expect(followDistance(-1)).toBeCloseTo(2.8);
    expect(followDistance(0.5)).toBeCloseTo(5.4);
    expect(followDistance(2)).toBeCloseTo(8);
  });
});

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));

describe('third-person follow camera', () => {
  const pivot = new Vector3(0, 1.3, 0);

  it('moves the camera physically while keeping shoulder offset and view direction fixed', () => {
    const near = followCamera(pivot, 0, DEFAULT_CAMERA_PITCH, followDistance(0), []);
    const far = followCamera(pivot, 0, DEFAULT_CAMERA_PITCH, followDistance(1), []);
    expect(near.position.x).toBeGreaterThan(0);
    expect(near.position.x).toBeCloseTo(far.position.x);
    expect(near.position.distanceTo(pivot)).toBeCloseTo(2.8);
    expect(far.position.distanceTo(pivot)).toBeCloseTo(8);
    expect(near.direction.distanceTo(far.direction)).toBeCloseTo(0);
    expect(near.direction.y).toBeCloseTo(Math.sin(-0.12));
  });

  it('retracts immediately at a back wall and extends gradually after it clears', () => {
    const wall = box(-2, 0, 1.4, 2, 3, 1.8);
    const blocked = followCamera(pivot, 0, 0, 4, [wall], 4, 0);
    expect(blocked.position.z).toBeLessThan(1.4 - CAMERA_CLEARANCE);
    expect(blocked.distance).toBeGreaterThan(0);
    const next = followCamera(pivot, 0, 0, 4, [], blocked.distance, 1 / 60);
    expect(next.distance).toBeGreaterThan(blocked.distance);
    expect(next.distance).toBeLessThan(4);
    const nextTwice = followCamera(pivot, 0, 0, 4, [], next.distance, 1 / 60);
    const doubleStep = followCamera(pivot, 0, 0, 4, [], blocked.distance, 1 / 30);
    expect(nextTwice.distance).toBeCloseTo(doubleStep.distance);
    expect(followCamera(pivot, 0, 0, 4, [], next.distance, 1).distance).toBeCloseTo(4, 3);
  });

  it.each([-0.55, 0.55])('keeps clearance from ceiling/floor with pitch %s', (pitch) => {
    const ceiling = box(-5, 2.05, -5, 5, 2.4, 5);
    const floor = box(-5, 0.2, -5, 5, 0.55, 5);
    const camera = followCamera(pivot, 0, pitch, 4, [ceiling, floor]);
    expect(camera.position.y).toBeLessThan(ceiling.min.y - CAMERA_CLEARANCE);
    expect(camera.position.y).toBeGreaterThan(floor.max.y + CAMERA_CLEARANCE);
    expect(camera.distance).toBeGreaterThan(0);
    expect(camera.distance).toBeLessThan(4);
  });

  it('retracts at a corner a center-only ray would miss', () => {
    const clear = followCamera(pivot, 0, 0, 4, []);
    const corner = box(clear.position.x + 0.05, 1, 2.05, 1.5, 1.6, 2.7);
    const camera = followCamera(pivot, 0, 0, 4, [corner]);
    expect(corner.distanceToPoint(camera.position)).toBeGreaterThan(CAMERA_CLEARANCE);
    expect(camera.distance).toBeLessThan(clear.distance);
    expect(camera.distance).toBeGreaterThan(0);
  });

  it('compresses the shoulder without collapsing the boom along a nearby side wall', () => {
    const side = box(0.1, 0, -5, 1, 3, 5);
    const camera = followCamera(pivot, 0, 0, 4, [side]);
    expect(side.distanceToPoint(camera.position)).toBeGreaterThan(CAMERA_CLEARANCE);
    expect(camera.distance).toBeGreaterThan(3.5);
  });

  it('moves the anchor out of overlapping camera clearance boxes', () => {
    const side = box(0.1, 0, -5, 1, 3, 5);
    const ceiling = box(-5, 1.41, -5, 5, 2.4, 5);
    const camera = followCamera(pivot, 0, 0, 4, [side, ceiling]);
    for (const solid of [side, ceiling]) {
      expect(solid.distanceToPoint(camera.position)).toBeGreaterThan(CAMERA_CLEARANCE);
    }
    expect(pivot.toArray()).toEqual([0, 1.3, 0]);
  });
});
