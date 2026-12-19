// v4 visuals gate, run against a built preview (vite preview of dist/):
//  - every world compiles and links its minified WebGL2 program, normal and Low Power;
//  - 0 console errors, 0 page errors, 0 other-origin requests, 0 failed requests;
//  - Audio-Only draws nothing and fetches nothing, even when the backdrop is changed.
// Shader failures are caught by wrapping the WebGL2 calls, so it works on minified builds with no dev hooks.
// Usage: node gate.cjs http://localhost:5193/
const { chromium } = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.argv[2] || 'http://localhost:5193/';
const WORLDS = ['studyWindow', 'tropicalCoast', 'cascadeValley', 'neonCity', 'orbitalHorizon', 'endlessRange', 'cloudSea', 'nightTrain', 'deepField', 'rainCorridor', 'pixelForest', 'visaWindow', 'deskInbox', 'residence', 'packout', 'poolside', 'farStation'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    window.__g = { compiled: 0, linked: 0, bad: [], draws: 0 };
    const G = WebGL2RenderingContext.prototype;
    const cs = G.compileShader, lp = G.linkProgram, da = G.drawArrays, de = G.drawElements;
    G.compileShader = function (s) { cs.call(this, s); window.__g.compiled++; };
    G.linkProgram = function (p) {
      lp.call(this, p);
      window.__g.linked++;
      // KHR_parallel_shader_compile: the status is read later; this read forces completion, which is fine in a test
      if (!this.getProgramParameter(p, this.LINK_STATUS)) {
        const sh = this.getAttachedShaders(p) || [];
        window.__g.bad.push({ link: this.getProgramInfoLog(p), logs: sh.map((x) => this.getShaderInfoLog(x)).filter(Boolean).map((l) => l.slice(0, 300)) });
      }
    };
    G.drawArrays = function (...a) { window.__g.draws++; return da.apply(this, a); };
    G.drawElements = function (...a) { window.__g.draws++; return de.apply(this, a); };
  });
  const page = await ctx.newPage();
  const consoleErrors = [], pageErrors = [], external = [], failed = [], scripts = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(URL) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
    if (/\.js(\?|$)/.test(u)) scripts.push(u);
  });
  page.on('requestfailed', (r) => failed.push(r.url() + ' ' + (r.failure()?.errorText || '')));
  const click = (s) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, s);
  const g = () => page.evaluate(() => ({ ...window.__g, bad: window.__g.bad.slice() }));

  await page.goto(URL, { waitUntil: 'load' }); await sleep(1200);
  await click('#btn-tune-in'); await sleep(1500);
  await click('#btn-customize'); await click('#tab-backdrop');
  for (const low of [false, true]) {
    if (low) { await click('#toggle-lowpower'); await sleep(600); }
    for (const w of WORLDS) {
      const before = await g();
      await click(`[data-world="${w}"]`);
      await sleep(low ? 3000 : 4000);
      const after = await g();
      const active = await page.evaluate(() => document.querySelector('[data-world].is-active')?.dataset.world);
      ok(active === w, `${low ? 'low ' : ''}${w} is the active backdrop`, active);
      ok(after.bad.length === before.bad.length, `${low ? 'low ' : ''}${w} compiles and links`, after.bad.slice(before.bad.length));
      ok(after.draws > before.draws, `${low ? 'low ' : ''}${w} draws`, after.draws - before.draws);
    }
  }
  const tot = await g();
  console.log(`programs linked ${tot.linked}, shaders compiled ${tot.compiled}, failures ${tot.bad.length}`);

  // Audio-Only: 0% GPU. Switching the backdrop underneath must neither draw nor fetch a world's code.
  await click('#toggle-lowpower'); await sleep(300);
  await click('#toggle-audioonly'); await sleep(1500);
  const d0 = (await g()).draws, s0 = scripts.length;
  for (const w of ['rainCorridor', 'packout', 'visaWindow', 'cloudSea']) { await click(`[data-world="${w}"]`); await sleep(1200); }
  await sleep(2000);
  const d1 = (await g()).draws;
  ok(d1 === d0, 'Audio-Only draws nothing, also across backdrop changes', d1 - d0);
  ok(scripts.length === s0, 'Audio-Only fetches no world code', scripts.slice(s0));
  await click('#toggle-audioonly'); await sleep(2500);
  ok((await g()).draws > d1, 'leaving Audio-Only draws again');

  ok(consoleErrors.length === 0, 'no console errors', consoleErrors);
  ok(pageErrors.length === 0, 'no page errors', pageErrors);
  ok(external.length === 0, 'no other-origin requests', external);
  ok(failed.length === 0, 'no failed requests', failed);
  console.log(`gate: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
