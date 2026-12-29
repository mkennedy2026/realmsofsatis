// node drive.mjs script.js  : runs an async function body in the game page. shot(name[,clip]) saves a PNG.
import { readFileSync, writeFileSync } from 'node:fs';
const port = 9333, base = `http://127.0.0.1:${port}`;
const tabs = await (await fetch(base + '/json')).json();
let tab = tabs.find(t => t.type === 'page' && t.url.includes(':4190')) ?? tabs.find(t => t.type === 'page');
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const wait = new Map(), logs = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).slice(0, 600));
  if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 500)); };
const cdp = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await cdp('Runtime.enable'); await cdp('Page.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const run = async code => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${code}\n})()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? JSON.stringify(r.result.exceptionDetails)); return r.result?.result?.value; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = async (name, clip) => { const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3], scale: clip[4] ?? 1 } } : {}) }); const p = `C:/Users/sense/AppData/Local/hermes/cache/scratch/shots/${name}.png`; writeFileSync(p, Buffer.from(r.result.data, 'base64')); console.log('shot', p); };
const key = async (k, down = true) => cdp('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', key: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
const goto = async url => { await cdp('Page.navigate', { url }); };
const src = readFileSync(process.argv[2], 'utf8');
try { await new (Object.getPrototypeOf(async () => {}).constructor)('run', 'shot', 'sleep', 'key', 'goto', 'cdp', src)(run, shot, sleep, key, goto, cdp); } catch (e) { console.log('ERR', e.message.slice(0, 1500)); }
if (logs.length) console.log([...new Set(logs)].slice(0, 12).join('\n'));
ws.close();
