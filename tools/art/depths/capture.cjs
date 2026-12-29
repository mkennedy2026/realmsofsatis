/** Controlled poses in the real WorldView. Run from an output directory; see ART_PROGRESS.md. */
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); else if (m.text().startsWith('{')) console.log(m.text()); });
    await page.route('**/capture.html', route => route.fulfill({
      contentType: 'text/html', body: '<style>*{margin:0}canvas{width:100%;height:100%}</style><canvas></canvas>',
    }));
    await page.goto(`http://127.0.0.1:${Number(process.env.PORT || 4190)}/capture.html`);
    await page.evaluate(async ([seed, trapAt]) => {
      const { WorldView } = await import('/src/client/world/view.ts');
      const { Simulation } = await import('/src/sim/world.ts');
      const { ENEMIES } = await import('/src/sim/data/enemies.ts');
      const { buildDongsDepths } = await import('/src/sim/dungeon/dongs.ts');
      const d = buildDongsDepths(seed), v = new WorldView(document.querySelector('canvas'));
      await v.load();
      await v.fetch(['knight', ...Object.keys(ENEMIES)]);
      await v.enter(d);
      v.stage.resize();
      window.shot = mode => {
        const sim = new Simulation(d, 42), me = sim.addPlayer('me', 'knight'), state = sim.state;
        const frame = { state, me, at: e => e, boltAt: b => b, late: 0, lead: { x: 0, y: 0 }, clear: () => true, tells: false };
        const device = /^(claw|orecart|steamvent|lavaflow)([0-9]+)$/.exec(mode);
        const trap = /^spikes([0-9]+)$/.exec(mode);
        const floor = mode === 'floor' && d.puzzles.find(p => p.grid);
        if (floor) {
          me.x = (floor.grid.x0 + floor.grid.x1 + 1) / 2;
          me.y = floor.grid.y1 + 2.5;
          state.enemies = [];
        } else if (trap) {
          const spikes = d.traps.filter(t => t.kind === 'spikes');
          const c = spikes[trapAt % spikes.length];
          me.x = (c.x0 + c.x1 + 1) / 2;
          me.y = (c.y0 + c.y1 + 1) / 2 + 2.25;
          state.tick = Math.round((2 * c.period - c.phase) * 60) + Number(trap[1]);
          console.log(JSON.stringify(c));
        } else if (device) {
          const kind = device[1] === 'claw' ? 'crusher' : device[1];
          const c = d.machinery.find(m => m.kind === kind && m.axis === (kind === 'orecart' ? 'x' : 'y')) ?? d.machinery.find(m => m.kind === kind);
          me.x = (c.x0 + c.x1 + 1) / 2 + (c.axis === 'x' && kind === 'crusher' ? 2.25 : 0);
          me.y = (c.y0 + c.y1 + 1) / 2 + (c.axis === 'x' && kind === 'crusher' ? 0 : 2.25);
          state.tick = Math.round((2*c.period - c.phase)*60) + Number(device[2]);
          console.log(JSON.stringify(c));
        } else {
          const king = mode.startsWith('king');
          const encounter = state.enemies.find(e => e.type === (king ? 'kingdong' : 'minerboss'));
          const [type, action = 'idle', time = 0, move = 0] = mode.split('-');
          const actor = ENEMIES[type] ? state.enemies.find(e => e.type === type) : encounter;
          me.x = encounter.x;
          me.y = encounter.y + 3.7;
          const intro = mode === 'kingrise' ? 2.02 : mode === 'reveal' ? 1.32 : 0;
          const attack = mode === 'drill' || mode === 'kingpound';
          Object.assign(actor, { x: encounter.x, y: encounter.y, facing: 1.12, intro,
            action: intro ? 'intro' : attack ? 'attack' : action, actionTime: attack ? (king ? 1.18 : 1.15) : Number(time),
            move: attack ? 1 : Number(move), molten: mode === 'kinghot', exposed: mode === 'kingcold' ? 5 : 0 });
          state.enemies = [actor];
        }
        v.reset(state, me);
        for (let i = 0; i < 12; i++) v.update(frame, 1 / 60);
        v.render();
        return { mode, calls: v.stage.renderer.info.render.calls, actors: [...v.figures.values()].map(f => f.group.name) };
      };
    }, [Number(process.env.SEED || 42), Number(process.env.TRAP || 0)]);
    for (const mode of process.argv.slice(2)) {
      if (!/^[a-z0-9.-]+$/.test(mode)) throw new Error('Invalid shot name');
      console.log(await page.evaluate(id => window.shot(id), mode));
      await page.screenshot({ path: `baked-${mode}.png` });
    }
    if (errors.length) throw new Error(errors.join('\n'));
  } finally { await browser.close(); }
})();