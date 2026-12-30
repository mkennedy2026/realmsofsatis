/**
 * The host program: run this on one computer and everyone plays on it. It serves the built game
 * to browsers and runs the rules for them all. `npm run host` builds the game and starts it.
 */
import { gzip } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room, type Send } from '../src/net/room';
import type { ToHost } from '../src/net/protocol';
import type { SimEvent } from '../src/sim/types';
import { Accounts } from './accounts';
import { playableRealm } from '../src/sim/dungeon/levels';
import { TICK_RATE } from '../src/sim/world';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = process.env.SATIS_DIST ? normalize(process.env.SATIS_DIST) : join(root, 'dist');
const port = Number(process.env.PORT) || 8080;
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };

if (!existsSync(join(dist, 'index.html'))) {
  console.error('The game has not been built. Run: npm run host');
  process.exit(1);
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** A new one each time, unless the same link is to go on working after a restart. */
const hostKey = /^[a-f0-9]{12}$/.test(process.env.SATIS_HOST_KEY ?? '') ? process.env.SATIS_HOST_KEY! : randomBytes(6).toString('hex');
const accounts = new Accounts(process.env.SATIS_SAVES || join(root, 'saves', 'accounts.json'));
const room = new Room(version, hostKey, undefined, playableRealm(process.env.SATIS_REALM), accounts, process.env.SATIS_BOSS === '1');
/** Who is signed in now: one seat to an account. */
const present = new Set<string>();

const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/party.json') {
    res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ version }));
  }
  let file: string;
  try {
    file = normalize(join(dist, decodeURIComponent(path === '/' ? '/index.html' : path)));
  } catch {
    file = '';
  }
  // Nothing outside the built game is ever handed out.
  if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const bytes = readFileSync(file);
  const headers = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': path === '/' || path.endsWith('.html') ? 'no-store' : 'max-age=3600', vary: 'Accept-Encoding' };
  // Packed mesh JSON is mostly base64. Compress off the simulation thread, never recompress WebP.
  if (bytes.length > 32768 && /\.(json|js)$/.test(file) && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] ?? '')) {
    return gzip(bytes, { level: 3 }, (error, data) => {
      res.writeHead(200, error ? headers : { ...headers, 'content-encoding': 'gzip' });
      res.end(error ? bytes : data);
    });
  }
  res.writeHead(200, headers);
  res.end(bytes);
});

const sockets = new WebSocketServer({ server, path: '/party', maxPayload: 16 * 1024, perMessageDeflate: { threshold: 256 } });
sockets.on('connection', (socket) => {
  /** What happened while this line was too full to be sent the world. Null while it is keeping up. */
  let missed: SimEvent[] | null = null;
  const send: Send = (message) => {
    if (socket.readyState !== socket.OPEN) return;
    // Someone whose line has given out altogether is let go rather than left to fill the memory.
    if (socket.bufferedAmount > 8_000_000) return socket.terminate();
    if (message.t === 'state') {
      // A slow line is passed over until it has caught up, then told everything at once.
      if (socket.bufferedAmount > 200_000) return void (missed ??= []).push(...message.events);
      if (missed) {
        message = room.whole([...missed, ...message.events]);
        missed = null;
      }
    }
    socket.send(JSON.stringify(message));
  };
  let name = '';
  let asking = false;
  let failures = 0;
  const signIn = async (message: Extract<ToHost, { t: 'signin' }>) => {
    if (asking || name) return;
    // Guessing at passwords is not to be made easy.
    if (failures >= 6) return send({ t: 'unsigned', why: 'often' });
    asking = true;
    const signed = await accounts.signIn(message);
    asking = false;
    if (socket.readyState !== socket.OPEN) return;
    if (!signed.ok) {
      failures++;
      return send({ t: 'unsigned', why: signed.why });
    }
    if (present.has(signed.name)) return send({ t: 'unsigned', why: 'playing' });
    present.add((name = signed.name));
    send({ t: 'signed', name, key: signed.key, profile: signed.profile });
    console.log(`${name} signed in.`);
  };
  socket.on('message', (data) => {
    try {
      const message = JSON.parse(String(data)) as ToHost;
      if (typeof message !== 'object' || !message) return;
      if (message.t === 'signin') void signIn(message).catch((e) => console.error('Signing in failed:', e instanceof Error ? e.message : e));
      else if (!name) return;
      else if (message.t === 'save') accounts.save(name, message.profile);
      // The seat goes by the account, so that coming back is coming back as the same person.
      else room.receive(send, message.t === 'hello' ? { ...message, token: name } : message);
    } catch (e) {
      console.error('A message could not be used:', e instanceof Error ? e.message : e);
    }
  });
  socket.on('close', () => {
    present.delete(name);
    room.leave(send);
    if (name) console.log(`${name} left.`);
  });
  socket.on('error', () => socket.terminate());
});

// The game keeps to its own clock, catching up if a timer comes late.
let next = performance.now();
setInterval(() => {
  const now = performance.now();
  if (now - next > 250) next = now;
  while (next <= now) {
    room.tick();
    next += 1000 / TICK_RATE;
  }
}, 1000 / TICK_RATE / 2);

// Closing the window ends the run for everyone, but not what they learned in it.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    try {
      room.close();
    } catch (e) {
      console.error('The last of the experience could not be saved:', e instanceof Error ? e.message : e);
    }
    process.exit(0);
  });
}

server.listen(port, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => `http://${n!.address}:${port}/`);
  console.log(`\nRealms of Satis ${version} is being hosted. Leave this window open while you play.\n`);
  console.log(`  Your link (you are the host):  http://localhost:${port}/?host=${hostKey}`);
  console.log(`  To host from your phone:       ${lan.map((a) => `${a}?host=${hostKey}`).join('  or  ') || 'no network found'}`);
  console.log(`  Friends on the same Wi-Fi:     ${lan.join('  or  ') || 'no network found'}`);
  console.log(`  Friends elsewhere:             in a second window run  cloudflared tunnel --url http://localhost:${port}`);
  console.log('                                 and send them the link it prints.\n');
});
