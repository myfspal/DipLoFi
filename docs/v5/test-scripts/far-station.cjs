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
    // the close pass: nothing in the first ten minutes, felt about 14 minutes in, and only a touch nearer
    let earlyPass = 0;
    const pass = run((f) => { for (let i = 0; i < 8400; i++) { f.update(0.1, 2, null, 0.6, false, false, t0); if (i < 6000) earlyPass = Math.max(earlyPass, f.d[1]); } }).d[1];
    return { lit, low, quiet: q.b[1], cable, dock, hand, mid, gold, same: [...a.a, ...a.b, ...a.c, ...a.d].join() === [...b.a, ...b.b, ...b.c, ...b.d].join(), rm, earlyPass, pass };
  });
  ok(ev.lit > ev.low + 0.3, `the peak lights the window band, the outro dims it (${ev.lit.toFixed(2)} vs ${ev.low.toFixed(2)})`);
  ok(Math.abs(ev.quiet - 0.5) < 0.02, `Quiet hours put the windows out over a minute (${ev.quiet.toFixed(2)} after 30 s)`);
  ok(Math.abs(ev.cable - 2) < 0.01, `a finished sprint sends the cable (${ev.cable})`);
  ok(ev.dock > 0.95, `a break brings the shuttle in (${ev.dock.toFixed(2)})`);
  ok(ev.hand > 0.9, `the last tenth of a sprint brightens Post One (${ev.hand.toFixed(2)})`);
  ok(ev.mid > 0.95 && ev.gold < 0.05, `the station is in the planet's shadow at midnight only (${ev.mid.toFixed(2)}, ${ev.gold.toFixed(2)})`);
  ok(ev.same, 'the same inputs give the same uniforms');
  ok(ev.rm === 0, 'no close pass under reduced motion');
  ok(ev.earlyPass === 0 && ev.pass > 0.95, `the close pass comes later and slowly: none in the first ten minutes, held at 14 (${ev.earlyPass}, ${ev.pass.toFixed(2)})`);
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
  ok(bd.all.every((l) => l.length <= 44 && /^[A-Z0-9 ·:'.\-]+$/.test(l) && !/\d{2}-[A-Z]+-\d{5}/.test(l)), `every board line is 44 characters or fewer, in capitals, with no cable code (${bd.all.filter((l) => l.length > 44).join(', ') || 'all fit'})`);
  ok(bd.a.first === 'WELCOME ABOARD · NEXT STOP FAR STATION', `the board opens with the welcome (${bd.a.first})`);
  ok(bd.a.afterWelcome === 'NOW APPROACHING FAR STATION · BERTH 2', `then the rotation (${bd.a.afterWelcome})`);
  ok(bd.a.eta === 'ARRIVING IN 25 MIN', `a sprint shows the countdown at once (${bd.a.eta})`);
  ok(bd.a.fin === 'FINAL APPROACH · PLEASE STOW YOUR POUCH', `the last tenth is the final approach (${bd.a.fin})`);
  ok(bd.a.done === 'TRANSMISSION RECEIVED FROM POST' && bd.a.hold === 'SHORT HOLD · STRETCH YOUR LEGS', `a finished sprint: the cable, then the hold (${bd.a.done} / ${bd.a.hold})`);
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

  // step 4: encounters, the watch log and the shadow
  const ec = await page.evaluate(async () => {
    const E = await import('/src/visuals/fsEncounters.ts');
    const R = await import('/src/encounters.ts');
    const P = await import('/src/passport.ts');
    const kinds = Object.keys(E.FS_ENCOUNTERS);
    const boards = kinds.map((k) => E.FS_ENCOUNTERS[k].board);
    const ids = kinds.map((k) => E.feId(k));
    // a fixed run of the clock: what is dealt, in order, over three hours
    const run = () => { const f = new E.FsEncounters(); const seen = []; f.onSeen = (id) => seen.push(id); for (let i = 0; i < 3 * 3600 * 4; i++) f.update(0.25, false); return seen; };
    const a = run();
    // the shadow: dims, crosses, and gives the light back; never in Quiet hours
    const f = new E.FsEncounters(); let shadowSec = -1; f.onShadow = (s) => { shadowSec = s; };
    f.forceShadow(); for (let i = 0; i < 20; i++) f.update(0.25, false);
    const mid = [f.shade[0], f.shade[1]];
    for (let i = 0; i < 200; i++) f.update(0.25, false);
    const after = [f.shade[0], f.shade[1], f.shadowing];
    const q = new E.FsEncounters(); let qShadow = false; q.onShadow = () => { qShadow = true; }; q.setQuiet(true);
    for (let i = 0; i < 1800 * 4; i++) q.update(0.25, false);
    // the shadow needs the sun: none while the station is in the planet's shadow; night mid-pass ends it now
    const n = new E.FsEncounters(); let nShadow = false; n.onShadow = () => { nShadow = true; }; n.setSunlit(0);
    for (let i = 0; i < 1800 * 4; i++) n.update(0.25, false);
    const e2 = new E.FsEncounters(); const told = []; e2.onShadow = (s) => told.push(s);
    e2.forceShadow(); for (let i = 0; i < 40; i++) e2.update(0.25, false);
    e2.setSunlit(0); e2.update(0.25, false);
    const endLost = e2.shade[0];
    for (let i = 0; i < 32; i++) e2.update(0.25, false);
    const endAfter = [e2.shade[0], e2.shadowing];
    // reduced motion: an encounter rests at its pose
    const rm = new E.FsEncounters(); rm.force('comet', 0.2); rm.update(0.25, true);
    return {
      boardsOk: boards.every((l) => l.length <= 44 && /^[A-Z0-9 ·:'.\-]+$/.test(l)), long: boards.filter((l) => l.length > 44),
      idsKnown: ids.every((id) => R.ENCOUNTER_IDS.includes(id)), missing: ids.filter((id) => !R.ENCOUNTER_IDS.includes(id)),
      firstPouch: a[0] === 'far:pouch', dealt: a.length, distinct: new Set(a).size, repeatsInARow: a.some((x, i) => i > 0 && x === a[i - 1]),
      shadowSec, mid, after, qShadow, nShadow, told, endLost, endAfter, rmPhase: rm.f[1], rmPose: E.FS_ENCOUNTERS.comet.pose,
      stamps: ['farstation', 'postclosed', 'alien', 'answered'].every((k) => k in P.ENDORSEMENTS),
      rareWorld: R.RARE.oldStation === 'farStation' && R.RARE.alien === 'farStation' && R.RARE.answer === 'farStation' && E.feId('answer') === 'rare:answer',
      header: E.watchHeader(3, 0),
    };
  });
  ok(ec.boardsOk, `every encounter's board line fits and is in capitals (${ec.long.join(', ') || 'all fit'})`);
  ok(ec.idsKnown, `every Far Station encounter has a Passport id (${ec.missing.join(', ') || 'all known'})`);
  ok(ec.firstPouch && ec.dealt >= 10 && ec.distinct >= 9 && !ec.repeatsInARow, `the clock deals the pouch run first, then the bag, never the same twice running (${ec.dealt} in 3 h, ${ec.distinct} kinds)`);
  ok(ec.shadowSec === 44 && ec.mid[0] > 0.9 && ec.mid[1] > 0 && ec.after[0] === 0 && ec.after[1] === -1 && !ec.after[2], `the shadow dims, crosses and gives the light back (${ec.mid.map((x) => x.toFixed(2))}, then ${ec.after})`);
  ok(!ec.qShadow, 'no shadow in Quiet hours');
  ok(!ec.nShadow, 'no shadow while the station is in the planet\'s shadow (night)');
  ok(ec.told.join() === '44,-7' && ec.endLost > 0.9 && ec.endAfter[0] === 0 && !ec.endAfter[1], `night mid-pass: the light comes back over seven seconds and the music is told (${ec.told}, ${ec.endLost.toFixed(2)}, then ${ec.endAfter})`);
  ok(ec.rmPhase === ec.rmPose, `reduced motion: an encounter rests at its pose (${ec.rmPhase})`);
  ok(ec.stamps && ec.rareWorld, 'the Passport has the Far Station stamps, and the two very rare encounters belong to it');
  ok(ec.header === 'FAR STATION · WATCH LOG · 00:00', `the watch log's heading (${ec.header})`);
  // in the app: an encounter writes the watch log and the board, and the shader takes it
  await page.evaluate(() => window.__renderer.fsForce('aurora', 0.4)); await sleep(1500);
  const live = await page.evaluate(() => ({ enc: window.__renderer.fsEncounter, log: window.__renderer.fsLogLine, el: !!document.querySelector('.fs-log') }));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/far-wide-aurora.png` });
  await page.waitForFunction(() => window.__renderer.fsBoardLine === 'AURORA ON THE PRIMARY', null, { timeout: 16000 }).catch(() => {}); // after the line before has had its 12 s
  live.board = await page.evaluate(() => window.__renderer.fsBoardLine);
  ok(live.enc === 'aurora' && live.el && live.log.startsWith('Aurora on the primary') && live.board === 'AURORA ON THE PRIMARY', `an encounter writes the watch log and the board (${live.log} / ${live.board})`);
  // v5.3: the log follows the glass when the window changes size (a phone turning), as the board does
  await page.evaluate(() => window.__renderer.fsForce('aurora', 0.4)); await sleep(600);
  const before = await page.evaluate(() => { const e = document.querySelector('.fs-log'); return e && [e.style.top, e.style.right]; });
  const size0 = page.viewportSize();
  await page.setViewportSize(size0.width < 700 ? { width: 1600, height: 900 } : { width: 390, height: 844 }); await sleep(500);
  const after = await page.evaluate(() => { const e = document.querySelector('.fs-log'); return e && [e.style.top, e.style.right]; });
  const fits = await page.evaluate(() => { const r = document.querySelector('.fs-log')?.getBoundingClientRect(); return !!r && r.right <= innerWidth && r.left >= 0; });
  await page.setViewportSize(size0); await sleep(500);
  ok(!!before && !!after && before.join() !== after.join() && fits, `the watch log moves with the glass on a resize (${before} -> ${after})`);
  // v5.3: Far Station runs at 30 frames a second, like the other calm scenes
  ok(await page.evaluate(() => window.__renderer.targetMs()) === 33.3, 'Far Station is capped at 30 fps');
  await page.evaluate(() => window.__store.updateConfig({ world: 'deepField' })); await sleep(800);
  const logGone = await page.evaluate(() => !document.querySelector('.fs-log'));
  await page.evaluate(() => window.__store.updateConfig({ world: 'farStation' })); await sleep(800);
  ok(logGone, 'the watch log goes with the shuttle');
  // dispatches: Far Station's own lines come up there, and only there
  const dsp = await page.evaluate(async () => {
    const D = await import('/src/dispatches.ts');
    const at = (world) => { const s = new Set(); for (let i = 0; i < 400; i++) s.add(D.pickDispatch({ genre: 'ambient', config: { drumsLevel: 0, rain: 0, ambienceMode: 'off', pianoVoice: 'felt', world } })); return [...s]; };
    const far = at('farStation'), deep = at('deepField');
    const mark = 'Hardship differential: high. Commute: unbeatable.';
    return { onFar: far.includes(mark), onDeep: deep.includes(mark) };
  });
  ok(dsp.onFar && !dsp.onDeep, `Far Station's dispatches show there and nowhere else (${dsp.onFar}, ${dsp.onDeep})`);
  const real = errors.filter((e) => !e.includes('GL Driver Message'));
  ok(real.length === 0, 'no console errors ' + real.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
