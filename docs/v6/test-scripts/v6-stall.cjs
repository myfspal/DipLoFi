// The music must not run dry when the page's thread is frozen: a scene's shader being built, or graphics that can't
// keep up. Also what goes with scheduling seconds ahead: a new station still starts at once, and pause then play
// carries on without doubling. Start the dev server first (npx vite --port 5173), then:
//   node docs/v6/test-scripts/v6-stall.cjs [url]
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:5173/';
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  let failed = 0;
  const check = (name, ok, info) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(info)); };
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 412, height: 800 } });
    page.on('pageerror', (e) => check('no page errors', false, e.message));
    // Nothing is drawn: this is about the page's thread, and software graphics would take the audio's share of the machine.
    await page.addInitScript(() => { WebGL2RenderingContext.prototype.drawArrays = function () {}; });
    await page.goto(URL);
    await page.waitForFunction(() => window.__audio && window.__renderer);
    await page.evaluate(() => {
      window.freeze = (ms) => { const t = performance.now(); while (performance.now() - t < ms); };
      window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
      window.ahead = () => __audio.sequencer.nextTime - __audio.ctx.currentTime;
    });
    await page.evaluate(() => __audio.start());
    await page.waitForTimeout(2500);
    return page;
  };
  await Promise.all([
    (async () => {
      const page = await open();
      const r = await page.evaluate(async () => {
        const A = __audio, R = __renderer;
        // the real thing: a scene not built yet is picked, and the page freezes the moment its build starts
        let frozen = 0, had = 0;
        const start = R.startBuild.bind(R);
        R.startBuild = (w) => { if (!frozen) { had = ahead(); frozen = 1; start(w); freeze(5000); } else start(w); };
        A.takeLateStats();
        A.brace(); // as main.ts does on a scene change
        R.updateConfig({ ...R.config, world: 'residence' });
        for (let i = 0; i < 100 && R.activeWorld !== 13; i++) await wait(100);
        await wait(500);
        const late = A.takeLateStats();
        await wait(9000);
        return { frozen, hadSec: +had.toFixed(2), late, laterSec: +ahead().toFixed(2) };
      });
      check('a 5 s freeze while a scene is built is covered', r.frozen && r.hadSec > 5.5 && r.late.count === 0, r);
      check('the reserve is let go again afterwards', r.laterSec < 2.7, r.laterSec);
      await page.close();
    })(),
    (async () => {
      const page = await open();
      const r = await page.evaluate(async () => {
        const A = __audio;
        A.takeLateStats();
        for (let i = 0; i < 16; i++) { freeze(200); await wait(400); }
        const late = A.takeLateStats();
        return late;
      });
      check('repeated 200 ms freezes: late at most once, while it learns', r.count <= 1, r);
      await page.close();
    })(),
    (async () => {
      const page = await open();
      const r = await page.evaluate(async () => {
        const A = __audio;
        const fill = async () => { for (let i = 0; i < 40 && !A.reserve(); i++) await wait(50); };
        await fill();
        const full = ahead();
        const from = A.ctx.currentTime;
        const next = A.sequencer.scheduleNext.bind(A.sequencer);
        let first = null;
        A.sequencer.scheduleNext = () => { first ??= A.sequencer.nextTime; next(); };
        A.updateConfig({ ...A.config, genre: 'chiptune' });
        await wait(300);
        const startsIn = first - from;
        await fill();
        const end = A.sequencer.nextTime;
        A.pause();
        await wait(1000);
        first = null;
        await A.start();
        await wait(300);
        for (let i = 0; i < 200 && first === null; i++) await wait(50);
        return { fullSec: +full.toFixed(2), newStationInSec: +startsIn.toFixed(2), resumedAfterSec: +(first - end).toFixed(2) };
      });
      check('a new station starts at once', r.fullSec > 5.5 && r.newStationInSec < 0.6, r);
      check('play after pause carries on where the schedule ended', r.resumedAfterSec >= -0.01, r);
      await page.close();
    })(),
  ]);
  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
