import { expect, it, vi } from 'vitest';
import { Game } from '../src/client/game';
import { Controls } from '../src/client/input/controls';
import { OnlineSession } from '../src/net/online';
import type { ToHost } from '../src/net/protocol';
import { Room, type Send } from '../src/net/room';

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
      stage: { camera: { position: { x: from.x - 3, z: from.y + 0.48 } }, width: 1280, height: 720, project },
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
    expect(input.aim).toBeCloseTo(Math.atan2(0.48, 7));
    const [[x, height, y]] = project.mock.calls;
    expect(height).toBe(1.12);
    expect(Math.atan2(y - from.y, x - from.x)).toBeCloseTo(input.aim);
    expect(drawReticle).toHaveBeenLastCalledWith({ x: 640, y: 360, z: 0 }, 1280, 720);
    room.tick();
    expect(player.x).toBeGreaterThan(from.x);
    expect(player.y).toBeCloseTo(from.y);
    expect(player.facing).toBeCloseTo(input.aim);

    orbit.locked = false;
    game.step(1 / 60);
    expect(sent).toHaveLength(2);
    expect(sent[1].input).toMatchObject({ moveX: 0, moveY: 0, attack: false });
    expect(drawReticle).toHaveBeenLastCalledWith(null, 1280, 720);
    const stopped = player.x;
    room.tick();
    expect(player.x).toBeCloseTo(stopped);
  } finally {
    vi.unstubAllGlobals();
  }
});
