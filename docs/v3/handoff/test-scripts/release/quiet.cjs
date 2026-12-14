// Quiet Hours: sky restore on cancel, exact hush, pre-fade levels saved, pause holds the fade,
// whole-mix changes cancel it. Dev server only (reads the store through the dev modules).
// Usage: BASE=http://localhost:5173/ node quiet.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.clock.install();
  await ctx.addInitScript(() => localStorage.clear());
  await page.goto(BASE);
  const hash = await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const c = S.createDefaultConfig('lofi', 'GENEVA-BRIEFING-042');
    c.timeOfDay = 'golden';
    return S.encodeConfigToHash(c);
  });
  await page.goto(BASE + hash);
  await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const P = S.Store.prototype;
    const get = P.get;
    P.get = function () { window.__store = this; return get.call(this); };
  });
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await page.clock.runFor(1500);
  const st = () => page.evaluate(() => { const s = window.__store.get(); return { cfg: s.config, q: s.quietHours, playing: s.isPlaying }; });
  const saved = () => page.evaluate(async () => { const S = await import('/src/state.ts'); const p = JSON.parse(localStorage.getItem('diplofi:v2') || '{}'); return p.lastHash ? S.decodeConfigFromHash(p.lastHash) : null; });
  const jump = async (ms) => { const now = await page.evaluate(() => Date.now()); await page.clock.setSystemTime(now + ms); await page.clock.runFor(1200); };
  const toggle = () => page.evaluate(() => document.getElementById('toggle-quiet').click());

  let s = await st();
  const e0 = s.cfg.energy, d0 = s.cfg.drumsLevel, v0 = s.cfg.vocals;
  ok(s.playing, 'playing at start');
  await toggle();
  await page.clock.runFor(1200);
  await jump(11 * 60e3);
  s = await st();
  ok(s.q.active && s.cfg.timeOfDay === 'midnight', 'past halfway the sky is midnight: ' + s.cfg.timeOfDay);
  ok(s.cfg.energy < e0 - 0.1, 'energy is fading');
  await page.clock.runFor(1500);
  let last = await saved();
  ok(last && Math.abs(last.energy - e0) < 0.01 && Math.abs(last.drumsLevel - d0) < 0.01, 'saved last mix keeps pre-fade levels');

  // pause holds the fade
  const eBefore = s.cfg.energy;
  await page.evaluate(() => document.getElementById('btn-play-pause').click());
  await page.clock.runFor(1500);
  await jump(6 * 60e3);
  s = await st();
  ok(!s.playing && s.q.active, 'paused, still active');
  ok(Math.abs(s.cfg.energy - eBefore) < 0.02, `energy held while paused (${eBefore.toFixed(3)} -> ${s.cfg.energy.toFixed(3)})`);
  ok(/Paused with the music/.test(await page.textContent('#quiet-desc')), 'desc says paused');
  await page.evaluate(() => document.getElementById('btn-play-pause').click());
  await page.clock.runFor(2500);
  s = await st();
  ok(s.playing && s.q.active && Math.abs(s.cfg.energy - eBefore) < 0.03, `resumes from where it was (${s.cfg.energy.toFixed(3)})`);

  // cancel puts the sky and levels back
  await toggle();
  await page.clock.runFor(1200);
  s = await st();
  ok(!s.q.active && s.cfg.timeOfDay === 'golden', 'cancel restores the sky: ' + s.cfg.timeOfDay);
  ok(Math.abs(s.cfg.energy - e0) < 1e-6 && Math.abs(s.cfg.drumsLevel - d0) < 1e-6 && Math.abs(s.cfg.vocals - v0) < 1e-6, 'cancel restores the levels');

  // a full fade ends exactly on the hush, and the saved mix is the pre-fade one
  await toggle();
  await page.clock.runFor(1200);
  await jump(21 * 60e3);
  s = await st();
  ok(!s.q.active && s.q.hushed, 'complete and hushed');
  ok(s.cfg.drumsLevel === 0, 'drums exactly 0: ' + s.cfg.drumsLevel);
  ok(Math.abs(s.cfg.energy - Math.max(0.08, e0 * 0.15)) < 1e-9, 'energy on target');
  await page.clock.runFor(1500);
  last = await saved();
  ok(last && Math.abs(last.energy - e0) < 0.01 && Math.abs(last.drumsLevel - d0) < 0.01, 'after the hush the saved mix is still pre-fade');
  // a hand on a slider makes the hush the listener's own mix
  await page.evaluate(() => { const el = document.getElementById('slider-energy'); el.value = '0.3'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.clock.runFor(1500);
  s = await st();
  last = await saved();
  ok(!s.q.hushed && last && Math.abs(last.drumsLevel - 0) < 0.01, 'after touching a slider the saved mix follows the screen');

  // a whole-mix change cancels Quiet Hours, with a note
  await toggle();
  await page.clock.runFor(1200);
  await jump(3 * 60e3);
  await page.evaluate(() => document.getElementById('btn-reset-mix').click());
  await page.clock.runFor(800);
  s = await st();
  ok(!s.q.active, 'Reset cancels Quiet Hours');
  ok(/Quiet hours cancelled/.test(await page.textContent('#toast').catch(() => '') || await page.evaluate(() => document.body.innerText)), 'toast mentions it');
  // undo also cancels
  await toggle();
  await page.clock.runFor(1200);
  await page.keyboard.press('Control+z');
  await page.clock.runFor(800);
  s = await st();
  ok(!s.q.active, 'Undo cancels Quiet Hours');
  // a link cancels
  await toggle();
  await page.clock.runFor(1200);
  const h2 = await page.evaluate(async () => { const S = await import('/src/state.ts'); return S.encodeConfigToHash(S.createDefaultConfig('jazz', 'OSLO-DEMARCHE-908')); });
  await page.evaluate((h) => { location.hash = h; }, h2);
  await page.clock.runFor(800);
  s = await st();
  ok(!s.q.active && s.cfg.genre === 'jazz', 'a link cancels Quiet Hours');
  // a station change carries on
  await toggle();
  await page.clock.runFor(1200);
  await page.keyboard.press(']');
  await page.clock.runFor(1500);
  s = await st();
  ok(s.q.active, 'a station change keeps fading');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(`quiet: ${pass}/${pass + fail}`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
