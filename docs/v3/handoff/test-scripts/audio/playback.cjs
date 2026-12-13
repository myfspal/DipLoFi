// 30 s of headless playback per station: console errors, page errors, other-origin requests,
// the output level each second (tapped where the graph meets the destination) and long main-thread tasks.
// Usage: BASE=http://localhost:5173/ node playback.cjs packout jazz
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const SECS = +(process.env.SECS || 30);
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const tap = () => {
  const orig = AudioNode.prototype.connect;
  const taps = new WeakMap();
  window.__levels = [];
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = orig.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode) {
      let a = taps.get(this.context);
      if (!a) {
        a = this.context.createAnalyser();
        a.fftSize = 2048;
        taps.set(this.context, a);
        window.__an = a;
      }
      orig.call(this, a);
    }
    return r;
  };
  window.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });
};
(async () => {
  const browser = await chromium.launch({ args: ARGS });
  let failed = false;
  for (const genre of process.argv.slice(2)) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const log = { errors: [], pageErrors: [], foreign: [] };
    page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
    page.on('pageerror', (e) => log.pageErrors.push(String(e)));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(new URL(BASE).origin) && !/^(data|blob):/.test(u)) log.foreign.push(u); });
    await ctx.addInitScript(tap);
    await page.goto(BASE);
    await page.click('#btn-landing-stations');
    await page.click(`#stations-sheet [data-genre="${genre}"]`);
    const levels = [];
    for (let i = 0; i < SECS; i++) {
      await page.waitForTimeout(1000);
      levels.push(await page.evaluate(() => {
        const a = window.__an;
        if (!a) return -1;
        const d = new Float32Array(a.fftSize);
        a.getFloatTimeDomainData(d);
        let s = 0, pk = 0;
        for (const x of d) { s += x * x; pk = Math.max(pk, Math.abs(x)); }
        return Math.round(20 * Math.log10(Math.sqrt(s / d.length) + 1e-9));
      }));
    }
    const st = await page.evaluate(() => ({ playing: document.querySelector('#btn-play-pause')?.getAttribute('aria-label'), station: document.querySelector('#tuner-name')?.textContent, long: window.__long }));
    const silent = levels.filter((l) => l < -60).length;
    const ok = !log.errors.length && !log.pageErrors.length && !log.foreign.length && silent < 8;
    if (!ok) failed = true;
    console.log(JSON.stringify({ genre, ok, station: st.station, button: st.playing, rmsDb: levels, silentSeconds: silent, longTasksMs: st.long, ...log }));
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
