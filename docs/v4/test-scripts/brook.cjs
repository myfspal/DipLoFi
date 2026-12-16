// 8-Bit Woods: the encounters on the brook (pfEncounter.ts, owner 16 Dec 2026) and the very rare
// message in a bottle, shown in the 8-Bit Quest box (pfNote.ts, rare:bottle).
// Each brook encounter plays, holds the courier and is recorded once as woods:<kind>; the paper lanterns
// come only at night and the stepping stones only in rain. The bottle: armed only by the roll at load;
// its message types out in the opening's box, centred and clear of the top bar, takes no focus or
// pointer, is read out once to screen readers; Esc closes it (and only then goes on down the ladder);
// leaving the woods or Audio-Only takes it down; a still box under reduced motion; recorded as
// rare:bottle with its own stamp. 0 errors and 0 other-origin requests.
// Dev server only (?rare= is a development override stripped from the build).
// Usage: BASE=http://localhost:5173/ node brook.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (page, s) => page.evaluate((q) => { const el = document.querySelector(q); if (!el) throw new Error('no ' + q); el.click(); }, s);
const NOTE = "The scroll outlines the entire 3 FAM. You don't have time for this.";
const BROOK = ['pouchOverboard', 'mailBoat', 'duckConvoy', 'heron', 'paperLanterns', 'steppingStones'];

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
    await click(page, '#btn-tune-in');
    await sleep(1200);
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '[data-world="pixelForest"]');
    await click(page, `[data-tod="${opts.tod || 'golden'}"]`);
    await click(page, `[data-weather="${opts.weather || 'clear'}"]`);
    await click(page, '#btn-close-drawer');
    await sleep(600);
    if (opts.zen !== false) await page.keyboard.press('h');
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate(() => !!(window.__r && window.__r.pfWalker && window.__r.activeWorld === 10))) break;
      await sleep(250);
    }
    await sleep(1500);
    return { ctx, page };
  };
  const cur = (page) => page.evaluate(() => { const c = window.__r.pfWalker.enc.cur; return c ? { kind: c.kind, phase: c.phase, t: c.t } : null; });
  const trigger = (page, kind) => page.evaluate((k) => { const e = window.__r.pfWalker.enc; if (k) { e.bag = [k]; e.last = null; } e.nextAt = e.walkSec + 0.2; }, kind);
  const seen = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || '{}'));
  const waitFor = async (page, fn, arg, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(250); } return false; };
  const note = (page) => page.evaluate(() => { const c = document.querySelector('canvas.pf-note'); if (!c) return null; const r = c.getBoundingClientRect(); const live = [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).filter(Boolean); return { x: r.left, y: r.top, w: r.width, h: r.height, pe: getComputedStyle(c).pointerEvents, hidden: c.getAttribute('aria-hidden'), live, vw: innerWidth, bar: document.querySelector('.hud-top')?.getBoundingClientRect().bottom ?? 0, focus: document.activeElement === c }; });

  // ---- 1. Each brook encounter plays and is recorded once ----
  {
    const ctxs = [];
    for (const kind of BROOK) {
      const night = kind === 'paperLanterns';
      const rain = kind === 'steppingStones';
      const { ctx, page } = await open('', { tod: night ? 'midnight' : 'golden', weather: rain ? 'rain' : 'clear' });
      ctxs.push(ctx);
      await trigger(page, kind);
      const started = await waitFor(page, (k) => { const c = window.__r.pfWalker.enc.cur; return c && c.kind === k && c.phase === 'act'; }, kind, 45000);
      ok(started, `${kind}: comes along and the courier stops for it`, await cur(page));
      const held = await page.evaluate(() => window.__r.pfWalker.enc.busy && window.__r.pfWalker.enc.uni[3] > 0);
      ok(held, `${kind}: holds the courier and its scenery is drawn`);
      const rec = await waitFor(page, (k) => (JSON.parse(localStorage.getItem('diplofi:passport') || '{}').encounters || {})[`woods:${k}`] > 0, kind, 30000);
      ok(rec, `${kind}: recorded as woods:${kind}`, Object.keys((await seen(page)).encounters || {}));
      const done = await waitFor(page, () => !window.__r.pfWalker.enc.cur, null, 60000);
      ok(done, `${kind}: plays out, the courier walks on and the scenery scrolls away`, await cur(page));
      const p = await seen(page);
      ok(!(p.encounters || {})['rare:bottle'] && !(p.encounters || {})[`rare:${kind}`], `${kind}: not counted as a rare`, p.encounters);
      await ctx.close();
    }
  }

  // ---- 2. Lanterns only at night, stepping stones only in rain ----
  {
    const { ctx, page } = await open('', { tod: 'golden', weather: 'clear' });
    await trigger(page, 'paperLanterns');
    await waitFor(page, () => !!window.__r.pfWalker.enc.cur, null, 10000);
    const c1 = await cur(page);
    ok(c1 && c1.kind !== 'paperLanterns', 'no paper lanterns by day: another encounter comes instead', c1);
    await page.evaluate(() => window.__r.pfWalker.enc.freshVisit());
    await trigger(page, 'steppingStones');
    await waitFor(page, () => !!window.__r.pfWalker.enc.cur, null, 10000);
    const c2 = await cur(page);
    ok(c2 && c2.kind !== 'steppingStones', 'no stepping stones without rain', c2);
    await ctx.close();
  }

  // ---- 3. Not armed without the roll ----
  {
    const { ctx, page } = await open('');
    await trigger(page, null);
    await waitFor(page, () => !!window.__r.pfWalker.enc.cur, null, 10000);
    const c = await cur(page);
    ok(c && c.kind !== 'bottle', 'without the roll, the next encounter is not the bottle', c);
    await ctx.close();
  }

  // ---- 4. The bottle: its message in the 8-Bit Quest box ----
  {
    const { ctx, page } = await open('?rare=bottle');
    await trigger(page, null);
    const started = await waitFor(page, () => { const c = window.__r.pfWalker.enc.cur; return c && c.kind === 'bottle' && c.phase === 'act'; }, null, 45000);
    ok(started, 'the roll armed the bottle: it floats down and the courier stops', await cur(page));
    ok(await page.evaluate(() => !document.querySelector('canvas.pf-note')), 'no box before he has the scroll out');
    const shown = await waitFor(page, () => !!document.querySelector('canvas.pf-note'), null, 8000);
    ok(shown, 'the box comes up once he reads the scroll');
    const n = await note(page);
    ok(n && n.live.includes(NOTE), 'the message, word for word, for screen readers', n && n.live);
    ok(n && Math.abs(n.x + n.w / 2 - n.vw / 2) <= 2, 'centred across the screen', n);
    ok(n && n.y >= n.bar, 'below the top bar', n);
    ok(n && n.pe === 'none' && n.hidden === 'true' && !n.focus, 'takes no pointer or focus, and the canvas is hidden from screen readers', n);
    await sleep(1500);
    const typed = await page.evaluate(() => window.__r.pfWalker.enc.cur && window.__r.pfWalker.enc.cur.t);
    ok(typed > 4.6, 'the courier is reading while it is up', typed);
    const p = await seen(page);
    ok(p.encounters && p.encounters['rare:bottle'] > 0, 'recorded as rare:bottle', p.encounters);
    ok(p.endorsed && p.endorsed.bottle > 0, 'with its own stamp', p.endorsed);
    ok(!(p.encounters || {})['woods:bottle'], 'not as a woods encounter', p.encounters);
    // it goes by itself
    const gone = await waitFor(page, () => !document.querySelector('canvas.pf-note'), null, 14000);
    ok(gone, 'the box goes by itself once read');
    const floated = await waitFor(page, () => { const c = window.__r.pfWalker.enc.cur; return !c || c.phase !== 'act'; }, null, 12000);
    ok(floated, 'then the bottle goes on down the brook and the courier walks on');
    const noLive = await page.evaluate((t) => ![...document.querySelectorAll('[role="status"]')].some((e) => e.textContent === t), NOTE);
    ok(noLive, 'the screen-reader text is cleared with the box');
    await ctx.close();
  }

  // ---- 5. Esc closes it, then goes on down the ladder; leaving the woods takes it down ----
  {
    const { ctx, page } = await open('?rare=bottle');
    await trigger(page, null);
    await waitFor(page, () => !!document.querySelector('canvas.pf-note'), null, 50000);
    await sleep(600);
    await page.keyboard.press('Escape');
    const closed = await waitFor(page, () => !document.querySelector('canvas.pf-note'), null, 1500);
    ok(closed, 'Esc closes the box');
    const zen = () => page.evaluate(() => document.body.classList.contains('zen-mode'));
    ok(await zen(), 'that Esc did not also leave Zen');
    await page.keyboard.press('Escape');
    await sleep(400);
    ok(!(await zen()), 'the next Esc goes on down the ladder and leaves Zen');
    await ctx.close();
  }
  {
    const { ctx, page } = await open('?rare=bottle', { zen: false });
    await trigger(page, null);
    await waitFor(page, () => !!document.querySelector('canvas.pf-note'), null, 50000);
    const n = await note(page);
    ok(n && n.y >= n.bar, 'with the controls up, still below the top bar', n);
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '[data-world="cloudSea"]');
    const away = await waitFor(page, () => !document.querySelector('canvas.pf-note'), null, 6000);
    ok(away, 'leaving the woods takes the box down');
    await ctx.close();
  }

  // ---- 6. Reduced motion: a still box, whole at once; a phone ----
  {
    const { ctx, page } = await open('?rare=bottle', { reduced: true });
    await trigger(page, null);
    const t = await waitFor(page, () => { const c = window.__r.pfWalker.enc.cur; return c && c.kind === 'bottle' && c.phase === 'tableau'; }, null, 15000);
    ok(t, 'reduced motion: the bottle is a still tableau');
    const shown = await waitFor(page, () => !!document.querySelector('canvas.pf-note'), null, 8000);
    ok(shown, 'reduced motion: the box comes up');
    const rec = await waitFor(page, () => (JSON.parse(localStorage.getItem('diplofi:passport') || '{}').encounters || {})['rare:bottle'] > 0, null, 6000);
    ok(rec, 'reduced motion: recorded', (await seen(page)).encounters);
    await ctx.close();
  }
  {
    const { ctx, page } = await open('?rare=bottle', { viewport: { width: 390, height: 844 } });
    await trigger(page, null);
    await waitFor(page, () => !!document.querySelector('canvas.pf-note'), null, 50000);
    const n = await note(page);
    ok(n && n.x >= 4 && n.x + n.w <= n.vw - 4, 'on a phone the box fits across the screen', n);
    await ctx.close();
  }

  ok(errs.length === 0, '0 errors', errs.slice(0, 5));
  ok(foreign.length === 0, '0 other-origin requests', foreign.slice(0, 5));
  console.log(`brook: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
