// Neon Grid City: Synthwave brings it again, it is drawn by the shader (not the fallback), the wet grid
// follows the rain, and the airship follows its schedule (none under reduced motion, cut short and not
// recorded if reduced motion comes on mid-pass) and goes in the Passport once seen.
// Dev server only (imports the dev modules).
// Usage: BASE=http://localhost:5173/ node neon.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (page, s) => page.evaluate((q) => { const el = document.querySelector(q); if (!el) throw new Error('no ' + q); el.click(); }, s);
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const HOOKS = async (page) => {
  await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const P = S.Store.prototype;
    if (!P.__h) { P.__h = 1; const get = P.get; P.get = function () { window.__store = this; return get.call(this); }; }
    const ent = performance.getEntriesByType('resource').map((e) => e.name);
    const R = await import(ent.filter((n) => /\/src\/visuals\/renderer\.ts/.test(n)).pop() || '/src/visuals/renderer.ts');
    const RP = R.WorldRenderer.prototype;
    if (!RP.__h) { RP.__h = 1; const rf = RP.renderFrame; RP.renderFrame = function (...a) { window.__r = this; return rf.apply(this, a); }; }
  });
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => !!window.__store && !!window.__r, null, { timeout: 8000 }).catch(() => {});
};

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const errs = [];
  const open = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
    await ctx.addInitScript(() => { if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(BASE, { waitUntil: 'load' });
    await sleep(1000);
    return { ctx, page };
  };

  // ---- 1. The schedule (the module, with a fixed clock) ----
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(async () => {
      const M = await import('/src/visuals/neonSky.ts');
      const E = await import('/src/encounters.ts');
      const run = (secs, opts = {}) => {
        const n = new M.NeonSky();
        const seen = [], lines = [], starts = [], notices = [];
        n.onSeen = (id) => seen.push(id);
        n.onLine = (l) => lines.push(l);
        let last = 0;
        for (let t = 0; t < secs; t += 0.5) {
          n.update(0.5, !!opts.rain, !!opts.rm);
          if (n.uni[0] && !last) { starts.push(t); notices.push(n.uni[2]); }
          last = n.uni[0];
        }
        return { seen, lines, starts, notices };
      };
      const clear = run(3600);
      const rain = run(1800, { rain: true });
      const rm = run(1800, { rm: true });
      // reduced motion mid-pass, before it was seen: gone at once, not recorded
      const n = new M.NeonSky(); const cut = [];
      n.onSeen = (id) => cut.push(id);
      n.force();
      for (let i = 0; i < 20; i++) n.update(0.5, false, false);
      n.update(0.5, false, true);
      const after = n.uni[0];
      // progress runs 0 to 1 across the pass; the wetness eases with the weather
      const p = new M.NeonSky(); p.force(); p.update(40, false, false); const half = p.uni[1];
      const w = new M.NeonSky(); w.update(0.5, true, false); const wet1 = w.wet; for (let i = 0; i < 20; i++) w.update(0.5, true, false); const wet2 = w.wet;
      w.resettle(false); const dry = w.wet;
      return { clear, rain, rm, cut, after, half, wet1, wet2, dry, ids: E.ENCOUNTER_IDS.filter((k) => k.startsWith('neon:')) };
    });
    ok(JSON.stringify(r.ids) === '["neon:airship"]', 'the airship has an encounter id', r.ids);
    ok(r.clear.starts[0] >= 240 && r.clear.starts[0] <= 420, 'the first pass comes 4-7 minutes in', r.clear.starts[0]);
    const gaps = r.clear.starts.slice(1).map((s, i) => s - r.clear.starts[i]);
    ok(gaps.length >= 3 && gaps.every((g) => g >= 80 + 540 - 1 && g <= 80 + 840 + 1), 'then one every 9-14 minutes after each pass', gaps);
    ok(r.clear.notices.every((x, i) => i === 0 || x !== r.clear.notices[i - 1]), 'the two notices take turns', r.clear.notices);
    ok(r.clear.seen.length === r.clear.starts.length && r.clear.seen.every((s) => s === 'neon:airship'), 'each pass is reported seen', r.clear.seen);
    ok(r.clear.lines.length === r.clear.starts.length && /airship/.test(r.clear.lines[0]), 'each pass has its caption', r.clear.lines[0]);
    ok(r.rain.starts.length >= 2, 'rain does not stop it', r.rain.starts);
    ok(r.rm.starts.length === 0, 'none under reduced motion', r.rm.starts);
    ok(r.cut.length === 0 && r.after === 0, 'reduced motion mid-pass: gone at once, not recorded', r);
    ok(Math.abs(r.half - 0.5) < 0.01, 'halfway through the pass is halfway across', r.half);
    ok(r.wet1 > 0 && r.wet1 < 0.5 && r.wet2 > 0.99 && r.dry === 0, 'the grid wets with the rain and snaps on arrival', r);
    await ctx.close();
  }

  // ---- 2. In the app: Synthwave brings it on the GPU; rain wets the grid; an airship is stamped ----
  {
    const { ctx, page } = await open();
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await HOOKS(page);
    await page.evaluate(() => window.__store.selectGenre('synthwave'));
    await sleep(2000);
    const s = await page.evaluate(() => ({ world: window.__store.get().config.world, active: window.__r.activeWorld, fb: window.__r.sceneOnOverlay, wx: window.__store.get().config.weather, wet: window.__r.neon.wet }));
    ok(s.world === 'neonCity' && s.active === 3, 'Synthwave brings Neon Grid City', s);
    ok(s.fb === false, 'drawn by the shader, not the fallback', s);
    ok(s.wx === 'rain' && s.wet > 0.9, 'Synthwave arrives in rain, and the grid is wet', s);
    // the rooftop beacons follow the kick while the music plays
    const beat = await page.evaluate(async () => {
      const r = window.__r; const v = [];
      const t0 = performance.now(); // the intro has no drums: wait for the first kick (at most a minute)
      while (r.neonBeat() < 0 && performance.now() - t0 < 60000) await new Promise((f) => setTimeout(f, 100));
      for (let i = 0; i < 80; i++) { v.push(r.neonBeat()); await new Promise((f) => setTimeout(f, 50)); }
      const hits = v.filter((x, i) => i > 0 && x > v[i - 1] + 0.2).length; // a new kick: the envelope jumps up
      return { live: v.filter((x) => x >= 0).length, max: Math.max(...v), low: v.filter((x) => x >= 0 && x < 0.3).length, hits, playing: window.__store.get().isPlaying };
    });
    ok(beat.playing && beat.live > 60 && beat.max > 0.6 && beat.low > 5 && beat.hits >= 3 && beat.hits <= 16, 'the beacons flash with the kick (rise and fall, a few a second at most)', beat);
    const still = await page.evaluate(async () => { window.__r.reducedMotion = true; const b = window.__r.neonBeat(); window.__r.reducedMotion = false; return b; });
    ok(still === -1, 'under reduced motion the beacons keep their slow blink', still);
    await page.evaluate(() => document.querySelector('#btn-play-pause').click());
    await sleep(3500);
    const paused = await page.evaluate(() => ({ b: window.__r.neonBeat(), playing: window.__store.get().isPlaying }));
    ok(!paused.playing && paused.b === -1, 'paused: back to the slow blink', paused);
    await page.evaluate(() => document.querySelector('#btn-play-pause').click());
    await sleep(1000);
    await page.evaluate(() => window.__store.updateConfig({ weather: 'clear' }));
    await sleep(6000);
    const dry = await page.evaluate(() => window.__r.neon.wet);
    ok(dry < 0.1, 'clear weather dries the grid', dry);
    await page.evaluate(() => { const n = window.__r.neon; n.force(); n.t = 21; });
    await sleep(2500);
    const line = await page.evaluate(() => window.__store.get().dispatchLine);
    ok(/airship/.test(line || ''), 'the caption shows while playing', line);
    const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
    ok(rec && rec.encounters && typeof rec.encounters['neon:airship'] === 'number', 'the airship goes in the Passport', rec && rec.encounters);
    const u = await page.evaluate(() => Array.from(window.__r.neon.uni));
    ok(u[0] === 1 && u[1] > 0.25 && u[1] < 0.5 && (u[3] === 1 || u[3] === -1), 'the pass is running in the shader uniforms', u);
    await ctx.close();
  }

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  console.log(`neon: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
