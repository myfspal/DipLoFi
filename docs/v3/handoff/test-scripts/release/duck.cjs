// FEAT-04 Hallway knock: D ducks the music and brings it back; the volume keys and slider end a duck;
// the Mini Player has a duck button. Dev server only (reads the store through the dev modules).
// Usage: BASE=http://localhost:5173/ node duck.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d)); } };
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    localStorage.clear();
    // Dock the Mini Player in the page, where the test can reach it.
    try { delete window.documentPictureInPicture; Object.defineProperty(window, 'documentPictureInPicture', { value: undefined }); } catch {}
    // Every gain target the page sets, so the master level can be read back.
    window.__targets = [];
    const st = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (v, t, tc) { window.__targets.push({ v, tc }); return st.call(this, v, t, tc); };
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(BASE);
  await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const get = S.Store.prototype.get;
    S.Store.prototype.get = function () { window.__store = this; return get.call(this); };
  });
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1500);
  await page.locator('body').click({ position: { x: 700, y: 200 } }).catch(() => {});
  const st = () => page.evaluate(() => {
    const s = window.__store.get();
    return {
      ducked: s.ducked, volume: s.volume, muted: s.muted, playing: s.isPlaying,
      toast: document.getElementById('toast-text').textContent,
      cls: document.querySelector('.vol').classList.contains('is-ducked'),
      vt: document.getElementById('slider-volume').getAttribute('aria-valuetext'),
    };
  });
  // The master gain is the only one set with the volume taper (v * v * 0.9).
  const master = (tc) => page.evaluate((tc) => {
    const t = window.__targets.filter((x) => tc === undefined || Math.abs(x.tc - tc) < 1e-6);
    return t.length ? t[t.length - 1].v : null;
  }, tc);

  let s = await st();
  ok(s.playing && !s.ducked, 'playing, not ducked', s);
  const v = s.volume;
  await page.keyboard.press('d');
  await page.waitForTimeout(300);
  s = await st();
  ok(s.ducked, 'D ducks', s);
  ok(/ducked/i.test(s.toast), 'a toast says so', s.toast);
  ok(s.cls && /ducked/.test(s.vt), 'the volume control shows it', s);
  let m = await master(0.2);
  const want = (v * 0.35) ** 2 * 0.9;
  ok(m !== null && Math.abs(m - want) < 1e-4, 'the master level drops to the duck level, eased', { m, want });
  ok(s.volume === v, 'the slider level is kept', s);

  await page.keyboard.press('d');
  await page.waitForTimeout(300);
  s = await st();
  ok(!s.ducked && !s.cls, 'D again brings it back', s);
  m = await master(0.2);
  ok(m !== null && Math.abs(m - v * v * 0.9) < 1e-4, 'the master level is back, eased', { m, full: v * v * 0.9 });

  // ---- The volume keys and the slider end a duck
  await page.keyboard.press('d');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  s = await st();
  ok(!s.ducked && Math.abs(s.volume - (v - 0.05)) < 1e-6, 'Down ends the duck at the new level', s);
  await page.keyboard.press('d');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(200);
  s = await st();
  ok(!s.ducked, 'Up ends the duck', s);
  await page.keyboard.press('d');
  await page.evaluate(() => { const el = document.getElementById('slider-volume'); el.value = '50'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(200);
  s = await st();
  ok(!s.ducked && s.volume === 0.5, 'moving the slider ends the duck', s);

  // ---- Mute and duck are separate; pause keeps a duck
  await page.keyboard.press('d');
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  s = await st();
  ok(s.ducked && s.muted, 'mute leaves the duck alone', s);
  await page.keyboard.press('m');
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  await page.keyboard.press('Space');
  await page.waitForTimeout(800);
  s = await st();
  ok(s.playing && s.ducked, 'a pause keeps the duck', s);
  m = await master(0.04); // a resume sets the master at the plain rate
  ok(m !== null && Math.abs(m - (0.5 * 0.35) ** 2 * 0.9) < 1e-4, 'and plays on at the duck level', m);
  await page.keyboard.press('d');

  // ---- Not while typing
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.type = 'text'; i.id = 'tmp-typing';
    document.body.appendChild(i);
    i.focus();
  });
  await page.keyboard.press('d');
  s = await st();
  ok(!s.ducked, 'typing a d in a text field does not duck', s);
  await page.evaluate(() => document.getElementById('tmp-typing').remove());

  // ---- Help sheet
  const help = await page.evaluate(() => document.body.innerHTML.includes('Duck the music for a knock at the door'));
  ok(help, 'the guide lists D');

  // ---- Mini Player (docked in the page here: headless Chromium has no Document Picture-in-Picture)
  await page.click('#btn-popout');
  await page.waitForSelector('[data-mini="duck"]');
  await page.click('[data-mini="duck"]');
  await page.waitForTimeout(200);
  let pressed = await page.getAttribute('[data-mini="duck"]', 'aria-pressed');
  s = await st();
  ok(s.ducked && pressed === 'true', 'the Mini Player button ducks and reads pressed', { s, pressed });
  const label = await page.getAttribute('[data-mini="duck"]', 'aria-label');
  ok(/back up/.test(label), 'its label says what it will do next', label);
  await page.keyboard.press('d');
  await page.waitForTimeout(200);
  pressed = await page.getAttribute('[data-mini="duck"]', 'aria-pressed');
  ok(pressed === 'false', 'D on the page updates the Mini Player button', pressed);
  await page.screenshot({ path: (process.env.SHOT_DIR || '.') + '/mini-duck.png', clip: { x: 900, y: 600, width: 540, height: 300 } });

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`duck: ${pass}/${pass + fail}`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
