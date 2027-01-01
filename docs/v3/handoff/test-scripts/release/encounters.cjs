// Encounters and the very rare roll: what is seen goes in the Passport (encounters), old records keep
// everything, unknown ids are dropped, the roll lands about 1 load in 25 and prefers rares not yet seen,
// and the 8-Bit Woods rare (the carrier pigeon) and a regular scene play and are recorded.
// Dev server only (imports the dev modules; ?rare= is a development override stripped from the build).
// Usage: BASE=http://localhost:5173/ node encounters.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (page, s) => page.evaluate((q) => { const el = document.querySelector(q); if (!el) throw new Error('no ' + q); el.click(); }, s);

// An older Passport record: no encounters field, plus one written by a newer build with an unknown id.
const OLD = { since: 1700000000000, seen: 1700000000000, listenedMin: 321, hourMin: new Array(24).fill(0), languageMin: 4, sprints: 7, stamped: { lofi: 1700000000000 }, cities: {}, firstCode: 'DUBLIN-3592', endorsed: {} };

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async (query, record) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript((rec) => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      localStorage.clear();
      if (rec) localStorage.setItem('diplofi:passport', JSON.stringify(rec));
    }, record);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(BASE + query, { waitUntil: 'load' });
    await sleep(1200);
    // the live renderer, by wrapping renderFrame on the prototype
    await page.evaluate(async () => {
      const ent = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/visuals\/renderer\.ts/.test(n));
      const m = await import(ent.length ? ent[ent.length - 1] : '/src/visuals/renderer.ts');
      const P = m.WorldRenderer.prototype;
      const orig = P.renderFrame;
      P.renderFrame = function (dt, now) { window.__r = this; return orig.call(this, dt, now); };
    });
    return { ctx, page };
  };
  const woods = async (page) => {
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '[data-weather="clear"]');
    await click(page, '[data-world="pixelForest"]');
    await click(page, '#btn-close-drawer');
    await sleep(2500);
  };
  const record = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
  const waitPhase = async (page, want, tries = 160) => {
    for (let i = 0; i < tries; i++) {
      const c = await page.evaluate(() => { const c = window.__r.pfWalker.enc.cur; return c ? { kind: c.kind, phase: c.phase, t: c.t } : null; });
      if (want(c)) return c;
      await sleep(250);
    }
    return null;
  };

  // ---- 1. The roll itself (the module, with a fixed random) ----
  {
    const { ctx, page } = await open('', null);
    const r = await page.evaluate(async () => {
      const E = await import('/src/encounters.ts');
      const all = (but) => Object.fromEntries(Object.keys(E.RARE).filter((k) => k !== but).map((k) => ['rare:' + k, 1]));
      const seq = (xs) => { let i = 0; return () => xs[i++ % xs.length]; };
      let hits = 0;
      const N = 20000;
      let s = 12345;
      const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
      for (let i = 0; i < N; i++) if (E.rollRare({}, rnd)) hits++;
      return {
        odds: E.RARE_ODDS,
        rate: hits / N,
        miss: E.rollRare({}, seq([0.5])),
        edge: E.rollRare({}, seq([1 / 25])),
        unseen: E.rollRare(all('visaCourier'), seq([0.01, 0.99])),
        allSeen: E.rollRare(all(), seq([0.01, 0])),
        ids: E.ENCOUNTER_IDS.length,
      };
    });
    ok(r.odds === 1 / 25, 'odds are 1 in 25', r.odds);
    ok(r.rate > 0.034 && r.rate < 0.046, 'about 1 load in 25 rolls a rare', r.rate);
    ok(r.miss === null, 'a roll above the odds arms nothing', r.miss);
    ok(r.edge === null, 'the odds are an open bound', r.edge);
    ok(r.unseen === 'visaCourier', 'a hit picks a rare not yet seen', r.unseen);
    ok(r.allSeen === 'pigeon', 'with every rare seen, any can come round again', r.allSeen);
    ok(r.ids === 20 + 7 + 2 + 3 + 1 + 12 + 13 + 6 + 7 + 5 + 11 + 14, 'every encounter has an id', r.ids); // woods (with the brook's six), space, range, pool, neon, The Border, the window, the train and the Residence, Rain Corridor, Visa Window, Packout Day, Far Station, rare
    await ctx.close();
  }

  // ---- 2. An old record, an unknown id, the carrier pigeon armed ----
  {
    const seeded = { ...OLD, encounters: { 'woods:sheep': 1700000001000, 'bogus:thing': 5, 'rare:pigeon': 'x' } };
    const { ctx, page } = await open('?rare=pigeon', seeded);
    await woods(page);
    const armed = await page.evaluate(() => window.__r.pfWalker.enc.rare);
    ok(armed === 'pigeon', 'the pigeon is armed for the woods', armed);
    // bring the next encounter forward: the armed rare goes first
    await page.evaluate(() => { const e = window.__r.pfWalker.enc; e.walkSec = 0; e.nextAt = 0.5; });
    const c = await waitPhase(page, (c) => c && c.phase === 'act');
    ok(c && c.kind === 'pigeon', 'the pigeon is the next encounter', c);
    const shown = await waitPhase(page, (c) => c && c.t > 4);
    const ink = await page.evaluate(() => { const b = window.__r.pfWalker.enc.ov.buf; let n = 0; for (let i = 3; i < b.length; i += 4) if (b[i]) n++; return n; });
    ok(shown && ink > 800, 'the message box is drawn', ink);
    await waitPhase(page, (c) => !c, 200);
    await sleep(1500);
    const rec = await record(page);
    ok(rec && typeof rec.encounters['rare:pigeon'] === 'number' && rec.encounters['rare:pigeon'] > 1e12, 'the pigeon is recorded with a time', rec && rec.encounters);
    ok(rec && rec.encounters['woods:sheep'] === 1700000001000, 'what was seen before is kept', rec && rec.encounters);
    ok(rec && !('bogus:thing' in rec.encounters), 'unknown ids are dropped', rec && rec.encounters);
    ok(rec && rec.listenedMin >= 321 && rec.sprints === 7 && rec.firstCode === 'DUBLIN-3592' && rec.stamped.lofi === 1700000000000, 'the rest of the old record is intact', rec);
    const again = await page.evaluate(() => window.__r.pfWalker.enc.rare);
    ok(!again, 'the rare is spent once shown', again);
    await ctx.close();
  }

  // ---- 3. An old record without encounters; a regular woods scene ----
  {
    const { ctx, page } = await open('', OLD);
    await woods(page);
    await page.evaluate(() => { const e = window.__r.pfWalker.enc; e.cur = null; e.armRare('teaCart'); e.walkSec = 0; e.nextAt = 0.5; });
    const c = await waitPhase(page, (c) => c && c.phase === 'act');
    ok(c && c.kind === 'teaCart', 'the tea cart plays', c);
    await waitPhase(page, (c) => !c || c.t > 9);
    await sleep(1500);
    const rec = await record(page);
    ok(rec && rec.encounters && typeof rec.encounters['woods:teaCart'] === 'number', 'a record without encounters gains them', rec && rec.encounters);
    ok(rec && rec.sprints === 7 && rec.firstCode === 'DUBLIN-3592', 'and keeps the rest', rec);
    const n = Object.keys(rec.encounters).length;
    ok(n === 1, 'only what was seen is recorded', rec.encounters);
    await ctx.close();
  }

  // ---- 4. The courier in the Visa line: armed at load, the next one through the door ----
  {
    const { ctx, page } = await open('?rare=visaCourier', null);
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '[data-tod="golden"]');
    await click(page, '[data-world="visaWindow"]');
    await click(page, '#btn-close-drawer');
    await sleep(2500);
    const armed = await page.evaluate(() => window.__r.vwDesk.courierArmed);
    ok(armed === true, 'the courier is armed for the Visa Window', armed);
    // make room in the line and open the door now
    await page.evaluate(() => { const d = window.__r.vwDesk; for (const p of d.people) if (p.slot > 0) p.gone = true; d.arriveIn = 0; });
    let fig = null;
    for (let i = 0; i < 80 && !fig; i++) {
      await sleep(250);
      fig = await page.evaluate(() => { const d = window.__r.vwDesk; const p = d.people.find((q) => q.courier); return p ? { slot: p.slot, armed: d.courierArmed, w: Array.from(d.figs).filter((_, k) => k % 4 === 3 && d.figs[k - 1] > 0) } : null; });
    }
    ok(fig && fig.slot > 0 && fig.armed === false, 'he comes in through the door and joins the line', fig);
    ok(fig && fig.w.some((w) => w < -0.5), 'and goes to the shader as the courier', fig);
    await ctx.close();
  }

  // ---- 5. The motorcade (rare) and the far-off launch (regular): played and recorded ----
  {
    const { ctx, page } = await open('?rare=motorcade', null);
    const scene = async (world) => {
      await click(page, '#btn-customize');
      await click(page, '#tab-backdrop');
      await click(page, `[data-world="${world}"]`);
      await click(page, '#btn-close-drawer');
      await sleep(2500);
    };
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await scene('rainCorridor');
    const armed = await page.evaluate(() => window.__r.rcMot.armed);
    ok(armed === true, 'the motorcade is armed for Rain Corridor', armed);
    await page.evaluate(() => window.__r.rcMot.force());
    await sleep(10500);
    const u = await page.evaluate(() => Array.from(window.__r.rcMot.uni));
    ok(u[0] === 1 && u[1] < 46 && Math.abs(u[2]) > 1, 'it comes down the avenue above or below the camera', u);
    await scene('endlessRange');
    // Rain Corridor's rain came along: rain cuts a launch short, and one cut short is not recorded (the
    // pre-launch review, M4). Clear skies for this one.
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '[data-weather="clear"]');
    await click(page, '#btn-close-drawer');
    await sleep(800);
    await page.evaluate(() => window.__r.rangeEv.force(1));
    // It counts as seen 18 s into the scene's own clock, which can run a little slower than the wall
    // clock under a software renderer: wait for the record, up to 35 s, rather than a fixed time.
    let rec = null;
    for (let i = 0; i < 70; i++) {
      await sleep(500);
      rec = await record(page);
      if (rec && typeof rec.encounters['range:launch'] === 'number') break;
    }
    ok(rec && typeof rec.encounters['rare:motorcade'] === 'number', 'the motorcade is recorded', rec && rec.encounters);
    ok(rec && typeof rec.encounters['range:launch'] === 'number', 'the launch is recorded', rec && rec.encounters);
    await ctx.close();
  }

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  console.log(`encounters: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
