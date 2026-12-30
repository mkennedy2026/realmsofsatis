import { it, expect, vi } from 'vitest';
import { Fixtures } from '../src/client/world/fixtures';
import { Phials } from '../src/client/world/phials';
import type { Marks } from '../src/client/world/marks';
import { Hud } from '../src/client/hud/hud';
import { POWER_IDS } from '../src/sim/data/boons';
import { arena } from './arena';

it('animates alternate bars before the party entrance', () => {
  const s = arena({ locks: true, foes: [['bandit', 24, 10]], still: true, build: (b, room) => b.barrier('bars', 6, 11, 6, 14, room) });
  const other = s.sim.addPlayer('p2');
  const bars = s.d.barriers.map(({ id }) => ({ id, roomId: s.room, down: 0, falling: 0, mesh: { visible: false, position: { y: 0 } }, dye: { thin: { value: 0 } } }));
  const animate = () => Reflect.get(Fixtures.prototype, 'moveBars').call({ bars }, s.sim.state, 0.3);

  s.step(0.1);
  animate();
  expect(bars.map((b) => b.mesh.visible)).toEqual([false, true]);

  Object.assign(other, { x: 18, y: 8 });
  s.step(0.1);
  animate();
  expect(bars.map((b) => b.mesh.visible)).toEqual([true, true]);
});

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

it('keeps the merchant prompt for flasks and powers', () => {
  const prompt = Reflect.get(Hud.prototype, 'promptFor');
  const hud = { wareNote: () => 'A useful draught.' };
  const ask = (ware: { kind: string; price: number; id?: string }) => prompt.call(hud, { thing: { kind: 'ware', ware } }, { classId: 'knight' });
  expect(ask({ kind: 'flask', price: 10 })).toMatchObject({ text: expect.stringContaining('10 coins'), pad: 'BUY' });
  expect(ask({ kind: 'boon', price: 20, id: POWER_IDS[0] })).toMatchObject({ text: expect.stringContaining('20 coins'), pad: 'BUY' });
});

it('restores an outstanding choice on reconnect without a replayed event',()=>{
  const h={world:{paused:false},show:vi.fn(),menu:{},screen:'none'};
  const me={action:'idle',offer:['first'],rerolls:2};
  Reflect.get(Hud.prototype,'restoreOffer').call(h,me,'playing');
  expect(h.show).toHaveBeenCalledWith('boon');
  expect(h.menu).toMatchObject({offer:me.offer,rerolls:2});
});