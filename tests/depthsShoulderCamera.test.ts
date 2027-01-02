import { expect, it } from 'vitest';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { Stage } from '../src/client/world/stage';
import { heroThinAt, WorldView } from '../src/client/world/view';
import { lookDirection } from '../src/client/camera/shoulder';
import { turnShoulderLook } from '../src/client/camera/shoulderInput';
import { CollisionMap } from '../src/sim/collision';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';

// No WebGL context needed for the real camera, projection and cull paths.
function stageAt(aspect = 16 / 9): Stage {
  return Object.assign(Object.create(Stage.prototype), {
    camera: new PerspectiveCamera(28, aspect, 1.5, 90), look: new Vector3(), dist: 20,
    width: 900 * aspect, height: 900, ray: new Raycaster(), plane: new Plane(new Vector3(0, 1, 0)),
  });
}

it('uses the approved lens and points the actual render camera where the player aims', () => {
  const stage = stageAt();
  const pivot = new Vector3(10, 1.47, 10), yaw = 1.4, pitch = -0.2;
  stage.prepareShoulder({ pivot, yaw, pitch, distance: 3.5, solids: [] }, 1 / 60);
  expect(stage.camera.fov).toBe(57);
  expect(stage.camera.near).toBe(0.065);
  expect(stage.camera.position.distanceTo(pivot)).toBeCloseTo(3.5);
  const direction = lookDirection(yaw, pitch);
  const target = stage.camera.position.clone().addScaledVector(direction, 6);
  const projected = stage.project(target.x, target.y, target.z);
  expect(projected.x).toBeCloseTo(stage.width / 2);
  expect(projected.y).toBeCloseTo(stage.height / 2);
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(), stage.camera);
  expect(ray.ray.direction.distanceTo(direction)).toBeLessThan(1e-10);
  const under = stage.under(projected.x, projected.y, target.y)!;
  expect(under.x).toBeCloseTo(target.x);
  expect(under.y).toBeCloseTo(target.z);
});

it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2, 2.28])('covers the current frustum at yaw %f without unbounded horizon culling', yaw => {
  const stage = stageAt();
  stage.prepareShoulder({ pivot: new Vector3(100, 1.47, 100), yaw, pitch: 0.12, distance: 4, solids: [] }, 1 / 60);
  const bounds = stage.view();
  for (const x of [-1, 0, 1]) for (const y of [-1, 1]) {
    const p = new Vector3(x, y, 1).unproject(stage.camera);
    expect(p.x).toBeGreaterThanOrEqual(bounds.x0);
    expect(p.x).toBeLessThanOrEqual(bounds.x1);
    expect(p.z).toBeGreaterThanOrEqual(bounds.y0);
    expect(p.z).toBeLessThanOrEqual(bounds.y1);
  }
  expect(bounds.x1 - bounds.x0).toBeLessThan(160);
  expect(bounds.y1 - bounds.y0).toBeLessThan(160);
  expect(stage.camera.far).toBeGreaterThanOrEqual(50);
});

it('shortens immediately against a wall, eases out, and restores the legacy projection on disable', () => {
  const stage = stageAt();
  const old = stage.view();
  const pivot = new Vector3(10, 1.47, 10);
  const wall = new Box3(new Vector3(8, 0, 11), new Vector3(12, 3, 12));
  stage.prepareShoulder({ pivot, yaw: 0, pitch: 0, distance: 4, solids: [wall] }, 1 / 60);
  const short = stage.camera.position.distanceTo(pivot);
  expect(short).toBeLessThan(1);
  stage.prepareShoulder({ pivot, yaw: 0, pitch: 0, distance: 4, solids: [] }, 1 / 60);
  expect(stage.camera.position.distanceTo(pivot)).toBeGreaterThan(short);
  expect(stage.camera.position.distanceTo(pivot)).toBeLessThan(4);
  stage.prepareShoulder(null, 1 / 60);
  expect([stage.camera.fov, stage.camera.near, stage.camera.far]).toEqual([28, 1.5, 90]);
  expect(stage.view()).toEqual(old);
  stage.prepareShoulder({ pivot, yaw: 0, pitch: 0, distance: 4, solids: [] }, 1 / 60);
  expect(stage.camera.position.distanceTo(pivot)).toBeCloseTo(4);
});

