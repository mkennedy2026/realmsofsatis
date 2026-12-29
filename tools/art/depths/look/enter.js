
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{ let s = ${process.env.SEED ?? 12345}; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }` });
await goto('http://127.0.0.1:4190/?realm=2');
for (let i = 0; i < 60; i++) { await sleep(500); if (await run(`return !!document.querySelector('.main.enter, button.main') && !document.querySelector('#loading')`).catch(() => false)) break; }
await run(`
  const url = performance.getEntriesByType('resource').map(r => r.name).filter(n => /world\\/view\\.ts/.test(n)).pop(); const { WorldView } = await import(url);
  if (!WorldView.hooked) { WorldView.hooked = true; const u = WorldView.prototype.update;
    WorldView.prototype.update = function (m, dt) { window.V = this; window.M = m; if (window.stage) window.stage(m, dt); return u.call(this, m, dt); }; }`);
console.log(await run(`return [...document.querySelectorAll('button')].map(b => b.textContent + '|' + b.className).join('; ')`));


for (let i = 0; i < 20 && !(await run('return !!window.M')); i++) await sleep(300);
await run(`
  document.querySelector('button.enter')?.click();
  await new Promise(r => setTimeout(r, 2500));
  document.querySelector('button.main')?.click();
  await new Promise(r => setTimeout(r, 500));
  window.T = {
    foes: t => M.state.enemies.filter(e => e.type === t && e.action !== 'dead'),
    go(x, y) { M.me.x = x; M.me.y = y; },
    // Keeps me alive; pins whoever is asked for in place, doing what is asked, at the moment asked for.
    pins: new Map(),
    pin(e, how) { this.pins.set(e.id, { e, ...how }); },
    free() { this.pins.clear(); },
  };
  window.stage = m => { m.me.hp = m.me.maxHp; for (const { e, ...how } of T.pins.values()) Object.assign(e, { x: e.x, y: e.y, kx: 0, ky: 0 }, how); };
`);
console.log(await run(`const s = M.state; return JSON.stringify({ tick: s.tick, me: [M.me.x, M.me.y, M.me.action], rooms: V.dungeon.rooms.map((r, i) => [i, r.name, r.role, r.x0, r.y0, r.x1, r.y1]), foes: s.enemies.map(e => [e.id, e.type, +e.x.toFixed(1), +e.y.toFixed(1), e.roomId]), mach: V.dungeon.machinery })`));
await shot('00');
