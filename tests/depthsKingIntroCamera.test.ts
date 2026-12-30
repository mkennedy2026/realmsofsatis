import { expect, it, vi } from 'vitest';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { LocalSession } from '../src/net/session';
import { Stage } from '../src/client/world/stage';
import { CameraClearance } from '../src/client/camera/clearance';
import { kingIntroFor, kingIntroShot } from '../src/client/camera/kingIntro';
import type { PlayerInput } from '../src/sim/types';

const idle: PlayerInput = { moveX: 0, moveY: 0, aim: -Math.PI / 2, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: -1, order: null };

it('frames the full King entrance independently of player aim', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(105.5 / 0x7fffffff);
  const session = new LocalSession(2, 'archer');
  random.mockRestore();
  const [hero] = session.state.players;
  const king = session.state.enemies.find(e => e.type === 'kingdong')!;
  const hall = session.dungeon.rooms[king.roomId];
  session.state.opened = session.dungeon.barriers.filter(b => b.kind === 'gate').map(b => b.id);
  Object.assign(hero, { x: king.x, y: hall.y1 + 0.5 });
  session.update(1 / 30, idle);
  expect(kingIntroFor(session.state, session.dungeon, hero)).toBe(king);
  const clear = new CameraClearance(session.dungeon);
  const stage = Object.assign(Object.create(Stage.prototype) as Stage, { camera: new PerspectiveCamera(57, 4 / 3), scene: new Scene() });
  const shot = kingIntroShot(king, king, session.map, clear, stage.camera.aspect);
  const shoulder = { pivot: new Vector3(hero.x, 1.47, hero.y), yaw: Math.PI, pitch: 0, distance: 4, solids: [] };
  stage.prepareShoulder(shoulder, 0, shot);
  expect(stage.camera.position.toArray()).toEqual(shot.position.toArray());
  expect(stage.camera.position.distanceTo(new Vector3(king.x, 2.3, king.y))).toBeGreaterThan(4);
  for (const height of [0, 4.7]) {
    const at = new Vector3(king.x, height, king.y).project(stage.camera);
    expect(Math.abs(at.x)).toBeLessThan(0.4);
    expect(Math.abs(at.y)).toBeLessThan(1);
    expect(Math.abs(at.z)).toBeLessThan(1);
  }
  for (let i = 0; i < 150 && king.action === 'intro'; i++) session.update(1 / 30, idle);
  expect(kingIntroFor(session.state, session.dungeon, hero)).toBeUndefined();
  stage.prepareShoulder(shoulder, 0);
  expect(stage.camera.getWorldDirection(new Vector3()).z).toBeCloseTo(1);
});