const { launch, sleep, enter } = require('./lib.cjs');
(async () => {
  for (const rm of ['reduce', 'no-preference']) {
    const { browser, page, errors } = await launch({ reducedMotion: rm });
    await enter(page, 'pixelForest', ['[data-weather="clear"]']);
    await sleep(6000);
    const snap = () => page.evaluate(() => { const r = window.__r; return { t: performance.now(), dt: window.__dtSum, f: window.__frames, drift: r.driftSec, rc: r.rcSessionSec, walk: r.pfWalker.enc.walkSec, clock: r.pfWalker.clock, target: r.targetMs(), sim: r.simTime, world: r.activeWorld }; });
    const a = await snap(); await sleep(20000); const b = await snap();
    const wall = (b.t - a.t) / 1000;
    console.log(rm, 'world', b.world, 'target', b.target, 'wall', wall.toFixed(2), 'frames', b.f - a.f, 'dtSum', (b.dt - a.dt).toFixed(2), 'ratio', ((b.dt - a.dt) / wall).toFixed(3), 'rcSessionSec ratio', ((b.rc - a.rc) / wall).toFixed(3), 'walkSec', (b.walk - a.walk).toFixed(2), 'pfClock ratio', ((b.clock - a.clock) / wall).toFixed(3), 'simTime d', (b.sim - a.sim).toFixed(3));
    console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
