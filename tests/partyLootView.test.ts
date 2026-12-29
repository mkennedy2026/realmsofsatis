import { it, expect, vi } from 'vitest';
import { Fixtures } from '../src/client/world/fixtures';
import { Phials } from '../src/client/world/phials';
import type { Marks } from '../src/client/world/marks';
import { Hud } from '../src/client/hud/hud';
import { arena } from './arena';

it('shows personal coin gains only to their recipient, and shared gains to the party', () => {
  const me = { id: 2, action: 'idle' };
  const hud = { world: { session: {}, me: () => me }, float: vi.fn() };
  for (const actorId of [7, 2, -1]) {
    Reflect.get(Hud.prototype, 'onSim').call(hud, { type: 'coins', actorId, amount: actorId === -1 ? 8 : 3, x: 4, y: 5 });
  }
  expect(hud.float.mock.calls.map(([text]) => text)).toEqual(['+3', '+8']);
});

it('neither shows nor warns about someone else’s reserved flask', () => {
  const { sim: { state }, me } = arena();
  state.phials = [{ id: 3, x: me.x, y: me.y, tick: 0, for: 7 }];
  const hud = { announce: vi.fn(), refusal: () => 'Full' };
  me.flasks = me.flaskCap;
  Reflect.get(Hud.prototype, 'mindPhials').call(hud, state, me, true);
  expect.soft(hud.announce).not.toHaveBeenCalled();
  const phials = new Phials();
  const marks = { shining: () => ({ gleam: vi.fn() }) } as unknown as Marks;
  const update = (id: number) => phials.update(state, 0, 0, { x0: 0, y0: 0, x1: 32, y1: 32 }, marks, id);
  update(7);
  expect(phials.group.children).toHaveLength(1);
  update(me.id);
  expect(phials.group.children).toHaveLength(0);
});

it('removes reserved drops when changing player and never draws another share', () => {
  const mesh = {removeFromParent:vi.fn()};
  const f = {drops:new Map([[3,{mesh}]]),lay:vi.fn()};
  Reflect.get(Fixtures.prototype,'showDrops').call(f,{drops:[{item:{id:3},for:7}]},0,0,{}, {}, {}, 2);
  expect(mesh.removeFromParent).toHaveBeenCalledOnce();
  expect(f.lay).not.toHaveBeenCalled();
});
it('restores an outstanding choice on reconnect without a replayed event',()=>{
  const h={world:{paused:false},show:vi.fn(),menu:{},screen:'none'};
  const me={action:'idle',offer:['first'],rerolls:2};
  Reflect.get(Hud.prototype,'restoreOffer').call(h,me,'playing');
  expect(h.show).toHaveBeenCalledWith('boon');
  expect(h.menu).toMatchObject({offer:me.offer,rerolls:2});
});
