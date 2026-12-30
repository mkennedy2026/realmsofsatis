import { expect, it } from 'vitest';
import { Box3, Group, InstancedMesh, Vector3 } from 'three';
import { KingChains } from '../src/client/world/kingChains';
import { CHAINS } from '../src/sim/kingSpecials';
import { LocalSession } from '../src/net/session';

it('marks nothing on the floor and draws thick links with a hook at the simulated destination', () => {
  const session = new LocalSession(2, 'archer');
  const [hero] = session.state.players;
  const king = session.state.enemies.find(e => e.type === 'kingdong')!;
  Object.assign(hero, { x: king.x + 4, y: king.y + 3 });
  king.action = 'kingSpecial';
  king.special = { kind: 'chains', phase: 'warn', target: hero.id, facing: 0 };
  const shown = [{ e: king, x: king.x, y: king.y, figure: null }];
  const world = new Group();
  const art = new KingChains(world);
  art.update(shown, session.state);

  const meet = CHAINS.windup + CHAINS.travel;
  king.special = { ...king.special, phase: 'active', chains: [{ target: hero.id, x: hero.x, y: hero.y, meet, caught: false, tried: false }] };
  king.actionTime = meet;
  art.update(shown, session.state);
  const links = world.getObjectByName('King Dong chain links') as InstancedMesh;
  expect(links.count).toBeGreaterThan(6);
  links.geometry.computeBoundingBox();
  const link = links.geometry.boundingBox!;
  expect(link.getSize(new Vector3()).x).toBeGreaterThan(0.48);
  const head = world.getObjectByName('King Dong chain hook')!;
  expect(head.visible).toBe(true);
  expect([head.position.x, head.position.z]).toEqual([hero.x, hero.y]);
  expect(new Box3().setFromObject(head).getSize(new Vector3()).length()).toBeGreaterThan(0.85);

  king.action = 'idle';
  art.update(shown, session.state);
  expect(head.visible).toBe(false);
  expect(links.count).toBe(0);
  art.dispose();
});