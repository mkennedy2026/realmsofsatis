/**
 * The Windows app: one window with the game in it, and a second view over it for playing with
 * friends. Alone, the game is served from inside the app (app://game/), so saves stay put. Hosting
 * runs the host program and a Cloudflare quick tunnel; joining loads the game from the host.
 */
import { app, BaseWindow, clipboard, globalShortcut, ipcMain, net, protocol, screen, session, utilityProcess, WebContentsView, type IpcMainEvent, type UtilityProcess, type WebContents } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { codeOf, inviteAddress } from './address';
import { escapeRouter } from './escape';

/** Set by the automated checks: no window on screen, no sound, and the real mouse is never taken. */
const TEST = process.env.SATIS_TEST === '1';
const SOLO = 'app://game/index.html';
const PANEL = 'app://shell/panel.html';
const BAR = 72;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

interface State {
  mode: 'solo' | 'hosting' | 'joined';
  /** What of the second view shows: nothing, the whole window, or a strip along the top. */
  show: 'none' | 'menu' | 'bar';
  busy: string;
  error: string;
  /** For friends elsewhere. Empty if there is no tunnel. */
  code: string;
  link: string;
  /** Whether the rest of the internet can find the link yet. */
  ready: boolean;
  /** For friends on the same network. */
  lan: string;
  note: string;
}

const solo = (): State => ({ mode: 'solo', show: 'none', busy: '', error: '', code: '', link: '', ready: false, lan: '', note: '' });
let state = solo();
let window_: BaseWindow;
let game: WebContentsView;
let panel: WebContentsView;
/** The one web address the game view may be on, besides the app's own pages. */
let party = '';
let host: UtilityProcess | null = null;
let tunnel: ChildProcess | null = null;
/** Counts up each time a party starts or ends, so that late news of an old one is dropped. */
let round = 0;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.userAgentFallback = `${app.userAgentFallback} SatisDesktop`;

/** TEMPORARY: what happens to Esc and the mouse, to be taken out again. */
const note = (what: string): void => {
  try {
    appendFileSync(join(app.getPath('userData'), 'esc.log'), `${Date.now()} ${what}
`);
  } catch {
    // Never mind.
  }
};

const escape = escapeRouter({
  claim: (pressed) => {
    const got = !TEST && globalShortcut.register('Escape', () => {
      note('hotkey fired');
      pressed();
    });
    note(`hotkey claimed ${got}`);
    return got;
  },
  release: () => globalShortcut.unregister('Escape'),
  send: () =>
    void game.webContents.executeJavaScript(
      "for (const type of ['keydown', 'keyup']) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))",
    ),
});

function place(): void {
  const { width, height } = window_.getContentBounds();
  const bar = state.show === 'bar' ? BAR : 0;
  game.setBounds({ x: 0, y: bar, width, height: height - bar });
  panel.setVisible(state.show !== 'none');
  panel.setBounds({ x: 0, y: 0, width, height: state.show === 'menu' ? height : bar });
}

function tell(change: Partial<State>): void {
  const was = state.show;
  state = { ...state, ...change };
  place();
  panel.webContents.send('state', state);
  if (was !== state.show) (state.show === 'menu' ? panel : game).webContents.focus();
}

/**
 * Full screen as a game has it: the page asks for it and keeps Esc to itself, so that Chromium
 * neither leaves full screen nor takes the mouse away for good when Esc is pressed.
 */
function fullScreen(on = !window_.isFullScreen()): void {
  if (!on) {
    escape.kept(false);
    void game.webContents.executeJavaScript('navigator.keyboard?.unlock(); document.fullscreenElement ? document.exitFullscreen() : undefined', true).catch(() => {});
    window_.setFullScreen(false);
    return;
  }
  window_.setFullScreen(true);
  void game.webContents
    .executeJavaScript(
      "(async () => { try { await document.documentElement.requestFullscreen(); await navigator.keyboard.lock(['Escape']); return 'kept' } catch (e) { return String(e) } })()",
      true,
    )
    .then((got) => {
      note(`full screen: ${got}`);
      escape.kept(got === 'kept');
    })
    .catch((e) => note(`full screen failed: ${e}`));
}

