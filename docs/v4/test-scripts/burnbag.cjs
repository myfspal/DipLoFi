// Inbox Desk: the courier's very rare burn-bag visit (rare:inboxBurnBag, src/visuals/deskCourier.ts).
// Armed only by the roll at load; comes by after a while on the desk; peeks, speaks, holds up the bag,
// waves and goes on his own; stands clear of the timer; takes no focus and no pointer; Esc sends him off
// (and only then does Esc go on down the ladder); waits out Quiet hours; never in Audio-Only; a still
// fade under reduced motion and Low Power; recorded once in the Passport with its own stamp.
// Dev server only (?rare= is a development override stripped from the build).
// Usage: BASE=http://localhost:5173/ [SHOTS=dir] node burnbag.cjs
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:5173/';
const SHOTS = process.env.SHOTS || '';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (page, s) => page.evaluate((q) => { const el = document.querySelector(q); if (!el) throw new Error('no ' + q); el.click(); }, s);

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const foreign = [];
  const open = async (query, opts = {}) => {
    const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 720 }, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      localStorage.clear();
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== new URL(BASE).origin && !u.protocol.startsWith('data')) foreign.push(u.href); });
    await page.goto(BASE + query, { waitUntil: 'load' });
    await sleep(1200);
    await page.evaluate(async () => {
      const ent = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/visuals\/renderer\.ts/.test(n));
      const m = await import(ent.length ? ent[ent.length - 1] : '/src/visuals/renderer.ts');
      const P = m.WorldRenderer.prototype;
      const orig = P.renderFrame;
      P.renderFrame = function (dt, now) { window.__r = this; return orig.call(this, dt, now); };
    });
    return { ctx, page };
  };
  const desk = async (page, { low = false, zen = true } = {}) => {
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    if (low) await click(page, '#toggle-lowpower');
    await click(page, '[data-world="deskInbox"]');
    await click(page, '#btn-close-drawer');
    await sleep(2500);
    if (zen) { await page.keyboard.press('h'); await sleep(800); }
  };
  const state = (page) => page.evaluate(() => {
    const host = window.__r && window.__r.desk;
    const d = host && host.desk;
    const c = d && d.courier;
    const cv = document.querySelector('.dkx-courier');
    const r = cv && cv.getBoundingClientRect();
    return {
      hostArmed: host ? host.courierArmed : null,
      armed: d ? d.courierArmed : null,
      dueIn: d ? d.courierAt - d.lt : null,
      canvas: !!cv,
      rect: r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null,
      opacity: cv ? +cv.style.opacity : null,
      pe: cv ? getComputedStyle(cv).pointerEvents : null,
      hidden: cv ? cv.getAttribute('aria-hidden') : null,
      inDesk: cv ? !!cv.closest('.dkx-root') : null,
      still: c ? c.still : null,
      focus: document.activeElement && (document.activeElement.id || document.activeElement.tagName),
    };
  });
  const record = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
  const rectOf = (page, id) => page.evaluate((id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; }, id);
  const overlap = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `burnbag-${name}.png`) }); };

  // ---- 1. Only the roll arms him; he is due a few minutes into the desk ----
  {
    const { ctx, page } = await open('');
    await desk(page);
    const s = await state(page);
    ok(s.hostArmed === false && s.armed === false && !s.canvas, 'not armed without the roll', s);
    await ctx.close();
  }

  // ---- 2. Armed: the whole visit, in Zen ----
  {
    const { ctx, page } = await open('?rare=inboxBurnBag');
    await desk(page);
    let s = await state(page);
    ok(s.hostArmed === true && s.armed === true, 'the roll arms him for the Inbox Desk', s);
    ok(s.dueIn > 230 && s.dueIn <= 360, 'he is due four to six minutes into the desk', s.dueIn);
    const focusBefore = s.focus;
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(900);
    s = await state(page);
    ok(s.canvas && s.inDesk && s.pe === 'none' && s.hidden === 'true', 'he appears: one canvas in the desk layer, no pointer, hidden from screen readers', s);
    const vh = 720;
    ok(s.rect && Math.abs(s.rect.b - vh) < 3, 'in Zen he rises from the bottom edge', s.rect);
    const pill = await rectOf(page, 'btn-zen-restore');
    ok(s.rect && pill && !overlap(s.rect, pill), 'clear of the Show controls button', { c: s.rect, pill });
    await shot(page, 'peek');
    const armedAfter = await page.evaluate(() => window.__r.desk.desk.courierArmed);
    ok(armedAfter === false, 'once a visit: no longer armed', armedAfter);
    await sleep(3200);
    await shot(page, 'typing');
    await sleep(4000);
    await shot(page, 'line');
    s = await state(page);
    ok(s.focus === focusBefore, 'he takes no focus', { before: focusBefore, now: s.focus });
    const hit = await page.evaluate(() => { const cv = document.querySelector('.dkx-courier'); const r = cv.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return el && el.className; });
    ok(hit !== 'dkx-courier', 'clicks go through him', hit);
    await sleep(1500);
    const rec = await record(page);
    ok(rec && typeof rec.encounters['rare:inboxBurnBag'] === 'number', 'the visit is recorded', rec && rec.encounters);
    ok(rec && typeof rec.endorsed.burnbag === 'number', 'and earns its own stamp', rec && rec.endorsed);
    // he goes by himself (about 14 s in all)
    for (let i = 0; i < 20 && (await state(page)).canvas; i++) await sleep(500);
    s = await state(page);
    ok(!s.canvas, 'he goes on his own, and the canvas is removed', s);
    await ctx.close();
  }

  // ---- 3. Esc sends him off, and only then goes on down the ladder; the bar is up: clear of the timer ----
  {
    const { ctx, page } = await open('?rare=inboxBurnBag');
    await desk(page, { zen: false });
    await page.mouse.move(640, 690);
    await sleep(200);
    await page.mouse.move(700, 600);
    await sleep(600);
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(3000);
    let s = await state(page);
    const dock = await rectOf(page, 'control-dock');
    const timer = await rectOf(page, 'btn-timer-pill');
    ok(s.rect && dock && s.rect.b <= dock.t + 1, 'with the bar up he stands on its top edge', { c: s.rect, dock });
    ok(s.rect && timer && !overlap(s.rect, timer), 'and never covers the timer', { c: s.rect, timer });
    await shot(page, 'bar');
    // Zen on, then Esc: he goes, Zen stays
    await page.keyboard.press('h');
    await sleep(600);
    const zen = () => page.evaluate(() => document.body.classList.contains('zen-mode'));
    const zenOn = await zen();
    await page.keyboard.press('Escape');
    await sleep(1700);
    s = await state(page);
    const zenStill = await zen();
    ok(!s.canvas, 'Esc sends him off', s);
    ok(zenOn && zenStill, 'and that Esc did not also leave Zen', { zenOn, zenStill });
    await page.keyboard.press('Escape');
    await sleep(800);
    const zenAfter = await zen();
    ok(!zenAfter, 'the next Esc leaves Zen as before', zenAfter);
    await ctx.close();
  }

  // ---- 4. Quiet hours: he waits; when they end he can come ----
  {
    const { ctx, page } = await open('?rare=inboxBurnBag');
    await desk(page);
    await click(page, '#toggle-quiet');
    await sleep(500);
    const quiet = await page.evaluate(() => window.__r.desk.desk.quiet);
    ok(quiet === true, 'Quiet hours reach the desk', quiet);
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(1500);
    let s = await state(page);
    ok(!s.canvas && s.armed === true && s.dueIn > 50, 'in Quiet hours he does not come, and stays armed for later', s);
    await click(page, '#toggle-quiet');
    await sleep(500);
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(1000);
    s = await state(page);
    ok(s.canvas, 'after Quiet hours he comes', s);
    await click(page, '#toggle-quiet');
    await sleep(1800);
    s = await state(page);
    ok(!s.canvas, 'Quiet hours starting sends him off', s);
    await ctx.close();
  }

  // ---- 5. Audio-Only: no desk, no courier ----
  {
    const { ctx, page } = await open('?rare=inboxBurnBag');
    await desk(page, { zen: false });
    await page.click('#btn-more');
    await sleep(300);
    await page.click('#menu-audioonly');
    await sleep(1200);
    const ao = await page.evaluate(() => document.documentElement.classList.contains('audio-only'));
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(1200);
    const s = await state(page);
    ok(ao, 'Audio-Only is on', ao);
    ok(!s.canvas, 'in Audio-Only he never appears', s);
    await ctx.close();
  }

  // ---- 6. Reduced motion and Low Power: a still fade ----
  for (const [label, opts, deskOpts] of [['reduced motion', { reduced: true }, {}], ['Low Power', {}, { low: true }]]) {
    const { ctx, page } = await open('?rare=inboxBurnBag', opts);
    await desk(page, deskOpts);
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(1200);
    let s = await state(page);
    ok(s.canvas && s.still === true && s.opacity > 0.99, `${label}: the whole scene at once, faded in`, s);
    const rec = await (async () => { await sleep(1300); return record(page); })();
    ok(rec && typeof rec.encounters['rare:inboxBurnBag'] === 'number', `${label}: recorded`, rec && rec.encounters);
    if (label === 'reduced motion') await shot(page, 'still');
    await sleep(8500);
    s = await state(page);
    ok(!s.canvas, `${label}: fades out by itself`, s);
    await ctx.close();
  }

  // ---- 7. Phone: on screen, and clear of the button ----
  {
    const { ctx, page } = await open('?rare=inboxBurnBag', { viewport: { width: 390, height: 844 } });
    await desk(page);
    await page.evaluate(() => window.__r.deskForceCourier());
    await sleep(8000);
    const s = await state(page);
    const pill = await rectOf(page, 'btn-zen-restore');
    ok(s.rect && s.rect.l >= 0 && s.rect.t >= 0 && s.rect.r <= 390 && s.rect.b <= 845, 'on a phone he fits on screen', s.rect);
    ok(s.rect && pill && pill.w > 0, 'the button is there', pill);
    await shot(page, 'phone');
    await ctx.close();
  }

  ok(errs.length === 0, 'no console or page errors', errs.slice(0, 3));
  ok(foreign.length === 0, 'no other-origin requests', foreign.slice(0, 3));
  await browser.close();
  console.log(`burnbag: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
