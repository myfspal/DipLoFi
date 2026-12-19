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
  // the notice board (fsBoard.ts): its logic on fixed steps, so the same inputs give the same lines
  const bd = await page.evaluate(async () => {
    const { FsBoard, FS_BOARD } = await import('/src/visuals/fsBoard.ts');
    const all = [...FS_BOARD.rotation.map((l) => l.replace('{time}', '23:59')), FS_BOARD.welcome, ...Object.values(FS_BOARD.section), FS_BOARD.eta.replace('{n}', '25'), FS_BOARD.final, FS_BOARD.done, FS_BOARD.breakOn, FS_BOARD.breakOff, FS_BOARD.reset, FS_BOARD.quietOn, FS_BOARD.quietOff];
    const script = () => {
      const b = new FsBoard();
      const seen = [];
      const step = (s) => { for (let i = 0; i < s * 10; i++) { b.update(0.1, 2, false, true); if (seen[seen.length - 1] !== b.line) seen.push(b.line); } };
      const T = { mode: 'focus', focusMinutes: 25, remainingSeconds: 1500, running: false, endsAt: null, completedSprints: 0 };
      step(0.1); const first = b.line;
      b.setTimer(T); step(21); const afterWelcome = b.line;
      b.setTimer({ ...T, running: true, endsAt: Date.now() + 1500e3 }); step(0.2); const eta = b.line;
      b.setTimer({ ...T, running: true, endsAt: Date.now() + 60e3, remainingSeconds: 60 }); step(0.2); const fin = b.line;
      b.setTimer({ ...T, mode: 'break', running: true, endsAt: Date.now() + 300e3, remainingSeconds: 300, completedSprints: 1 }); step(0.2); const done = b.line;
      step(21); const hold = b.line;
      b.setSection('peak'); b.setSection('peak'); step(21); const peak = b.line; step(21); const afterPeak = b.line;
      b.setTimer({ ...T, completedSprints: 1 }); step(0.2); step(21); const cleared = seen.includes(FS_BOARD.breakOff);
      b.setTimer({ ...T, running: true, endsAt: Date.now() + 1400e3, remainingSeconds: 1400, completedSprints: 1 }); step(0.2);
      b.setTimer({ ...T, completedSprints: 1 }); step(13); const reset = seen.includes(FS_BOARD.reset);
      b.setQuiet(true); step(21); const quiet = seen.includes(FS_BOARD.quietOn);
      b.stop();
      return { first, afterWelcome, eta, fin, done, hold, peak, afterPeak, cleared, reset, quiet, seen };
    };
    const a = script(); const b = script();
    return { all, a, same: a.seen.join('|') === b.seen.join('|') };
  });
  ok(bd.all.every((l) => l.length <= 44 && /^[A-Z0-9 ·:'\-]+$/.test(l) && !/\d{2}-[A-Z]+-\d{5}/.test(l)), `every board line is 44 characters or fewer, in capitals, with no cable code (${bd.all.filter((l) => l.length > 44).join(', ') || 'all fit'})`);
  ok(bd.a.first === 'WELCOME ABOARD · NEXT STOP FAR STATION', `the board opens with the welcome (${bd.a.first})`);
  ok(bd.a.afterWelcome === 'NOW APPROACHING FAR STATION · BERTH 2', `then the rotation (${bd.a.afterWelcome})`);
  ok(bd.a.eta === 'ARRIVING IN 25 MIN', `a sprint shows the countdown at once (${bd.a.eta})`);
  ok(bd.a.fin === 'FINAL APPROACH · PLEASE STOW YOUR POUCH', `the last tenth is the final approach (${bd.a.fin})`);
  ok(bd.a.done === 'CABLE RECEIVED FROM THE POST' && bd.a.hold === 'SHORT HOLD · STRETCH YOUR LEGS', `a finished sprint: the cable, then the hold (${bd.a.done} / ${bd.a.hold})`);
  ok(bd.a.peak === 'THE RING IS LIT FOR THE NIGHT WATCH' && bd.a.seen.filter((l) => l === bd.a.peak).length === 1, `the arrangement's peak shows once (${bd.a.peak})`);
  ok(bd.a.cleared && bd.a.reset && bd.a.quiet, `break end, reset and Quiet hours have their lines (${bd.a.cleared}, ${bd.a.reset}, ${bd.a.quiet})`);
  ok(bd.same, 'the same inputs give the same lines');
  // the board in the app: on Far Station only, centred on the window's top edge, dimmed in Quiet hours
  for (const [w, h, name] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('about:blank'); await page.goto(URL + hashes.twilight, { waitUntil: 'load' }); await sleep(1200);
    await page.evaluate(() => document.getElementById('btn-tune-in')?.click()); await sleep(1500);
    const r = await page.evaluate(() => { const e = document.querySelector('.fs-board'); if (!e) return null; const b = e.getBoundingClientRect(); return { cx: b.x + b.width / 2, top: b.top, bottom: b.bottom, w: b.width, text: e.textContent }; });
    ok(!!r && Math.abs(r.cx - w / 2) < 2 && r.top >= 0 && r.bottom < h * 0.2 && r.w <= w - 24, `${name}: the board sits centred at the top of the window (${r && [Math.round(r.cx), Math.round(r.top), Math.round(r.w)].join(', ')})`);
    if (SHOTS) { await page.mouse.move(w / 2, h / 2); await sleep(300); await page.screenshot({ path: `${SHOTS}/far-${name}-board.png` }); }
  }
  await page.evaluate(() => window.__renderer.fsSetQuiet(true)); await sleep(1500);
  const qo = await page.evaluate(() => { const e = document.querySelector('.fs-board'); return e ? +getComputedStyle(e).opacity : -1; });
  ok(Math.abs(qo - 0.5) < 0.05, `Quiet hours dim the board to half (${qo})`);
  await page.evaluate(() => window.__renderer.fsSetQuiet(false));
  await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const P = S.Store.prototype;
    if (!P.__h) { P.__h = 1; const get = P.get; P.get = function () { window.__store = this; return get.call(this); }; }
  });
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => !!window.__store, null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => window.__store.updateConfig({ world: 'deepField' })); await sleep(1200);
  const gone = await page.evaluate(() => !document.querySelector('.fs-board'));
  await page.evaluate(() => window.__store.updateConfig({ world: 'farStation' })); await sleep(1200);
  const back = await page.evaluate(() => !!document.querySelector('.fs-board'));
  ok(gone && back, `the board goes with the shuttle and comes back with it (${gone}, ${back})`);
  const real = errors.filter((e) => !e.includes('GL Driver Message'));
  ok(real.length === 0, 'no console errors ' + real.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
