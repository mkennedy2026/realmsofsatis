import { expect, it, vi } from 'vitest';
import { Game } from '../src/client/game';
import { Controls } from '../src/client/input/controls';
import { OnlineSession } from '../src/net/online';
import type { ToHost } from '../src/net/protocol';
import { Room, type Send } from '../src/net/room';
import { headOf } from '../src/sim/aim';
import { NO_INPUT, type SimEvent } from '../src/sim/types';

type Input = Extract<ToHost, { t: 'input' }>;

it('sends camera-relative movement and aim to the host, then neutral input when capture is lost', () => {
  vi.stubGlobal('document', { hidden: false });
  try {
    const room = new Room('v', 'key', () => 1);
    const sent: Input[] = [];
    function join(isHost: boolean) {
      const session: OnlineSession = new OnlineSession({ send: message => {
        if (!isHost && message.t === 'input') sent.push(message);
        room.receive(send, message);
      } });
      const send: Send = message => session.receive(JSON.parse(JSON.stringify(message)));
      room.receive(send, { t: 'hello', version: 'v', token: isHost ? 'host' : 'friend', hostKey: isHost ? 'key' : undefined, classId: isHost ? 'knight' : 'archer' });
      return session;
    }
    const host = join(true), guest = join(false);
    host.restart('knight');
    expect(guest.host).toBe(false);
    const player = room.state.players.find(p => p.playerId === guest.localId)!;
    const from = { x: player.x, y: player.y };
    const presses = { attack: false, block: false, dodge: false, drink: false, ability: false, use: false };
    const controls = Object.assign(Object.create(Controls.prototype) as Controls, {
      down: new Set(['KeyW']), menuOpen: false, touch: false, choice: -1,
      fingers: Object.fromEntries(Object.keys(presses).map(key => [key, null])), latch: presses,
    });
    const project = vi.fn((_x: number, _height: number, _y: number) => ({ x: 640, y: 360, z: 0 }));
    const drawReticle = vi.fn();
    const orbit = { locked: true, view: { yaw: Math.PI / 2, pitch: 0 }, distance: 0.4, sync: vi.fn(), drawReticle };
    const view = {
      stage: { camera: { position: { x: from.x - 3, y: 1.47, z: from.y + 0.48 } }, width: 1280, height: 720, project },
      setShoulder: vi.fn(), prepareShoulder: vi.fn(), update: vi.fn(), render: vi.fn(),
    };
    const game: Game = Object.assign(Object.create(Game.prototype), {
      online: guest, session: guest, view, controls, mouseLook: orbit, started: true, audio: { update: vi.fn() }, hud: { update: vi.fn() }, react: vi.fn(),
    });
    game.step(1 / 60);
    expect(view.prepareShoulder).toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    const [{ input }] = sent;
    expect(input.moveX).toBeCloseTo(1);
    expect(input.moveY).toBeCloseTo(0);
    expect(input.sight?.h).toBeCloseTo(1.47);
    expect(Math.atan2(input.sight!.y - from.y, input.sight!.x - from.x)).toBeCloseTo(input.aim, 1);
    expect(project).not.toHaveBeenCalled();
    expect(drawReticle).toHaveBeenLastCalledWith({ x: 640, y: 360, z: 0 }, 1280, 720);
    room.tick();
    expect(player.x).toBeGreaterThan(from.x);
    expect(player.y).toBeCloseTo(from.y);
    expect(player.facing).toBeCloseTo(input.aim);

    orbit.locked = false;
    game.step(1 / 60);
    expect(sent).toHaveLength(2);
    expect(sent[1].input).toMatchObject({ moveX: 0, moveY: 0, attack: false });
    expect(sent[1].input).not.toHaveProperty('sight');
    expect(drawReticle).toHaveBeenLastCalledWith(null, 1280, 720);
    const stopped = player.x;
    room.tick();
    expect(player.x).toBeCloseTo(stopped);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('relays an authoritative pitched arrow and its headshot back to the guest', () => {
  const room = new Room('v', 'key', () => 1);
  const events: SimEvent[] = [];
  function join(host: boolean) {
    const session: OnlineSession = new OnlineSession({ send: (m) => room.receive(send, JSON.parse(JSON.stringify(m))) });
    const send: Send = (m) => {
      const wire = JSON.parse(JSON.stringify(m)) as typeof m;
      if (!host && wire.t === 'state') events.push(...wire.events);
      session.receive(wire);
    };
    room.receive(send, { t: 'hello', version: 'v', token: host ? 'host' : 'guest', hostKey: host ? 'key' : undefined, classId: host ? 'knight' : 'archer' });
    return session;
  }
  const host = join(true), guest = join(false);
  host.restart('knight');
  const me = room.state.players.find((p) => p.playerId === guest.localId)!;
  const foe = room.state.enemies.find((e) => e.type === 'skeleton')!;
  const camp = guest.dungeon.rooms.find((r) => me.x >= r.x0 && me.x <= r.x1 && me.y >= r.y0 && me.y <= r.y1)!;
  const x = camp.x0 + 2, y = Math.floor((camp.y0 + camp.y1) / 2) + 0.5;
  Object.assign(me, { x, y, facing: 0 });
  Object.assign(foe, { x: x + 5, y, facing: Math.PI });
  const { x: hx, y: hy, h } = headOf(foe)!;
  const sight = { x: hx, y: hy, h };
  expect(guest.map.clearShot(x, y, hx, hy)).toBe(true);
  let sawFlight = false;
  for (let i = 0; i < 55; i++) {
    for (const e of room.state.enemies) Object.assign(e, { cooldown: 9, think: 9, trick: 9, targetId: null });
    guest.update(1 / 60, { ...NO_INPUT, attack: i === 0, sight });
    room.tick();
    const flying = guest.state.bolts.find((b) => b.ownerId === me.id);
    if (flying) {
      expect(flying.from?.x).toBeGreaterThan(me.x);
      expect(flying.vh).toBeGreaterThan(0);
      sawFlight = true;
    }
  }
  expect(sawFlight).toBe(true);
  expect(events.filter((e) => e.type === 'headshot')).toMatchObject([{ actorId: me.id, targetId: foe.id, times: 1.5 }]);
});
