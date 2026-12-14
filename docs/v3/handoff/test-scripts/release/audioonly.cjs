// FEAT-03 Audio only: no frames, no WebGL context, the setting is kept, and turning it off brings the
// scene back. Works on the dev server or a built copy. Usage: BASE=http://localhost:5173/ node audioonly.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d)); } };
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); }
    // Count frames asked for, and every context a canvas hands out.
    window.__raf = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb); };
    window.__ctx = [];
    const gc = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { window.__ctx.push(`${this.id || 'anon'}:${kind}`); return gc.call(this, kind, ...rest); };
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const frames = async (ms) => {
    const a = await page.evaluate(() => window.__raf);
    await page.waitForTimeout(ms);
    return (await page.evaluate(() => window.__raf)) - a;
  };
  const look = () => page.evaluate(() => ({
    cls: document.documentElement.classList.contains('audio-only'),
    canvas: getComputedStyle(document.getElementById('world-canvas')).display,
    card: !document.getElementById('audio-only-card').hidden,
    menu: document.getElementById('menu-audioonly').getAttribute('aria-checked'),
    sw: document.getElementById('toggle-audioonly').getAttribute('aria-checked'),
    saved: JSON.parse(localStorage.getItem('diplofi:v2') || '{}').audioOnly,
    toast: document.getElementById('toast-text').textContent,
  }));

  await page.goto(BASE);
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1500);
  const before = await frames(1500);
  ok(before > 30, 'the scene draws before', before);
  let s = await look();
  ok(!s.cls && s.canvas !== 'none' && !s.card && s.menu === 'false', 'off by default', s);

  // ---- On, from the More menu
  await page.click('#btn-more');
  await page.waitForTimeout(300);
  await page.click('#menu-audioonly');
  await page.waitForTimeout(600);
  s = await look();
  ok(s.cls && s.canvas === 'none', 'the canvases are hidden', s);
  ok(s.card, 'the audio-only card shows', s);
  ok(s.menu === 'true' && s.sw === 'true', 'the menu item and the Backdrop switch read on', s);
  ok(/Audio only/.test(s.toast), 'a toast says so', s.toast);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const during = await frames(2000);
  ok(during <= 2, 'no frames are drawn', during);
  await page.waitForTimeout(500);
  s = await look();
  ok(s.saved === true, 'the setting is saved', s);
  await page.screenshot({ path: (process.env.SHOT_DIR || '.') + '/audio-only.png' });

  // ---- Kept across a reload, and no WebGL context is asked for at all
  await page.reload();
  await page.waitForSelector('#btn-tune-in');
  s = await look();
  ok(s.cls && s.canvas === 'none', 'still on after a reload (landing)', s);
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1200);
  const ctxs = await page.evaluate(() => window.__ctx);
  ok(!ctxs.some((c) => /webgl/.test(c)), 'no WebGL context is created', ctxs);
  ok(!ctxs.includes('world-canvas:2d'), 'the world canvas is left blank for WebGL later', ctxs);
  const boot = await frames(2000);
  ok(boot <= 2, 'no frames after a reload', boot);
  s = await look();
  ok(s.card, 'the card shows after a reload', s);

  // ---- Off, from the card
  await page.click('#btn-audioonly-off');
  await page.waitForTimeout(800);
  s = await look();
  ok(!s.cls && s.canvas !== 'none' && !s.card && s.sw === 'false', 'off again from the card', s);
  const ctxs2 = await page.evaluate(() => window.__ctx);
  ok(ctxs2.includes('world-canvas:webgl2'), 'the WebGL context is made on the way out', ctxs2);
  await page.waitForTimeout(2500);
  const after = await frames(1500);
  ok(after > 30, 'frames come back', after);
  // A WebGL canvas reads back blank once it is on screen, so measure a real screenshot.
  const shot = (await page.screenshot({ clip: { x: 0, y: 0, width: 1440, height: 500 } })).toString('base64');
  const lit = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const o = document.createElement('canvas');
    o.width = 72; o.height = 25;
    const g = o.getContext('2d');
    g.drawImage(img, 0, 0, 72, 25);
    const d = g.getImageData(0, 0, 72, 25).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum / (d.length / 4) / 3;
  }, shot);
  ok(lit > 4, 'the scene is drawn again', lit);
  await page.waitForTimeout(500);
  s = await look();
  ok(s.saved === false, 'off is saved', s);

  // ---- The Backdrop tab switch, and the mix is not touched
  const hashBefore = await page.evaluate(() => location.hash);
  await page.evaluate(() => document.getElementById('toggle-audioonly').click());
  await page.waitForTimeout(400);
  s = await look();
  ok(s.cls && s.sw === 'true', 'the Backdrop switch turns it on', s);
  const hashAfter = await page.evaluate(() => location.hash);
  ok(hashAfter === hashBefore, 'the link does not change', { hashBefore, hashAfter });
  await page.evaluate(() => document.getElementById('toggle-audioonly').click());
  await page.waitForTimeout(400);
  s = await look();
  ok(!s.cls, 'and off again', s);

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`audioonly: ${pass}/${pass + fail}`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
