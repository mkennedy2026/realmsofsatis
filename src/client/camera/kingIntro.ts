import { Vector3 } from 'three';
import { inRoom } from '../../sim/senses';
import type { EnemyState, WorldState } from '../../sim/types';
import type { CollisionMap } from '../../sim/collision';
import type { Dungeon } from '../../sim/dungeon/types';
import { followCamera } from './shoulder';
import type { CameraClearance } from './clearance';

export function kingIntroFor(state: WorldState, dungeon: Dungeon, eye: { id: number; x: number; y: number }): EnemyState | undefined {
  if (state.phase !== 'playing') return;
  return state.enemies.find(e => e.type === 'kingdong' && e.action === 'intro' && e.intro > 0 &&
    (e.targetId === eye.id || inRoom(dungeon.rooms[e.roomId], eye.x, eye.y)));
}

/** A cut to the king's front quarter. Sweep from his mark so no wall or pillar can bisect the shot. */
export function kingIntroShot(king: EnemyState, at: { x: number; y: number }, map: CollisionMap, clearance: CameraClearance, aspect: number) {
  const target = new Vector3(at.x, 2.35, at.y); // Leave room for the hammer above his head.
  const distance = Math.max(6.7, Math.min(10, 4.8 / aspect));
  const solids = clearance.near(map, target, distance);
  let best: ReturnType<typeof followCamera> | undefined;
  for (const angle of [-0.25, 0.25, 0, -0.6, 0.6, -1, 1]) {
    const yaw = king.facing + Math.PI / 2 + angle + Math.PI;
    const eye = followCamera(target, yaw, -0.085, distance, solids);
    if (!best || eye.distance > best.distance) best = eye;
    if (eye.distance >= distance - 0.05) break;
  }
  return { position: best!.position, target };
}
