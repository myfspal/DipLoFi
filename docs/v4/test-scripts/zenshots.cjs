// Settled Zen-mode screenshots of chosen scenes, from a built preview or the dev server.
// Usage: OUT=/path/to/dir node zenshots.cjs http://localhost:5193/ world:tod:weather[:genre][:lowpower] ...
// EVAL='js' runs in the page after settling (dev server: window.__renderer), then waits EVAL_WAIT ms.
// e.g.   node zenshots.cjs http://localhost:5193/ rainCorridor:midnight:rain:synthwave neonCity:twilight:clear
const { chromium } = require('playwright');
const path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.argv[2] || 'http://localhost:5193/';
const OUT = process.env.OUT || '.';
const SETTLE = +(process.env.SETTLE || 6000);
const W = +(process.env.W || 1280), H = +(process.env.H || 720);
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  for (const spec of process.argv.slice(3)) {
    const [world, tod, weather, genre, low] = spec.split(':');
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const click = (s) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, s);
    await page.goto(URL, { waitUntil: 'load' }); await sleep(1000);
    if (genre) await click(`[data-genre="${genre}"]`).catch(() => {});
    await click('#btn-tune-in'); await sleep(1200);
    await click('#btn-customize'); await click('#tab-backdrop');
    if (low === 'low') await click('#toggle-lowpower');
    await click(`[data-world="${world}"]`);
    if (tod) await click(`[data-tod="${tod}"]`);
    if (weather) await click(`[data-weather="${weather}"]`);
    await click('#btn-close-drawer');
    await sleep(800);
    await page.keyboard.press('h');
    await sleep(SETTLE);
    if (process.env.EVAL) { await page.evaluate(process.env.EVAL); await sleep(+(process.env.EVAL_WAIT || 4000)); }
    const file = path.join(OUT, `${spec.replace(/:/g, '-')}.png`);
    await page.screenshot({ path: file });
    console.log(file, errs.length ? errs : 'ok');
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
