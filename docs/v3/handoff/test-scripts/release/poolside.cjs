// Poolside (Tropical House, R&R Daydreams): the world is wired in, the shader runs on the GPU (not the
// Canvas2D fallback), Tropical House brings it and Bossa Nova keeps the coast, and its three encounters
// (the courier sunbathing, a PCS box, fireworks) follow their schedule, are cut short in rain, under
// reduced motion and at the wrong time of day, and go in the Passport once seen.
// Dev server only (imports the dev modules).
// Usage: BASE=http://localhost:5173/ node poolside.cjs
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

  // ---- 1. The data: world, station defaults, encounter ids ----
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(async () => {
      const S = await import('/src/state.ts');
      const E = await import('/src/encounters.ts');
      const G = await import('/src/visuals/glsl/index.ts');
      const order = S.WORLD_ORDER;
      return {
        meta: S.WORLDS.poolside,
        order: order.indexOf('poolside') - order.indexOf('tropicalCoast'),
        inOrder: order.includes('poolside'),
        ids: E.ENCOUNTER_IDS.filter((k) => k.startsWith('pool:')),
        count: G.WORLD_COUNT,
      };
    });
    ok(r.meta && r.meta.name === 'Poolside' && r.meta.kind === 'postcard', 'Poolside is a postcard world', r.meta);
    ok(r.inOrder && r.order === 1, 'Poolside comes straight after Tropical Coast in the list', r.order);
    ok(JSON.stringify(r.ids) === JSON.stringify(['pool:sunbather', 'pool:box', 'pool:fireworks']), 'the three encounter ids', r.ids);
    ok(r.count === 16, 'sixteen world programs', r.count);
    await ctx.close();
  }

  // ---- 2. The schedule (the module, with a fixed clock) ----
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(async () => {
      const M = await import('/src/visuals/poolside.ts');
      const run = (tod, secs, opts = {}) => {
        const p = new M.PoolScene();
        const seen = [], lines = [], kinds = [];
        p.onSeen = (id) => seen.push(id);
        p.onLine = (l) => lines.push(l);
        let last = 0, first = -1;
        for (let t = 0; t < secs; t += 0.5) {
          p.update(0.5, typeof tod === 'function' ? tod(t) : tod, !!opts.rain, !!opts.rm);
          const k = p.uni[0];
          if (k && k !== last) { kinds.push(k); if (first < 0) first = t; }
          last = k;
        }
        return { seen, lines, kinds, first };
      };
      const day = run(1, 3600);
      const night = run(3, 3600);
      const rain = run(1, 1800, { rain: true });
      const rm = run(1, 1800, { rm: true });
      // a sunbather cut short at dark, before he is seen: not recorded
      const p = new M.PoolScene(); const seenCut = [];
      p.onSeen = (id) => seenCut.push(id);
      p.update(0, 1, false, false); p.force(M.POOL_SUNBATHER);
      for (let i = 0; i < 10; i++) p.update(0.5, 1, false, false);
      for (let i = 0; i < 20; i++) p.update(0.5, 3, false, false);
      const cutT = p.uni[1], cutLen = p.uni[3];
      for (let i = 0; i < 20; i++) p.update(0.5, 3, false, false);
      // a box in rain after it has been seen: recorded, then wound down
      const q = new M.PoolScene(); const seenBox = [];
      q.onSeen = (id) => seenBox.push(id);
      q.force(M.POOL_BOX);
      for (let i = 0; i < 40; i++) q.update(0.5, 0, false, false);
      q.update(0.5, 0, true, false);
      const boxLeft = q.uni[3] - q.uni[1];
      // the weights snap on arrival and ease after
      const w = new M.PoolScene(); w.resettle(3); const snapped = Array.from(w.w);
      w.update(0.1, 0, false, false); const eased = Array.from(w.w);
      return { day, night, rain, rm, seenCut, cutT, cutLen, seenBox, boxLeft, snapped, eased };
    });
    ok(r.day.first >= 240 && r.day.first <= 420, 'the first one comes 4-7 minutes in', r.day.first);
    ok(r.day.kinds.length >= 4 && r.day.kinds.every((k) => k === 1 || k === 2) && r.day.kinds.includes(1) && r.day.kinds.includes(2), 'by day: the courier and the box take turns', r.day.kinds);
    ok(r.day.kinds.every((k, i) => i === 0 || k !== r.day.kinds[i - 1]), 'never the same one twice running', r.day.kinds);
    ok(r.night.kinds.length >= 4 && r.night.kinds.every((k) => k === 2 || k === 3) && r.night.kinds.includes(3), 'after dark: the box and the fireworks', r.night.kinds);
    ok(r.day.seen.length === r.day.kinds.length && r.day.seen.every((s) => /^pool:(sunbather|box)$/.test(s)), 'each one played out is reported seen', r.day.seen);
    ok(r.day.lines.length === r.day.kinds.length && r.day.lines.every((l) => typeof l === 'string' && l.length > 10), 'each one has its caption', r.day.lines);
    ok(r.rain.kinds.length === 0, 'none in rain', r.rain.kinds);
    ok(r.rm.kinds.length === 0, 'none under reduced motion', r.rm.kinds);
    ok(r.seenCut.length === 0 && r.cutT >= r.cutLen - 4.01, 'the sunbather is wound down at dark, unrecorded', r);
    ok(r.seenBox.length === 1 && r.seenBox[0] === 'pool:box' && r.boxLeft <= 4.01, 'a box already seen stays recorded when rain winds it down', r);
    ok(r.snapped[3] > 0.99 && r.eased[3] > 0.9 && r.eased[0] > 0.0, 'the time of day snaps on arrival, eases after', { s: r.snapped, e: r.eased });
    await ctx.close();
  }

  // ---- 3. In the app: Tropical brings Poolside on the GPU; Bossa keeps the coast; an encounter is stamped ----
  {
    const { ctx, page } = await open();
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await HOOKS(page);
    await page.evaluate(() => window.__store.selectGenre('tropical'));
    await sleep(1500);
    let s = await page.evaluate(() => ({ world: window.__store.get().config.world, active: window.__r.activeWorld, fb: window.__r.sceneOnOverlay, tod: window.__store.get().config.timeOfDay, wx: window.__store.get().config.weather }));
    ok(s.world === 'poolside' && s.active === 15, 'Tropical House brings Poolside', s);
    ok(s.fb === false, 'drawn by the shader, not the fallback', s);
    const row = await page.evaluate(() => [...document.querySelectorAll('.row-sub')].map((e) => e.textContent).find((t) => /R&R/.test(t)));
    ok(row === 'R&R Daydreams', 'the station row reads R&R Daydreams', row);
    await page.evaluate(() => window.__store.selectGenre('bossa'));
    await sleep(1200);
    s = await page.evaluate(() => window.__store.get().config.world);
    ok(s === 'tropicalCoast', 'Bossa Nova keeps Tropical Coast', s);
    // back to Poolside by day, clear: force the sunbather and bring it to the point it counts as seen
    await page.evaluate(() => { window.__store.selectGenre('tropical'); });
    await sleep(1200);
    await page.evaluate(() => window.__store.updateConfig({ timeOfDay: 'dawn', weather: 'clear' }));
    await sleep(800);
    await page.evaluate(() => { const p = window.__r.pool; p.force(1); p.t = 19; });
    await sleep(2500);
    const line = await page.evaluate(() => window.__store.get().dispatchLine);
    ok(/tan/.test(line || ''), 'the caption shows while playing', line);
    const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
    ok(rec && rec.encounters && typeof rec.encounters['pool:sunbather'] === 'number', 'the sunbather goes in the Passport', rec && rec.encounters);
    const u = await page.evaluate(() => Array.from(window.__r.pool.uni));
    ok(u[0] === 1 && u[1] > 19, 'the encounter is running in the shader uniforms', u);
    await ctx.close();
  }

  // ---- 4. Phone, reduced motion: nothing plays, nothing breaks ----
  {
    const { ctx, page } = await open({ viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await HOOKS(page);
    await page.evaluate(() => window.__store.selectGenre('tropical'));
    await sleep(1200);
    await page.evaluate(() => { const p = window.__r.pool; p.force(2); });
    await sleep(1500);
    const u = await page.evaluate(() => Array.from(window.__r.pool.uni));
    ok(u[0] === 0 || u[1] >= u[3] - 4.01, 'under reduced motion a forced one winds straight down', u);
    await ctx.close();
  }

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  console.log(`poolside: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
