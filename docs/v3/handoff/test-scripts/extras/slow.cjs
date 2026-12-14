// The slow endorsements and the promotion toast. Needs the dev server (it imports /src/passport.ts).
// R&R: the clock jumps past a whole sprint and a whole break (no hours of frames). Hours of the day,
// Night Differential and Language Study: the Passport record itself, fed 30 hours from 00:30. Promotion: a record
// seeded just under 8 h, then a few seconds of real listening. Usage: BASE=http://localhost:5173/ node slow.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let fails = 0;
const check = (n, ok, d) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? ' :: ' + JSON.stringify(d) : ''}`); };
const rec = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch({ args: ARGS });

  // ---- R&R: a whole break, on a clock that jumps.
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    await p.clock.install({ time: Date.now() });
    await p.goto(BASE);
    await p.waitForSelector('#btn-tune-in');
    await p.click('#btn-tune-in');
    await p.clock.runFor(1500);
    await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.press('t');
    await p.clock.runFor(1500);
    const jump = async (min) => { await p.clock.setSystemTime(await p.evaluate(() => Date.now()) + min * 60_000); await p.clock.runFor(2500); };
    await jump(25.1); // the sprint ends: a break starts
    const mode = await p.evaluate(() => document.getElementById('hud-timer-label')?.textContent);
    await jump(5.1); // the break runs out on its own
    await p.clock.runFor(1500);
    let r = await rec(p);
    check('R&R TAKEN after a whole break', r?.endorsed.rnr > 0, { mode, endorsed: r && Object.keys(r.endorsed), sprints: r?.sprints });
    check('the sprint was filed', r?.sprints >= 1, r?.sprints);
    await ctx.close();

    // A break switched off by hand earns nothing.
    const ctx2 = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p2 = await ctx2.newPage();
    await p2.goto(BASE);
    await p2.waitForSelector('#btn-tune-in');
    await p2.click('#btn-tune-in');
    await sleep(1200);
    await p2.click('#btn-customize');
    await p2.click('#tab-timer');
    await sleep(300);
    await p2.click('#btn-timer-switch'); // to break
    await p2.click('#btn-timer-toggle'); // start it
    await sleep(2200);
    await p2.click('#btn-timer-switch'); // back to focus by hand
    await sleep(1400);
    r = await rec(p2);
    check('no R&R for a break switched off by hand', r && !r.endorsed.rnr, r && Object.keys(r.endorsed));
    await ctx2.close();
  }

  // ---- The record over 30 hours from midnight, local time.
  {
    const ctx = await b.newContext({ viewport: { width: 800, height: 600 } });
    const p = await ctx.newPage();
    await p.goto(BASE + 'favicon.svg').catch(() => {});
    await p.goto(BASE);
    const out = await p.evaluate(async () => {
      localStorage.removeItem('diplofi:passport');
      const { Passport, rankFor } = await import('/src/passport.ts');
      const pp = new Passport({ stationsHeard: [], lifetimeSprints: 0 });
      const t0 = new Date(2026, 11, 14, 0, 0).getTime();
      const marks = {};
      // 30 hours in 15-second ticks; the last 4 h of it on Language Study.
      for (let t = t0; t < t0 + 30 * 3600_000; t += 15_000) {
        pp.addListening(t, t + 15_000, t >= t0 + 26 * 3600_000);
        const r = pp.get();
        if (!marks.night && r.endorsed.night) marks.night = (t + 15_000 - t0) / 3600_000;
        if (!marks.language && r.endorsed.language) marks.language = (t + 15_000 - t0) / 3600_000;
      }
      const r = pp.get();
      localStorage.removeItem('diplofi:passport');
      return { hourMin: r.hourMin.map((x) => Math.round(x)), listened: r.listenedMin / 60, late: pp.lateMinutes() / 60, marks, rank: rankFor(r.listenedMin / 60).title, ranks: [0, 7.99, 8, 25, 60, 120, 200, 399, 400, 649, 650, 1000, 1500, 2199, 2200, 9000].map((h) => rankFor(h).title) };
    });
    check('30 h counted', Math.abs(out.listened - 30) < 0.01, out.listened);
    check('minutes filed in the local hour they fell in', out.hourMin.slice(0, 6).every((m) => m === 120) && out.hourMin.slice(6).every((m) => m === 60), out.hourMin);
    // After midnight: 00:30-05:00 (4.5 h) on night one, 00:00-05:00 (5 h) on night two, then 00:00-06:30 on day two is past 30 h...
    check('NIGHT DIFFERENTIAL at 10 h after midnight, not before', Math.abs(out.marks.night - 29) < 0.01 && out.late >= 10, { at: out.marks.night, late: out.late });
    check('LANGUAGE DESIGNATED 3i after 3 h on Language Study', Math.abs(out.marks.language - 29) < 0.01, out.marks.language);
    check('rank ladder thresholds', JSON.stringify(out.ranks) === JSON.stringify(['Third Secretary', 'Third Secretary', 'Second Secretary', 'First Secretary', 'Counselor', 'Minister-Counselor', 'Chargé d’Affaires, a.i.', 'Chargé d’Affaires, a.i.', 'Ambassador Extraordinary and Plenipotentiary', 'Ambassador Extraordinary and Plenipotentiary', 'Assistant Secretary', 'Under Secretary', 'Deputy Secretary', 'Deputy Secretary', 'Secretary of State', 'Secretary of State']), out.ranks);
    await ctx.close();
  }

  // ---- The promotion toast: a record just under 8 h, then real listening.
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const seed = JSON.stringify({ since: Date.now() - 864e5 * 10, seen: Date.now() - 864e5, listenedMin: 8 * 60 - 0.1, hourMin: Array(24).fill(20), stamped: { lofi: 0 }, cities: {}, endorsed: {} });
    await ctx.addInitScript(`if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('diplofi:passport', ${JSON.stringify(seed)}); }`);
    const p = await ctx.newPage();
    const toasts = [];
    await p.exposeFunction('__toast', (t) => toasts.push(t));
    await p.addInitScript(() => { let last = ''; setInterval(() => { const t = document.querySelector('.toast'); const s = t && getComputedStyle(t).opacity > 0.5 ? t.textContent : ''; if (s && s !== last) window.__toast(s); last = s; }, 200); });
    await p.goto(BASE);
    await p.waitForSelector('#btn-tune-in');
    await p.click('#btn-tune-in');
    await sleep(17_000);
    const r = await rec(p);
    check('promoted at 8 h, mentioned once in a toast', toasts.filter((t) => /Promoted to Second Secretary\. Senate confirms\./.test(t)).length === 1, toasts);
    check('no toast for endorsements', !toasts.some((t) => /endorse/i.test(t)));
    check('record now past 8 h', r?.listenedMin >= 480, r?.listenedMin);
    await ctx.close();
  }

  await b.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
