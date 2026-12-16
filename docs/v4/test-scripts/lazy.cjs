// v4 Phase 5: lazy world chunks, the service worker's precache and prefetch, Latin-only fonts.
// Usage: node lazy.cjs http://localhost:5193/   (a built preview, i.e. `vite preview` of dist/)
//  - a fresh load fetches the page's script and at most the active scene's chunk, no other scene;
//  - each scene picked fetches its own chunk once and draws, with 0 errors;
//  - Audio-Only from the start fetches no scene code and draws nothing;
//  - only the three Latin font files are requested;
//  - the worker precaches the shell, and on the page's request caches every other scene;
//  - offline, a scene visited before still draws.
const { chromium } = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.argv[2] || 'http://localhost:5193/';
const SCENES = /\/assets\/(range|cloudSea|nightTrain|deepField|rainCorridor|visaWindow|deskInbox|residence|packout|poolside|pixelForest|postcards|pfTraveller|cloudSeaStory|spaceDrift)-[\w-]+\.js$/;
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`); };
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const HOOK = () => {
  window.__draws = 0;
  const G = WebGL2RenderingContext.prototype;
  const da = G.drawArrays;
  G.drawArrays = function (...a) { window.__draws++; return da.apply(this, a); };
};

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const watch = (page) => {
    const t = { scenes: [], fonts: [], errors: [], external: [] };
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(URL) && !u.startsWith('data:') && !u.startsWith('blob:')) t.external.push(u);
      const m = u.match(SCENES);
      if (m) t.scenes.push(m[1]);
      if (/\.woff2$/.test(u)) t.fonts.push(u.split('/').pop());
    });
    page.on('console', (m) => { if (m.type() === 'error') t.errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => t.errors.push(String(e).slice(0, 200)));
    return t;
  };
  const click = (page, s) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, s);

  // ---- 1. a fresh load, then four scenes ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
    await ctx.addInitScript(HOOK);
    const page = await ctx.newPage();
    const t = watch(page);
    await page.goto(URL, { waitUntil: 'load' }); await sleep(2500);
    ok(t.scenes.length <= 1, 'a fresh load fetches at most the active scene', t.scenes);
    ok(await page.evaluate(() => window.__draws) > 0, 'the first scene draws');
    await click(page, '#btn-tune-in'); await sleep(1200);
    await click(page, '#btn-customize'); await click(page, '#tab-backdrop');
    for (const [w, chunk] of [['rainCorridor', 'rainCorridor'], ['pixelForest', 'pixelForest'], ['cloudSea', 'cloudSea'], ['deepField', 'deepField'], ['visaWindow', 'visaWindow']]) {
      const before = t.scenes.length;
      const d0 = await page.evaluate(() => window.__draws);
      await click(page, `[data-world="${w}"]`); await sleep(2500);
      const got = t.scenes.slice(before);
      ok(got.includes(chunk), `${w}: its chunk is fetched on first pick`, got);
      ok(await page.evaluate(() => window.__draws) > d0 + 5, `${w}: draws`);
    }
    ok(t.scenes.filter((s) => s === 'pixelForest').length === 1 && t.scenes.includes('pfTraveller'), '8-Bit Woods: the shader and its walker, each fetched once', t.scenes);
    ok(t.scenes.includes('cloudSeaStory'), 'Above the Weather: its chapters come with it');
    ok(t.scenes.includes('spaceDrift'), 'Deep Field: space drift is fetched on the first visit');
    const before = t.scenes.length;
    await click(page, '[data-world="rainCorridor"]'); await sleep(1500);
    ok(t.scenes.length === before, 'a scene picked again fetches nothing', t.scenes.slice(before));
    ok(t.fonts.length >= 1 && t.fonts.every((f) => /-latin-(wght|opsz)-normal-/.test(f)), 'only Latin font files are requested', t.fonts);
    ok(t.errors.length === 0, 'no console or page errors', t.errors);
    ok(t.external.length === 0, 'no other-origin requests', t.external);

    // ---- 2. Audio-Only from the start (the choice is kept in prefs) ----
    await click(page, '#toggle-audioonly');
    await sleep(800);
    const page2 = await ctx.newPage();
    const t2 = watch(page2);
    await page2.goto(URL, { waitUntil: 'load' }); await sleep(3000);
    const ao = await page2.evaluate(() => document.documentElement.classList.contains('audio-only'));
    ok(ao, 'Audio-Only is kept across a reload');
    ok(t2.scenes.length === 0, 'Audio-Only from the start fetches no scene code', t2.scenes);
    ok(await page2.evaluate(() => window.__draws) === 0, 'Audio-Only from the start draws nothing');
    ok(t2.errors.length === 0, 'Audio-Only: no errors', t2.errors);
    await ctx.close();
  }

  // ---- 3. the service worker: precache, prefetch on request, offline ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(HOOK);
    const page = await ctx.newPage();
    const t = watch(page);
    await page.goto(URL, { waitUntil: 'load' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: 'load' }); await sleep(1500); // now controlled
    const sw = await page.evaluate(async () => {
      const src = await (await fetch('sw.js')).text();
      const pre = JSON.parse(src.match(/const PRECACHE = (.*);/)[1]);
      const later = JSON.parse(src.match(/const LATER = (.*);/)[1]);
      const keys = await caches.keys();
      const c = await caches.open(keys.find((k) => k.startsWith('diplofi-')));
      const has = async (f) => !!(await c.match(new URL(f, location.href).href, { ignoreVary: true }));
      return { pre, later, preCached: (await Promise.all(pre.map(has))).every(Boolean), laterCached: (await Promise.all(later.map(has))).filter(Boolean).length, controlled: !!navigator.serviceWorker.controller };
    });
    ok(sw.controlled, 'the page is controlled by the worker');
    ok(sw.preCached, 'everything in PRECACHE is cached at install', sw.pre.length);
    ok(sw.pre.some((f) => /postcards-/.test(f)) && !sw.pre.some((f) => /(rainCorridor|residence|packout|pixelForest)-/.test(f)), 'PRECACHE: the default scene in, the others out', sw.pre.filter((f) => f.endsWith('.js')));
    ok(sw.pre.filter((f) => f.endsWith('.woff2')).length === 3, 'PRECACHE: the three Latin fonts');
    ok(sw.later.length >= 10, 'LATER lists the other scenes', sw.later.length);
    // visit one scene so it is cached on use, then ask for the rest
    await click(page, '#btn-tune-in'); await sleep(1000);
    await click(page, '#btn-customize'); await click(page, '#tab-backdrop');
    await click(page, '[data-world="residence"]'); await sleep(2500);
    await click(page, '#btn-close-drawer');
    await page.evaluate(() => navigator.serviceWorker.controller.postMessage('diplofi:prefetch'));
    await sleep(4000);
    const n = await page.evaluate(async () => {
      const src = await (await fetch('sw.js')).text();
      const later = JSON.parse(src.match(/const LATER = (.*);/)[1]);
      const c = await caches.open((await caches.keys()).find((k) => k.startsWith('diplofi-')));
      return { total: later.length, cached: (await Promise.all(later.map((f) => c.match(new URL(f, location.href).href, { ignoreVary: true })))).filter(Boolean).length };
    });
    ok(n.cached === n.total, 'on request the worker caches every other scene', n);
    // offline: the scene visited last comes back, drawn
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' }); await sleep(3000);
    ok(await page.evaluate(() => window.__draws) > 5, 'offline: the page and its last scene draw');
    await click(page, '#btn-tune-in').catch(() => {}); await sleep(800);
    await click(page, '#btn-customize'); await click(page, '#tab-backdrop');
    const d0 = await page.evaluate(() => window.__draws);
    await click(page, '[data-world="packout"]'); await sleep(2500);
    ok(await page.evaluate(() => window.__draws) > d0 + 5, 'offline: a prefetched scene draws too');
    ok(t.errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)).length === 0, 'no errors (offline fetch notices aside)', t.errors);
    await ctx.setOffline(false);
    await ctx.close();
  }

  await browser.close();
  console.log(`lazy: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
