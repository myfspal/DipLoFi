// A phone that is busy for a moment must not be heard: the page's whole process, its audio thread included, is held
// for 120 ms at a time, and Chrome's own count of gaps in the sound must stay at none. Also: the shared hall rests in
// Space Ambient, which has its own, and is back for the next station. Linux or macOS. Start the dev server first
// (npx vite --port 5173), then, with nothing else running:
//   node docs/v6/test-scripts/v6-hiccup.cjs [url]
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:5173/';
const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let failed = 0;
  const check = (name, ok, info) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(info)); };
  const run = async (userAgent, holdMs) => {
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
    const page = await browser.newPage({ viewport: { width: 412, height: 800 }, userAgent });
    page.on('pageerror', (e) => check('no page errors', false, e.message));
    await page.addInitScript(() => {
      WebGL2RenderingContext.prototype.drawArrays = function () {}; // this is about the audio, not software graphics
      const { connect, disconnect } = AudioNode.prototype;
      window.__hall = null; // is anything plugged into the first convolver, the shared hall?
      let hall = null, feed = null;
      AudioNode.prototype.connect = function (to, ...a) {
        if (to instanceof ConvolverNode && (!hall || hall === to)) { hall = to; feed = this; window.__hall = true; }
        return connect.call(this, to, ...a);
      };
      AudioNode.prototype.disconnect = function (...a) { if (this === feed) window.__hall = false; return disconnect.call(this, ...a); };
    });
    await page.goto(URL);
    await page.waitForFunction(() => window.__audio && window.__renderer);
    await page.evaluate(() => __audio.start());
    await page.waitForTimeout(3000);
    const cdp = await browser.newBrowserCDPSession();
    const pid = (await cdp.send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer').sort((a, b) => b.cpuTime - a.cpuTime)[0].id;
    const read = () => page.evaluate(() => ({ gaps: __audio.dropouts(), late: __audio.takeLateStats().count, cushionMs: __audio.audioInfo().baseLatencyMs }));
    const before = await read();
    for (let i = 0; i < 12; i++) {
      process.kill(pid, 'SIGSTOP');
      await sleep(holdMs);
      process.kill(pid, 'SIGCONT');
      await sleep(600);
    }
    const after = await read();
    const r = { cushionMs: after.cushionMs, gaps: after.gaps.count - before.gaps.count, silentMs: after.gaps.ms - before.gaps.ms, late: after.late };
    return { browser, page, r };
  };
  const pc = await run(undefined, 120);
  console.log('     a computer, for comparison', JSON.stringify(pc.r));
  await pc.browser.close();
  const phone = await run(PHONE, 120);
  check('phone: twelve 120 ms hiccups, no gap and no late note', phone.r.gaps === 0 && phone.r.late === 0, phone.r);
  const hall = await phone.page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const pick = async (genre) => { __audio.updateConfig({ ...__audio.config, genre }); await wait(4000); return window.__hall; };
    return { lofi: window.__hall, ambient: await pick('ambient'), jazz: await pick('jazz') };
  });
  check('the shared hall rests in Space Ambient only', hall.lofi === true && hall.ambient === false && hall.jazz === true, hall);
  await phone.browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
