// v5 WO-1.4: Far Station renders at each time of day, on wide and phone screens, with no GL errors.
// node docs/v5/test-scripts/far-station.cjs [URL] [shotDir]   (dev server; default http://localhost:5173/)
const { launch, sleep } = require('../../v3/handoff/test-scripts/visual/lib.cjs');
const URL = process.argv[2] || 'http://localhost:5173/';
const SHOTS = process.argv[3] || '';
const ONLY = process.env.FS_ONLY || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const { browser, page, errors } = await launch();
  await page.goto(URL, { waitUntil: 'load' }); await sleep(800);
  const hashes = await page.evaluate(async () => {
    const st = await import('/src/state.ts');
    const out = {};
    for (const tod of ['dawn', 'golden', 'twilight', 'midnight']) out[tod] = st.encodeConfigToHash({ ...st.createDefaultConfig('ambient', '26-DUBLIN-35921'), world: 'farStation', timeOfDay: tod, skyDrift: false });
    return out;
  });
  const sizes = [[1600, 900, 'wide'], [390, 844, 'phone']];
  for (const [w, h, name] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const [tod, hash] of Object.entries(hashes)) {
      if (ONLY && !ONLY.split(',').includes(tod)) continue;
      await page.goto('about:blank'); await page.goto(URL + hash, { waitUntil: 'load' }); await sleep(1200);
      await page.evaluate(() => document.getElementById('btn-tune-in')?.click()); await sleep(2400);
      const st = await page.evaluate(() => ({ world: window.__renderer?.activeWorld, lost: window.__renderer?.contextLost, built: !!window.__renderer?.programs?.has(16) }));
      ok(st.world === 16 && st.built, `${name} ${tod}: Far Station is the live world, its program built (${st.world}, ${st.built})`);
      if (SHOTS) { await page.mouse.move(w / 2, h / 2); await page.keyboard.press('h'); await sleep(700); await page.screenshot({ path: `${SHOTS}/far-${name}-${tod}.png` }); }
    }
  }
  // events, on the CPU state alone: fixed clocks, so the same inputs give the same uniforms
  const ev = await page.evaluate(async () => {
    const { FarStationState } = await import('/src/visuals/farStation.ts');
    const run = (fn) => { const f = new FarStationState(); fn(f); return f; };
    const t0 = 1e6;
    const lit = run((f) => { f.setSection('peak'); for (let i = 0; i < 300; i++) f.update(0.1, 1, null, 0.9, false, false, t0); }).b[0];
    const low = run((f) => { f.setSection('outro'); for (let i = 0; i < 300; i++) f.update(0.1, 1, null, 0.1, false, false, t0); }).b[0];
    const q = run((f) => { f.setQuiet(true); for (let i = 0; i < 300; i++) f.update(0.1, 3, null, 0.5, false, false, t0); });
    const cable = run((f) => { f.sprintDone(t0); f.update(0.1, 3, null, 0.5, false, false, t0 + 2000); }).c[0];
    const dock = run((f) => { f.setBreak(true); for (let i = 0; i < 100; i++) f.update(0.1, 3, null, 0.5, false, false, t0); }).c[3];
    const hand = run((f) => { for (let i = 0; i < 100; i++) f.update(0.1, 3, 0.95, 0.5, false, false, t0); }).b[2];
    const mid = run((f) => { for (let i = 0; i < 100; i++) f.update(0.1, 3, null, 0.5, false, false, t0); }).d[3];
    const gold = run((f) => { for (let i = 0; i < 100; i++) f.update(0.1, 1, null, 0.5, false, false, t0); }).d[3];
    const a = run((f) => { for (let i = 0; i < 50; i++) f.update(0.1, 2, 0.3, 0.6, false, false, t0); });
    const b = run((f) => { for (let i = 0; i < 50; i++) f.update(0.1, 2, 0.3, 0.6, false, false, t0); });
    const rm = run((f) => { for (let i = 0; i < 12000; i++) f.update(0.1, 2, null, 0.6, true, false, t0); }).d[1];
    return { lit, low, quiet: q.b[1], cable, dock, hand, mid, gold, same: [...a.a, ...a.b, ...a.c, ...a.d].join() === [...b.a, ...b.b, ...b.c, ...b.d].join(), rm };
  });
  ok(ev.lit > ev.low + 0.3, `the peak lights the window band, the outro dims it (${ev.lit.toFixed(2)} vs ${ev.low.toFixed(2)})`);
  ok(Math.abs(ev.quiet - 0.5) < 0.02, `Quiet hours put the windows out over a minute (${ev.quiet.toFixed(2)} after 30 s)`);
  ok(Math.abs(ev.cable - 2) < 0.01, `a finished sprint sends the cable (${ev.cable})`);
  ok(ev.dock > 0.95, `a break brings the shuttle in (${ev.dock.toFixed(2)})`);
  ok(ev.hand > 0.9, `the last tenth of a sprint brightens Post One (${ev.hand.toFixed(2)})`);
  ok(ev.mid > 0.95 && ev.gold < 0.05, `the station is in the planet's shadow at midnight only (${ev.mid.toFixed(2)}, ${ev.gold.toFixed(2)})`);
  ok(ev.same, 'the same inputs give the same uniforms');
  ok(ev.rm === 0, 'no close pass under reduced motion');
  if (SHOTS) {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto('about:blank'); await page.goto(URL + hashes.twilight, { waitUntil: 'load' }); await sleep(1200);
    await page.evaluate(() => document.getElementById('btn-tune-in')?.click()); await sleep(1500);
    await page.evaluate(() => { const R = window.__renderer; R.fsSetBreak(true); R.fsSprintDone(); });
    await sleep(2500); await page.mouse.move(800, 450); await page.keyboard.press('h'); await sleep(500);
    await page.screenshot({ path: `${SHOTS}/far-wide-events.png` });
  }
  const real = errors.filter((e) => !e.includes('GL Driver Message'));
  ok(real.length === 0, 'no console errors ' + real.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