function freePort(wanted: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', () => (wanted ? resolve(freePort(0)) : reject(new Error('No free port'))));
    probe.listen(wanted, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether a host program answers at this address. */
async function answers(base: string): Promise<boolean> {
  try {
    const said = await net.fetch(`${base}party.json`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000) });
    return said.ok && typeof ((await said.json()) as { version?: unknown }).version === 'string';
  } catch {
    return false;
  }
}

/**
 * A new tunnel's name can take some minutes to be published. Asked of Cloudflare's own DNS over
 * https, so that this computer and its router are not left remembering that there is no such name.
 */
async function published(url: string): Promise<void> {
  const mine = round;
  const name = new URL(url).hostname;
  for (let tries = 0; tries < 120 && mine === round; tries++) {
    try {
      const said = await net.fetch(`https://cloudflare-dns.com/dns-query?name=${name}&type=A`, { headers: { accept: 'application/dns-json' }, cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (((await said.json()) as { Answer?: unknown[] }).Answer?.length) {
        if (mine === round) tell({ ready: true });
        return;
      }
    } catch {
      // Asked again shortly.
    }
    await wait(5000);
  }
}

/** Ends whatever party there is. The host is asked to save first, and made to stop if it will not. */
async function end(): Promise<void> {
  round++;
  party = '';
  tunnel?.kill();
  tunnel = null;
  const closing = host;
  host = null;
  if (!closing) return;
  const gone = new Promise<void>((resolve) => closing.once('exit', () => resolve()));
  closing.postMessage('close');
  await Promise.race([gone, wait(3000).then(() => closing.kill())]);
}

async function leave(error = ''): Promise<void> {
  await end();
  await game.webContents.loadURL(SOLO).catch(() => {});
  tell({ ...solo(), show: error ? 'menu' : 'none', error });
}

/** Starts cloudflared and waits for the address it is given. Null if it does not manage it. */
function openTunnel(port: number): Promise<string | null> {
  const program = app.isPackaged ? join(process.resourcesPath, 'cloudflared.exe') : join(app.getAppPath(), '..', 'vendor', 'cloudflared.exe');
  if (!existsSync(program)) return Promise.resolve(null);
  // A config of the player's own would stop a quick tunnel, so it is given one of ours.
  const config = join(app.getPath('userData'), 'tunnel.yml');
  writeFileSync(config, 'no-autoupdate: true\n');
  const child = (tunnel = spawn(program, ['tunnel', '--config', config, '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
  return new Promise((resolve) => {
    let url = '';
    let heard = '';
    const late = setTimeout(() => resolve(url || null), 40000);
    const read = (data: Buffer) => {
      if (heard.length > 100_000) return;
      heard += String(data);
      url ||= /https:\/\/(?!api\.)[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/.exec(heard)?.[0] ?? '';
      if (url && heard.includes('Registered tunnel connection')) {
        clearTimeout(late);
        resolve(url);
      }
    };
    child.stdout!.on('data', read);
    child.stderr!.on('data', read);
    const failed = () => {
      clearTimeout(late);
      resolve(null);
      // Lost later on: the game goes on for those on the same network.
      if (tunnel === child) {
        tunnel = null;
        if (state.mode === 'hosting') tell({ code: '', link: '', note: 'The internet invite stopped working. Stop hosting and host again to get a new one.' });
      }
    };
    child.once('error', failed);
    child.once('exit', failed);
  });
}

async function startHosting(): Promise<void> {
  if (state.busy || state.mode !== 'solo') return;
  tell({ busy: 'Starting your game...', error: '' });
  await end();
  const mine = round;
  try {
    const port = await freePort(8080);
    const hostKey = randomBytes(6).toString('hex');
    const saves = join(app.getPath('userData'), 'host');
    mkdirSync(saves, { recursive: true });
    const child = (host = utilityProcess.fork(join(app.getAppPath(), 'host', 'host.mjs'), [], {
      env: { ...process.env, PORT: String(port), SATIS_HOST_KEY: hostKey, SATIS_DIST: join(app.getAppPath(), 'game'), SATIS_SAVES: join(saves, 'accounts.json') },
      stdio: TEST ? 'inherit' : 'ignore',
    }));
    child.once('exit', () => {
      if (host !== child) return;
      host = null;
      void leave('Your game stopped unexpectedly. Try hosting again.');
    });
    const local = `http://127.0.0.1:${port}/`;
    for (let tries = 0; !(await answers(local)); tries++) {
      if (mine !== round) return;
      if (tries > 60) throw new Error('The host did not start');
      await wait(250);
    }
    tell({ busy: 'Getting your invite code...' });
    const url = await openTunnel(port);
    if (mine !== round) return;
    const address = Object.values(networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal && inviteAddress(n.address));
    party = local;
    await game.webContents.loadURL(`${local}?host=${hostKey}`);
    if (mine !== round) return;
    tell({
      mode: 'hosting', show: 'bar', busy: '',
      code: url ? codeOf(url) : '', link: url ?? '', lan: address ? `${address.address}:${port}` : '',
      note: url ? '' : 'No internet invite could be made. Only friends on your Wi-Fi can join.',
    });
    if (url) void published(url);
  } catch (e) {
    console.error(e);
    if (mine === round) await leave('Your game could not be started. Try again.');
  }
}

async function joinParty(pasted: string): Promise<void> {
  if (state.busy || state.mode !== 'solo') return;
  const base = inviteAddress(pasted);
  if (!base) return tell({ error: 'That is not an invite code. Copy the whole code your friend sent and paste it here.' });
  tell({ busy: "Looking for your friend's game...", error: '' });
  const mine = ++round;
  const lost = "Your friend's game could not be reached. Check the code, and that their game is still running.";
  // A new invite can take some minutes to be known everywhere. Cancel is there all the while.
  const until = Date.now() + (base.startsWith('https:') ? 300_000 : 15_000);
  while (!(await answers(base))) {
    if (mine !== round) return;
    if (Date.now() > until) return tell({ busy: '', error: lost });
    tell({ busy: "Still looking for your friend's game. A new invite can take a few minutes to start working..." });
    await wait(5000);
  }
  if (mine !== round) return;
  party = base;
  try {
    await game.webContents.loadURL(base);
  } catch {
    if (mine === round) await leave(lost);
    return;
  }
  if (mine === round) tell({ mode: 'joined', show: 'bar', busy: '' });
}

function heard(event: IpcMainEvent, what: unknown, text: unknown): void {
  const from = event.senderFrame?.url ?? '';
  if (event.sender === game.webContents && from.startsWith('app://game/')) {
    if (what === 'friends') tell({ show: 'menu', error: '' });
    else if (what === 'fullScreen') fullScreen();
    else if (what === 'quit') app.quit();
    // Run as if from a click: that is what a page needs before it may take the mouse.
    else if (what === 'mouseHeld') (note('mouse held'), escape.held(true));
    else if (what === 'mouseFree') (note('mouse free'), escape.held(false));
    else if (what === 'giveMouse') void game.webContents.executeJavaScript("document.dispatchEvent(new Event('satis-capture'))", true);
  } else if (event.sender === panel.webContents && from === PANEL) {
    if (what === 'ready') tell({});
    else if (what === 'host') void startHosting();
    else if (what === 'join' && typeof text === 'string') void joinParty(text.slice(0, 500));
    else if (what === 'back') {
      if (state.busy) void leave();
      else tell({ show: state.mode === 'solo' ? 'none' : 'bar', error: '' });
    } else if (what === 'leave') void leave();
    else if (what === 'copyCode') clipboard.writeText(state.code || state.lan);
    else if (what === 'copyLink') clipboard.writeText(state.link || `http://${state.lan}/`);
    else if (what === 'hide') tell({ show: 'none' });
    else if (what === 'fullScreen') fullScreen();
  }
}

/** No new windows, and no going anywhere but where the app sends it. */
function confine(contents: WebContents, allowed: (url: URL) => boolean): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const check = (event: { preventDefault(): void }, url: string) => {
    try {
      if (allowed(new URL(url))) return;
    } catch {
      // Not an address at all.
    }
    event.preventDefault();
  };
  contents.on('will-navigate', (e) => check(e, e.url));
  contents.on('will-redirect', (e) => check(e, e.url));
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.on('console-message', (e) => {
    if (e.message.startsWith('[mouse]')) note(e.message);
  });
  contents.on('before-input-event', (event, input) => {
    if (input.code === 'Escape') note(`page saw Esc ${input.type}`);
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (input.code === 'F11' || (input.alt && input.code === 'Enter')) fullScreen();
    else if (input.code === 'F2' && state.mode !== 'solo') tell({ show: state.show === 'bar' ? 'none' : 'bar' });
    else return;
    event.preventDefault();
  });
}

const sameOrigin = (url: URL, base: string): boolean => !!base && url.protocol === new URL(base).protocol && url.host === new URL(base).host;

function open(): void {
  const root = app.getAppPath();
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    const folder = join(root, url.host === 'shell' ? 'ui' : 'game');
    const file = normalize(join(folder, decodeURIComponent(url.pathname)));
    if ((url.host !== 'game' && url.host !== 'shell') || !file.startsWith(folder + sep)) return new Response('Not found', { status: 404 });
    try {
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  // The mouse and the whole screen, for the game. Nothing else, for anyone.
  const may = (contents: WebContents | null, permission: string) =>
    contents === game?.webContents && ((permission === 'pointerLock' && !TEST) || permission === 'fullscreen' || (permission as string) === 'keyboardLock');
  session.defaultSession.setPermissionRequestHandler((contents, permission, answer) => answer(may(contents, permission)));
  session.defaultSession.setPermissionCheckHandler((contents, permission) => may(contents, permission));
  session.defaultSession.on('will-download', (e) => e.preventDefault());

  const prefs = join(app.getPath('userData'), 'window.json');
  let full = false;
  try {
    full = !!JSON.parse(readFileSync(prefs, 'utf8')).full;
  } catch {
    // The first time.
  }
  const area = screen.getPrimaryDisplay().workAreaSize;
  window_ = new BaseWindow({
    width: Math.min(1400, area.width), height: Math.min(900, area.height), minWidth: 800, minHeight: 500,
    title: 'Realms of Satis', backgroundColor: '#050405', autoHideMenuBar: true, show: false, fullscreen: full && !TEST,
  });
  window_.removeMenu();
  const view = () => new WebContentsView({
    webPreferences: { preload: join(root, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, backgroundThrottling: !TEST, devTools: TEST },
  });
  game = view();
  panel = view();
  game.setBackgroundColor('#050405');
  window_.contentView.addChildView(game);
  window_.contentView.addChildView(panel);
  // A party's page that will not load again (the host has gone) must not be left as a browser's error.
  const gone = () => {
    if (state.mode !== 'solo') void leave(state.mode === 'joined' ? "Your friend's game has ended or cannot be reached." : 'Your game stopped. Try hosting again.');
  };
  game.webContents.on('did-fail-load', (_, code, _why, _url, main) => {
    if (main && code !== -3) gone();
  });
  game.webContents.on('did-navigate', (_, _url, status) => {
    if (status >= 400) gone();
  });
  confine(game.webContents, (url) => (party ? sameOrigin(url, party) : url.protocol === 'app:' && url.host === 'game'));
  confine(panel.webContents, (url) => url.href === PANEL);
  if (TEST) for (const v of [game, panel]) v.webContents.setAudioMuted(true);
  for (const event of ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize'] as const) window_.on(event as 'resize', place);
  window_.on('focus', () => (state.show === 'menu' ? panel : game).webContents.focus());
  window_.on('close', () => {
    try {
      writeFileSync(prefs, JSON.stringify({ full: window_.isFullScreen() }));
    } catch {
      // Not worth stopping for.
    }
  });
  window_.on('closed', () => app.quit());
  game.webContents.on('did-finish-load', () => {
    escape.kept(false);
    if (window_.isFullScreen()) fullScreen(true);
  });
  window_.on('focus', () => escape.focus(true));
  window_.on('blur', () => escape.focus(false));
  game.webContents.on('did-start-navigation', (e) => {
    if (e.isMainFrame && !e.isSameDocument) escape.held(false);
  });
  game.webContents.on('render-process-gone', () => escape.held(false));
  place();
  void panel.webContents.loadURL(PANEL);
  void game.webContents.loadURL(SOLO).finally(() => {
    if (!TEST) {
      window_.show();
      game.webContents.focus();
    }
  });
}

let done = false;
app.on('before-quit', (event) => {
  if (done) return;
  event.preventDefault();
  done = true;
  session.defaultSession.flushStorageData();
  void end().finally(() => app.quit());
});
app.on('window-all-closed', () => app.quit());

// One copy at a time, so that two cannot write over each other's saves.
if (!app.requestSingleInstanceLock()) {
  done = true;
  app.quit();
} else {
  app.on('second-instance', () => {
    if (TEST) return;
    window_?.restore();
    window_?.focus();
  });
  ipcMain.on('satis', heard);
  void app.whenReady().then(open);
}
