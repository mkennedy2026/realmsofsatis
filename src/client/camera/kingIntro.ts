import { Vector3 } from 'three';
import { ENEMIES } from '../../sim/data/enemies';
import { inRoom } from '../../sim/senses';
import type { EnemyState, WorldState } from '../../sim/types';
import type { CollisionMap } from '../../sim/collision';
import type { Dungeon } from '../../sim/dungeon/types';
import { followCamera } from './shoulder';
import type { CameraClearance } from './clearance';

export function kingIntroFor(state: WorldState, dungeon: Dungeon, eye: { id: number; x: number; y: number }): EnemyState | undefined {
  if (state.phase !== 'playing') return;
  const makingAnEntrance = state.enemies.filter(e => ENEMIES[e.type].boss && e.action === 'intro' && e.intro > 0);
  const inside = (e: EnemyState, inset = 0) => inRoom(dungeon.rooms[e.roomId], eye.x, eye.y, inset);
  return makingAnEntrance.find(e => inside(e))
    ?? makingAnEntrance.find(e => e.targetId === eye.id)
    // Guests at the raised entrance can see the same cut without restarting its clock.
    ?? makingAnEntrance.find(e => inside(e, -6));
}

/** A front-quarter cut, swept from the reveal mark against the same solids as the follow boom. */
export function kingIntroShot(king: EnemyState, at: { x: number; y: number }, map: CollisionMap, clearance: CameraClearance, aspect: number) {
  const longReveal = king.type === 'kingdong' || king.type === 'dutchman'; // Hammer overhead or descending from 2.35 m up.
  const target = new Vector3(at.x, longReveal ? 2.35 : 1.55, at.y);
  let distance = longReveal ? Math.max(6.7, Math.min(10, 4.8 / aspect)) : Math.max(4.8, Math.min(9, 4.8 / aspect));
  let front = king.facing - Math.PI / 2;
  if (king.type === 'twin') {
    // Both start from their fixed marks. Look across their line, not along it, so neither upstages the other.
    const mate = map.dungeon.enemySpawns.find(e => e.roomId === king.roomId && e.type === 'twin' && (e.x !== king.homeX || e.y !== king.homeY));
    if (mate) {
      const dx = mate.x - king.homeX, dy = mate.y - king.homeY;
      target.x += dx / 2;
      target.z += dy / 2;
      front = Math.atan2(dy, dx);
      if (Math.cos(front - (king.facing - Math.PI / 2)) < 0) front += Math.PI;
      distance = Math.max(distance, (Math.hypot(dx, dy) + 1.7) / (aspect * 0.87));
    }
  }
  const solids = clearance.near(map, target, distance);
  let best: ReturnType<typeof followCamera> | undefined;
  for (const angle of [-0.25, 0.25, 0, -0.6, 0.6, -1, 1, -1.5, 1.5, Math.PI]) {
    const eye = followCamera(target, front + angle, -0.085, distance, solids);
    if (!best || eye.distance > best.distance) best = eye;
    if (eye.distance >= distance - 0.05) break;
  }
  return { position: best!.position, target };
}
