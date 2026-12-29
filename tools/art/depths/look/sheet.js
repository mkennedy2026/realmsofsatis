
// env: FOE type, SHOTS "label:json;..."  crop
const cfg = JSON.parse(process.env.CFG);
await run(`
  const cfg = ${JSON.stringify(cfg)};
  T.free();
  let e = T.foes(cfg.foe)[cfg.nth ?? 0];
  if (!e) return 'none';
  window.E = e;
  const home = cfg.at ?? [e.x, e.y];
  T.home = home; T.go(home[0] + (cfg.off?.[0] ?? 2.1), home[1] + (cfg.off?.[1] ?? 1.2));
  for (const o of M.state.enemies) if (o !== e && Math.hypot(o.x - home[0], o.y - home[1]) < 14) { o.targetId = null; T.pin(o, { x: o.x, y: o.y, action: 'idle', targetId: null, think: 99, cooldown: 99 }); if (cfg.clear) Object.assign(o, { x: 1, y: 1 }), T.pin(o, { x: 1, y: 1 }); }
  T.pin(e, { x: home[0], y: home[1], action: 'idle', facing: 1.57, targetId: null, moving: false });
`);
await sleep(1200);
for (const [name, how] of cfg.shots) {
  await run(`T.pin(E, { x: T.home[0], y: T.home[1], targetId: null, moving: false, move: 0, facing: 1.57, ...${JSON.stringify(how)} });
    if (${!!how.moving}) { let w = 0; const base = window.stage0 ??= window.stage; window.stage = (m, dt) => { base(m); w += dt * ${how.v ?? 1.8}; const p = T.pins.get(E.id); E.walked = w; E.x = p.x = T.home[0] - 1 + (w % 2.6); E.facing = p.facing = 0; }; } else if (window.stage0) window.stage = window.stage0;`);
  await sleep(how.wait ?? 450);
  const at = await run(`const s = V.stage.project(E.x, 0.9, E.y); return [s.x, s.y]`);
  const [w, h] = cfg.size ?? [340, 340];
  await shot(cfg.name + '_' + name, [Math.max(0, at[0] - w / 2), Math.max(0, at[1] - h / 2 - 10), w, h, cfg.zoom ?? 1]);
}
if (cfg.full) await shot(cfg.name + '_full');
