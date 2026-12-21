const { chromium } = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.argv[2] || 'http://localhost:5182/';
const DEV = !process.argv[3];
const WORLDS = ['studyWindow', 'tropicalCoast', 'cascadeValley', 'neonCity', 'orbitalHorizon', 'endlessRange', 'cloudSea', 'nightTrain', 'deepField', 'rainCorridor', 'pixelForest', 'visaWindow', 'deskInbox', 'residence', 'packout', 'poolside', 'farStation', 'borderPost'];
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const consoleErrors = [], warnings = [], pageErrors = [], external = [], failed = [];
  let requests = 0;
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); else if (m.type() === 'warning') warnings.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  page.on('request', (r) => { requests++; const u = r.url(); if (!u.startsWith(URL) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
  page.on('requestfailed', (r) => failed.push(r.url() + ' ' + (r.failure()?.errorText || '')));
  const click = (s) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, s);
  await page.goto(URL, { waitUntil: 'load' }); await sleep(1200);
  if (DEV) await require('./lib.cjs').hook(page);
  await click('#btn-tune-in'); await sleep(1500);
  await click('#btn-customize'); await click('#tab-backdrop');
  const seen = [];
  for (const low of [false, true]) {
    if (low) { await click('#toggle-lowpower'); await sleep(500); }
    for (const [i, w] of WORLDS.entries()) {
      await click(`[data-weather="${['clear', 'rain', 'mist', 'starlight'][i % 4]}"]`);
      await click(`[data-world="${w}"]`);
      await sleep(low ? 3500 : 5000);
      const active = await page.evaluate(() => document.querySelector('[data-world].is-active')?.dataset.world);
      let info = '';
      if (DEV) info = await page.evaluate(() => { const r = window.__r, d = r.getDebugInfo(); return ` id=${d.world} webgl=${d.webgl} program=${!!r.programs.get(d.world)} fallbackOnOverlay=${r.sceneOnOverlay} shaderErrors=${d.shaderErrors.length} overlayOpacity="${document.getElementById('overlay-canvas').style.opacity}"`; });
      seen.push(`${low ? 'saver ' : 'normal'} ${w.padEnd(14)} active=${active === w}${info}`);
    }
  }
  await page.screenshot({ path: `smoke-${DEV ? 'dev' : 'build'}-last.png` });
  console.log(seen.join('\n'));
  console.log('requests', requests, '| console.error', consoleErrors.length, consoleErrors, '| pageerror', pageErrors.length, pageErrors, '| other-origin requests', external.length, external, '| failed requests', failed.length, failed);
  console.log('console warnings', warnings.length, [...new Set(warnings)]);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
