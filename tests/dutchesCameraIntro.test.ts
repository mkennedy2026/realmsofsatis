import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { CameraClearance } from '../src/client/camera/clearance';
import { kingIntroFor, kingIntroShot } from '../src/client/camera/kingIntro';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { OnlineSession } from '../src/net/online';
import { Room, type Send } from '../src/net/room';
import { NO_INPUT } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena } from './arena';

it('cuts to the Dutchman for both the entrant and the trailing guest, including on reconnect', () => {
  const room = new Room('v', 'key', () => 12345);
  function join(index: number) {
    const session: OnlineSession = new OnlineSession({ send: message => room.receive(send, message) });
    const send: Send = message => session.receive(JSON.parse(JSON.stringify(message)));
    room.receive(send, { t: 'hello', version: 'v', token: `player${index}`, hostKey: index === 0 ? 'key' : undefined, classId: 'knight' });
    return { session, send };
  }
  const host = join(0), guest = join(1);
  host.session.restart('knight');
  const boss = room.state.enemies.find(e => e.type === 'dutchman')!;
  const d = host.session.dungeon;
  const hall = d.rooms[boss.roomId];
  const gate = d.barriers.find(b => b.kind === 'gate')!;
  const bar = d.barriers.find(b => b.kind === 'bars' && b.roomId === hall.id)!;
  room.state.opened.push(gate.id);
  const x = (bar.x0 + bar.x1 + 1) / 2;
  const [leader, trailing] = room.state.players;
  Object.assign(leader, { x, y: hall.y1 + 1.2 });
  Object.assign(trailing, { x, y: hall.y1 + 2.7 });
  room.tick();
  expect(boss.action).not.toBe('intro');
  for (let i = 0; i < 30 && boss.action !== 'intro'; i++) {
    host.session.update(1 / 60, { ...NO_INPUT, moveY: -1 });
    room.tick();
  }
  expect(boss.action).toBe('intro');
  expect(kingIntroFor(room.state, d, leader)).toBe(boss);
  expect(kingIntroFor(room.state, d, trailing)).toBe(boss);
  expect(kingIntroFor(room.state, d, { id: 100, ...d.playerSpawns[0] })).toBeUndefined();
  const left = boss.intro;
  room.leave(guest.send);
  for (let i = 0; i < 12; i++) room.tick();
  const rejoined = join(1).session;
  const me = rejoined.state.players.find(p => p.playerId === rejoined.localId)!;
  expect(kingIntroFor(rejoined.state, rejoined.dungeon, me)?.intro).toBe(boss.intro);
  expect(boss.intro).toBeLessThan(left);
});

it('keeps the full descending Dutchman in view, independent of player aim', () => {
  const sim = new Simulation(buildDutchesDungeon(1), 1);
  const boss = sim.state.enemies.find(e => e.type === 'dutchman')!;
  const hero = sim.addPlayer('local');
  Object.assign(hero, { x: boss.x, y: boss.y + 8 });
  sim.step({});
  const intro = kingIntroFor(sim.state, sim.dungeon, hero);
  expect(intro).toBe(boss);
  for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
    const camera = new PerspectiveCamera(57, aspect);
    const shot = kingIntroShot(intro!, boss, sim.map, new CameraClearance(sim.dungeon), aspect);
    camera.position.copy(shot.position);
    camera.lookAt(shot.target);
    camera.updateMatrixWorld(true);
    for (const height of [0, 4.7]) {
      const at = new Vector3(boss.x, height, boss.y).project(camera);
      expect(Math.abs(at.x)).toBeLessThan(0.4);
      expect(Math.abs(at.y)).toBeLessThan(0.86);
    }
  }
  for (let i = 0; i < 300; i++) sim.step({});
  expect(kingIntroFor(sim.state, sim.dungeon, hero)).toBeUndefined();
});

it.each(['warlord', 'bonecaller', 'minerboss'] as const)('shows %s lair entrances from the shoulder-camera cut', type => {
  const s = arena({ role: 'lair', at: { x: 18, y: 15 }, foes: [[type, 18, 8]] });
  s.step(0.1);
  expect(kingIntroFor(s.sim.state, s.d, s.me)).toBe(s.foes[0]);
});

it('frames both Iron Court twins in the same cut', () => {
  const s = arena({ role: 'lair', at: { x: 18, y: 15 }, foes: [['twin', 14, 9], ['twin', 22, 9]] });
  s.step(0.1);
  const first = kingIntroFor(s.sim.state, s.d, s.me);
  expect(first).toBe(s.foes[0]);
  for (const aspect of [1, 16 / 9]) {
    const camera = new PerspectiveCamera(57, aspect);
    const shot = kingIntroShot(first!, first!, s.sim.map, new CameraClearance(s.d), aspect);
    camera.position.copy(shot.position);
    camera.lookAt(shot.target);
    camera.updateMatrixWorld(true);
    for (const boss of s.foes) for (const height of [0, 3]) {
      const at = new Vector3(boss.x, height, boss.y).project(camera);
      expect(Math.abs(at.x)).toBeLessThan(0.9);
      expect(Math.abs(at.y)).toBeLessThan(0.94);
    }
  }
});
