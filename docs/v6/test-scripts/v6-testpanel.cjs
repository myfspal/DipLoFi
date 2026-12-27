// The review build's test panel (src/support/testPanel.ts): every entry must begin, and every one the Passport files must
// get as far as being filed. Start the dev server first, with the panel on:  DIPLOFI_TEST=1 npx vite --port 5173
// Run:  node docs/v6/test-scripts/v6-testpanel.cjs [url] [id,id...]
// Once an entry has begun, the scene's own clock is run on without drawing, so a whole pass takes seconds.
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:5173/';
const ONLY = (process.argv[3] || '').split(',').filter(Boolean);
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForSelector('.testp-open');
  const ids = (await page.$$eval('.testp select option', (o) => o.map((x) => x.value))).filter((id) => !ONLY.length || ONLY.includes(id));
  const expected = await page.evaluate(async () => (await import('/src/encounters.ts')).ENCOUNTER_IDS.length);
  let failed = 0;
  if (!ONLY.length && ids.length !== expected + 9) { failed++; console.log(`FAIL ${ids.length} entries for ${expected} encounters and 9 extras`); }
  for (const id of ids) {
    // each one afresh, on whichever hour the last left behind
    if (await page.isVisible('.testp-open')) await page.click('.testp-open');
    await page.selectOption('.testp select', id);
    await page.click('.testp-go');
    const said = () => page.textContent('.testp-say');
    let text = '';
    for (let i = 0; i < 240; i++) { text = await said(); if (/started|did not|never|no hour/.test(text)) break; await page.waitForTimeout(250); }
    let ok = /started/.test(text);
    const extra = !/^(rare|woods|space|range|pool|neon|far|border|window|train|residence|corridor|visa|packout):/.test(id) || id === 'far:shadow';
    if (ok && extra) {
      ok = await page.evaluate((k) => {
        const R = window.__renderer;
        if (k === 'thunder') return window.__audio.thunder.state.nodes > 0;
        if (k === 'avenue:corner') return R.journey.rcTurns.planned;
        if (k.startsWith('water:')) return R.journey.rangeZ > 20 && R.journey.biome.name === (k === 'water:boats' ? 'fjord' : 'mesa');
        if (k === 'far:shadow') return R.fsEnc.shadowing && R.fsEnc.sunlit > 0.5;
        return R.csStory.act >= 0 && R.csStory.chapter(R.csStory.idx).kind === { 'sky:coast': 1, 'sky:front': 2, 'sky:mountains': 3, 'sky:dawn': 4 }[k];
      }, id);
    } else if (ok) {
      if (id.startsWith('space:')) await page.waitForFunction(() => window.__renderer.sd.clock.cur, null, { timeout: 60000 }).catch(() => {});
      await page.evaluate((k) => {
        if (k === 'rare:inboxBurnBag') return; // the desk keeps real time
        const R = window.__renderer, draw = R.renderWebGL;
        R.renderWebGL = () => {};
        let now = performance.now();
        const filed = () => /filed/.test(document.querySelector('.testp-say').textContent); // said only for the one asked for
        let i = 0;
        for (; i < 3000 && !filed(); i++) R.renderFrame(0.1, (now += 100));
        window.__took = i / 10;
        R.renderWebGL = draw;
      }, id);
      ok = await page.waitForFunction(() => /filed/.test(document.querySelector('.testp-say').textContent), null, { timeout: id === 'rare:inboxBurnBag' ? 60000 : 3000 }).then(() => true, () => false);
      text = await said();
    }
    const took = extra ? 0 : await page.evaluate(() => window.__took);
    if (!ok) failed++;
    console.log(ok ? 'ok  ' : 'FAIL', id, '|', text, took ? `(${took} s in)` : '');
  }
  if (errors.length) { failed++; console.log('page errors:', errors.slice(0, 5)); }
  console.log(failed ? `${failed} failed` : `all ${ids.length} passed`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
