// Step 2 decisions (DP-3, DP-5, DP-11): Staffer on Duty in links, tasking cadences, Weather hidden on
// skyless worlds, ↓ does not unmute, drums raise with a picked pattern, Today's mix keeps a pinned
// backdrop, the Chiptune slider is hidden on Café Jazz and Packout. Dev server only (reads the store
// through the dev modules). Usage: BASE=http://localhost:5173/ node step2.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));

  // ---- Links: oc:1 only when on, and it round-trips
  await page.goto(BASE);
  const link = await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const c = S.createDefaultConfig('tropical', 'GENEVA-BRIEFING-042');
    const off = S.encodeConfigToHash(c);
    c.world = 'tropicalCoast';
    c.onCall = true;
    const on = S.encodeConfigToHash(c);
    const back = S.decodeConfigFromHash(on);
    const old = S.decodeConfigFromHash(off);
    c.onCall = false;
    return { same: S.encodeConfigToHash(c).length < on.length, on, back: back && back.onCall, old: old && old.onCall };
  }).catch((e) => ({ error: String(e) }));
  ok(link.back === true, 'onCall survives a link: ' + JSON.stringify(link));
  ok(link.old === false, 'a link without oc has onCall off');
  ok(link.same, 'oc is left out of the link when off');

  await page.goto(BASE + link.on);
  await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const get = S.Store.prototype.get;
    S.Store.prototype.get = function () { window.__store = this; return get.call(this); };
  });
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1200);
  const st = () => page.evaluate(() => { const s = window.__store.get(); return { cfg: s.config, onCall: s.onCall, timer: s.timer, ui: { volume: s.volume, muted: s.muted }, follow: s.followStation }; });
  let s = await st();
  ok(s.cfg.onCall === true && s.onCall === true, 'link opened with Staffer on Duty');
  ok(await page.$eval('#oncall-section', (e) => !e.hidden), 'on-call switch shown on Tropical Coast');
  ok((await page.getAttribute('#toggle-oncall', 'aria-checked')) === 'true', 'switch reads on');
  await page.evaluate(() => document.getElementById('toggle-oncall').click());
  await page.waitForTimeout(300);
  s = await st();
  ok(s.cfg.onCall === false && s.onCall === false, 'switch turns it off in config and state');
  const hashOff = await page.evaluate(async () => { const S = await import('/src/state.ts'); return S.decodeConfigFromHash(location.hash)?.onCall; });
  ok(hashOff === false, 'address bar link has it off');

  // ---- Weather hidden on skyless worlds
  for (const [w, hidden] of [['orbitalHorizon', true], ['deepField', true], ['tropicalCoast', false], ['rainCorridor', false]]) {
    await page.evaluate((w) => window.__store.updateConfig({ world: w }, true), w);
    await page.waitForTimeout(200);
    ok((await page.$eval('#weather-section', (e) => e.hidden)) === hidden, `Weather ${hidden ? 'hidden' : 'shown'} on ${w}`);
    ok((await page.$eval('#oncall-section', (e) => e.hidden)) === (w !== 'tropicalCoast'), `on-call switch ${w === 'tropicalCoast' ? 'shown' : 'hidden'} on ${w}`);
  }

  // ---- ↓ lowers without unmuting; ↑ unmutes
  await page.evaluate(() => window.__store.updateUI({ muted: true, volume: 0.6 }));
  await page.locator('body').click({ position: { x: 700, y: 200 } }).catch(() => {});
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  s = await st();
  ok(s.ui.muted === true && Math.abs(s.ui.volume - 0.55) < 0.001, `↓ keeps mute, lowers volume (${JSON.stringify(s.ui)})`);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(150);
  s = await st();
  ok(s.ui.muted === false, '↑ unmutes');

  const pick = (v) => page.evaluate((v) => { const e = document.getElementById('select-drum-pattern'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  // ---- Drums raise when a pattern is picked with the Drums slider at 0
  await page.evaluate(() => window.__store.updateConfig({ genre: 'piano', drumsLevel: 0, drumPattern: 'auto' }, true));
  await pick('boombap');
  await page.waitForTimeout(200);
  s = await st();
  ok(Math.abs(s.cfg.drumsLevel - 0.55) < 0.001, 'drums raised to 55%: ' + s.cfg.drumsLevel);
  await page.evaluate(() => window.__store.updateConfig({ drumsLevel: 0.3, drumPattern: 'auto' }, true));
  await pick('none');
  await page.waitForTimeout(200);
  s = await st();
  ok(Math.abs(s.cfg.drumsLevel - 0.3) < 0.001, 'Beatless leaves the Drums slider alone');

  // ---- Chiptune slider hidden on Café Jazz and Packout
  for (const [g, hidden] of [['jazz', true], ['packout', true], ['lofi', false], ['chiptune', false]]) {
    await page.evaluate((g) => window.__store.updateConfig({ genre: g }, true), g);
    await page.waitForTimeout(150);
    ok((await page.$eval('#slider-chiptune', (e) => e.closest('.slider-row').hidden)) === hidden, `Chiptune slider ${hidden ? 'hidden' : 'shown'} on ${g}`);
  }

  // ---- Tasking cadence: set when idle, kept while a sprint runs
  const tk = await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const store = window.__store;
    const t = S.TASKINGS.find((x) => x.id === 'longhaul');
    const r1 = store.applyTasking(t);
    const a = store.get().timer;
    const u = S.TASKINGS.find((x) => x.id === 'urgent');
    store.updateTimer({ running: true });
    const r2 = store.applyTasking(u);
    const b = store.get().timer;
    store.updateTimer({ running: false });
    return { r1: r1.cadence, f1: a.focusMinutes, b1: a.breakMinutes, r2: r2.cadence, f2: b.focusMinutes, cad: t.cadence, all: S.TASKINGS.every((x) => Array.isArray(x.cadence) && x.cadence.length === 2) };
  });
  ok(tk.all, 'every tasking has a cadence');
  ok(tk.r1 === 'set' && tk.f1 === 90 && tk.b1 === 15, 'Long-haul sets 90/15 when idle: ' + JSON.stringify(tk));
  ok(tk.r2 === 'kept' && tk.f2 === 90, 'a running sprint is left alone');
  const weekend = await page.evaluate(async () => { const S = await import('/src/state.ts'); window.__store.applyTasking(S.TASKINGS.find((x) => x.id === 'weekend')); return window.__store.get().config.onCall; });
  ok(weekend === true, 'the weekend duty tasking brings the work phone');

  // ---- Toast text for a tasking picked from the list
  await page.evaluate(() => window.__store.updateTimer({ running: false }));

  // ---- Today's mix keeps a pinned backdrop
  const daily = await page.evaluate(() => {
    const store = window.__store;
    store.updateConfig({ world: 'residence', timeOfDay: 'golden', weather: 'mist' }, true);
    store.updateUI({ followStation: false });
    store.applyDailyCable();
    const a = store.get().config;
    store.updateUI({ followStation: true });
    return { world: a.world, tod: a.timeOfDay, weather: a.weather };
  });
  ok(daily.world === 'residence' && daily.tod === 'golden' && daily.weather === 'mist', "Today's mix keeps the pinned backdrop: " + JSON.stringify(daily));

  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log(`${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