it('keeps the shoulder camera upright when mouse-look crosses the yaw wrap at either pitch limit', () => {
  const stage = stageAt();
  const pivot = new Vector3(10, 1.47, 10);
  for (const pitch of [-1.15, 1.16]) {
    const yaw = Math.PI - 0.002;
    stage.prepareShoulder({ pivot, yaw, pitch, distance: 8, solids: [] }, 1 / 60);
    const before = stage.camera.quaternion.clone();
    const next = turnShoulderLook({ yaw, pitch }, 2, 0);
    expect(next.yaw).toBeLessThan(0);
    stage.prepareShoulder({ pivot, ...next, distance: 8, solids: [] }, 1 / 60);
    expect(stage.camera.quaternion.angleTo(before)).toBeLessThan(0.01);
    expect(new Vector3(0, 1, 0).applyQuaternion(stage.camera.quaternion).y).toBeGreaterThan(0);
  }
});

it('thins the local hero as the boom is squeezed, so the view past them stays open', () => {
  expect(heroThinAt(4)).toBe(0);
  expect(heroThinAt(1.2)).toBeGreaterThan(0.3);
  expect(heroThinAt(0.5)).toBeGreaterThan(heroThinAt(1.2));
  expect(heroThinAt(0.1)).toBeLessThanOrEqual(0.85);
});

it('uses the current shoulder pose for effects and hides only the local figure whose body crosses the near rectangle', () => {
  const d = buildDongsDepths(105), map = new CollisionMap(d);
  const at = d.playerSpawns[0];
  const stage = stageAt();
  Object.assign(stage, { update() {}, look: new Vector3(at.x, 0, at.y) });
  const me = { ...at, id: 1, kind: 'player', action: 'dead' };
  const foe = { ...at, id: 2, kind: 'enemy', action: 'dead' };
  function figure() {
    const group = new Group();
    group.position.set(at.x, 0, at.y);
    const body = new Mesh(new BoxGeometry(0.3, 0.54, 0.3), new MeshBasicMaterial());
    body.position.y = 1.47;
    group.add(body);
    group.updateMatrixWorld(true);
    return { group, body, steps: [], update: () => { group.visible = true; group.updateMatrixWorld(true); } };
  }
  const player = figure(), enemy = figure();
  const pass = { update() {}, flames: [], lights: [], inWater: () => false };
  const marks = { begin() {}, end() {} };
  let cameraAtEffects: Vector3 | undefined;
  const view: WorldView = Object.assign(Object.create(WorldView.prototype), {
    stage, dungeon: d, figures: new Map([[1, player], [2, enemy]]), marks, over: marks, seconds: 0, traders: [],
    fixtures: pass, pieces: pass, bolts: pass, flames: pass, phials: pass, laid: pass, lava: pass,
    effects: { update: () => { cameraAtEffects = stage.camera.position.clone(); return []; }, ribbons: { end() {} } },
    underfoot() {},
  });
  const draw = (distance: number | null) => {
    view.setShoulder(distance === null ? null : { yaw: 0, pitch: 0, distance, map });
    view.update({ state: { players: [me], enemies: [foe], servants: [], hazards: [], things: [], bolts: [] }, me,
      at: (e: { x: number; y: number }) => e, boltAt: () => at, late: 0, lead: { x: 0, y: 0 } } as unknown as Parameters<WorldView['update']>[0], 1 / 60);
  };
  draw(0.13);
  expect(cameraAtEffects?.equals(stage.camera.position)).toBe(true);
  expect(cameraAtEffects?.x).toBeCloseTo(at.x + 0.13);
  expect(player.group.visible).toBe(false);
  expect(enemy.group.visible).toBe(true);
  player.body.position.x = -0.5; // Still close to the boom, but no longer crossing the near rectangle.
  draw(0.13);
  expect(player.group.visible).toBe(true);
  draw(null);
  expect(stage.camera.near).toBe(1.5);
});
