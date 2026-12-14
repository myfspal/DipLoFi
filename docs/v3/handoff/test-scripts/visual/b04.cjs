const { launch, sleep, click, enter, hook, URL } = require('./lib.cjs');
(async () => {
  const { browser, page, errors } = await launch();
  // page-local clock: performance.now() and rAF timestamps share one offset; document.hidden can be forced
  await page.addInitScript(() => {
    window.__off = 0; window.__hid = false;
    const pn = performance.now.bind(performance);
    performance.now = () => pn() + window.__off;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => cb(t + window.__off));
    Object.defineProperty(Document.prototype, 'hidden', { get: () => window.__hid, configurable: true });
  });
  await enter(page, 'pixelForest', ['[data-weather="clear"]']);
  await sleep(6000);
  const s = () => page.evaluate(() => { const e = window.__r.pfWalker.enc; return JSON.stringify({ world: window.__r.activeWorld, walkSec: +e.walkSec.toFixed(2), nextAt: +e.nextAt.toFixed(1), cur: e.cur ? e.cur.kind + ':' + e.cur.phase : null, uniW: e.uni[3], frames: window.__frames }); });
  const away = async (sec) => { await page.evaluate((sec) => { window.__hid = true; document.dispatchEvent(new Event('visibilitychange')); window.__off += sec * 1000; }, sec); await sleep(1500); const during = await s(); await page.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); }); await sleep(1500); return during; };
  console.log('A walking a few seconds          ', await s());
  await page.evaluate(() => { window.__r.pfWalker.enc.walkSec = 120; });
  console.log('A walkSec set to 120             ', await s());
  console.log('A hidden, clock +300 s (no frames)', await away(300));
  console.log('A back, 1.5 s later              ', await s());
  // an encounter in progress survives time away
  await page.evaluate(() => { const e = window.__r.pfWalker.enc; e.nextAt = e.walkSec + 1; });
  await sleep(4000);
  console.log('B encounter started              ', await s());
  console.log('B hidden, clock +300 s           ', await away(300));
  console.log('B back, 1.5 s later              ', await s());
  // leaving for another world and coming back is a fresh visit
  await click(page, '[data-world="studyWindow"]'); await sleep(3000);
  console.log('C on studyWindow                 ', await s());
  await click(page, '[data-world="pixelForest"]'); await sleep(2500);
  console.log('C back in the woods (fresh visit)', await s());
  console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
