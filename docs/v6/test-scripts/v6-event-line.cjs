// An event's caption keeps the dispatch line until it has had its time, and a stamp earned on a phone is said on
// screen, clear of a toast, also when it was earned behind an open panel.
//   npx vite --port 5173
//   node docs/v6/test-scripts/v6-event-line.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:5173/';
let failed = 0;
const ok = (c, m, d) => { if (!c) failed++; console.log(c ? 'PASS' : 'FAIL', m, c || d === undefined ? '' : JSON.stringify(d)); };
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForSelector('#btn-tune-in');

  // The rules, on a clock of the test's own.
  const r = await page.evaluate(async () => {
    const { EventLine, HOLD_MS, FRESH_MS } = await import('/src/eventLine.ts');
    let t = 0;
    const subs = [];
    let state = { dispatchLine: 'planned', config: { seed: 'A' } };
    const store = { get: () => state, subscribe: (f) => subs.push(f), updateUI: (p) => { state = { ...state, ...p }; subs.forEach((f) => f(state)); } };
    const e = new EventLine(store, () => t);
    const out = {};
    t = FRESH_MS - 1; e.say('event');
    t += 5000; out.heldAtOldTurn = e.holding && !e.stale;
    e.sayNext('landmark'); e.tick(); out.landmarkWaits = state.dispatchLine === 'event';
    t += HOLD_MS; out.released = !e.holding; e.tick(); out.landmarkThen = state.dispatchLine === 'landmark' && e.holding;
    t += HOLD_MS + 1; out.notYetStale = !e.stale; t += FRESH_MS; out.stale = e.stale;
    e.say('event 2'); store.updateUI({ dispatchLine: 'new station' }); out.listenerWins = !e.holding;
    e.say('event 3'); e.sayNext('old code'); state = { ...state, config: { seed: 'B' } }; t += HOLD_MS + 1; e.tick(); out.dropped = state.dispatchLine === 'event 3';
    // no event outlasts the hold
    const { SCENE_EVENTS } = await import('/src/visuals/sceneEvents.ts');
    const { BP_SPECS } = await import('/src/visuals/borderPost.ts');
    out.longEnough = [...Object.values(SCENE_EVENTS).flat(), ...Object.values(BP_SPECS)].every((s) => (s.dur - s.seen) * 1000 <= HOLD_MS);
    return out;
  });
  for (const [k, v] of Object.entries(r)) ok(v, `rule: ${k}`);

  // In the app: the music's big moments leave a caption alone, and take the line when there is none.
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1500);
  const live = await page.evaluate(() => {
    const line = () => document.getElementById('dispatch-whisper').textContent;
    const cb = window.__audio.events;
    const before = line();
    Math.random = () => 0.3;
    cb.onSection('peak', 1);
    const planned = line();
    window.__renderer.ev.onLine('An event is happening.');
    for (const s of ['build', 'peak', 'breakdown', 'intro']) cb.onSection(s, 2);
    return { before, planned, after: line() };
  });
  ok(live.planned !== live.before, 'app: a big moment brings a planned dispatch', live);
  ok(live.after === 'An event is happening.', 'app: it leaves an event\'s caption alone', live);

  // Stamps on a phone. The bar has gone to rest by the time a chip has come and gone: a tap brings it back.
  const openStations = async () => {
    await page.touchscreen.tap(195, 420);
    await page.waitForTimeout(700);
    await page.click('#btn-station-list', { timeout: 5000 });
    await page.waitForTimeout(400);
  };
  const box = (id) => page.evaluate((i) => { const e = document.getElementById(i), b = e.getBoundingClientRect(); return { on: !e.hidden && (e.classList.contains('is-shown') || e.classList.contains('is-visible')), top: b.top, bottom: b.bottom, left: b.left, right: b.right, text: e.textContent.replace(/\s+/g, ' ').trim() }; }, id);
  await page.waitForFunction(() => document.getElementById('stamp-chip').hidden, null, { timeout: 20000 });
  await openStations();
  await page.evaluate(() => window.__renderer.ev.onSeen('rare:packoutCourier'));
  await page.waitForTimeout(300);
  ok(!(await box('stamp-chip')).on, 'phone: no chip over an open panel');
  await page.click('#btn-close-stations');
  await page.waitForTimeout(700);
  let chip = await box('stamp-chip');
  ok(chip.on && /Box 42/.test(chip.text) && chip.left >= 0 && chip.right <= 390, 'phone: the stamp is said once the panel closes', chip);
  await page.waitForFunction(() => document.getElementById('stamp-chip').hidden, null, { timeout: 20000 });
  await page.evaluate(() => window.__renderer.ev.onSeen('rare:windowCourier'));
  await page.waitForTimeout(500);
  await page.keyboard.press('m'); // "Muted", as a toast
  await page.waitForTimeout(600);
  chip = await box('stamp-chip');
  const toast = await box('toast');
  ok(chip.on && toast.on && chip.top >= toast.bottom, 'phone: the chip sits below the toast', { chip, toast });
  await page.screenshot({ path: '/tmp/v6-event-line.png' });
  ok(!errors.length, 'no page errors', errors);
  console.log(failed ? `${failed} failed` : 'all passed');
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
