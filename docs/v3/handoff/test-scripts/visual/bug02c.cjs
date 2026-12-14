const { launch, sleep, click, ov } = require('./lib.cjs');
const lose = (page) => page.evaluate(() => {
  const c = document.getElementById('world-canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return 'no gl';
  const ext = gl.getExtension('WEBGL_lose_context');
  if (!ext) return 'no ext';
  window.__lc = ext;
  ext.loseContext();
  return 'lost';
});
const restore = (page) => page.evaluate(() => { try { window.__lc.restoreContext(); return 'restored'; } catch (e) { return String(e); } });
const glState = (page) => page.evaluate(() => { const gl = document.getElementById('world-canvas').getContext('webgl2'); return gl ? { lost: gl.isContextLost() } : null; });
(async () => {
  for (const world of ['deskInbox', 'studyWindow', 'visaWindow']) {
    const { browser, page, errors } = await launch();
    await page.goto('http://localhost:5182/', { waitUntil: 'load' });
    await sleep(1200);
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '[data-weather="clear"]');
    await click(page, `[data-world="${world}"]`);
    await sleep(6000);
    await click(page, '#btn-customize'); // close drawer
    await sleep(600);
    console.log(`=== ${world}: before`, await ov(page), await glState(page));
    await page.screenshot({ path: `${process.argv[2]}-${world}-0-before.png` });
    console.log('lose:', await lose(page));
    for (const t of [300, 1500, 4000]) { await sleep(t === 300 ? 300 : t - (t === 1500 ? 300 : 1500)); console.log(`  +${t}ms`, await ov(page), await glState(page)); }
    await page.screenshot({ path: `${process.argv[2]}-${world}-1-lost.png` });
    console.log('restore:', await restore(page));
    await sleep(4000);
    console.log('  after restore', await ov(page), await glState(page));
    await page.screenshot({ path: `${process.argv[2]}-${world}-2-restored.png` });
    console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
