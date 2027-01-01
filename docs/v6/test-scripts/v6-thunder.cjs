// v6 distant thunder (audio/thunder.ts, visuals/glsl/storm.ts): when it comes and when it must not, how loud and
// how gradual the roll is, how slow the glow is, and that nothing is left plugged in; then the same in the app.
//   npm run dev -- --port 5173      (restart it after editing source)
//   node docs/v6/test-scripts/v6-thunder.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('PASS', m, d === undefined ? '' : JSON.stringify(d)); } else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const link = '#v=' + Buffer.from(JSON.stringify({ s: 'GENEVA-BRIEFING-042', g: 'lofi' })).toString('base64url');

async function logic(page) {
  await page.goto(BASE);
  const r = await page.evaluate(async () => {
    const T = await import('/src/audio/thunder.ts');
    const I = await import('/src/audio/instruments.ts');
    const base = { weather: 'rain', ambienceMode: 'rain', rain: 0.42, world: 'studyWindow' };
    const gate = (p) => T.thunderWeather({ ...base, ...p });
    const res = { gates: { rain: gate({}), clear: gate({ weather: 'clear' }), cafe: gate({ ambienceMode: 'cafe' }), silent: gate({ rain: 0 }), border: gate({ world: 'borderPost' }), space: gate({ world: 'farStation' }) } };

    // ten hours of rain on a fast clock: only the times matter
    const clock = { currentTime: 0 };
    const t = new T.Thunder(clock, null, null);
    const at = [];
    t.strike = () => at.push(clock.currentTime);
    for (; clock.currentTime < 36000; clock.currentTime += 0.5) t.tick(true);
    res.first = at[0];
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    res.gaps = [Math.min(...gaps), Math.max(...gaps)];
    at.length = 0;
    for (const end = clock.currentTime + 3600; clock.currentTime < end; clock.currentTime += 0.5) t.tick(false);
    res.dry = at.length;

    // the glow: its peak, its fastest change over a tenth of a second, and that it is over before the longest wait for the roll
    let peak = 0, step = 0;
    for (let s = 0; s < 6; s += 0.01) { peak = Math.max(peak, T.glowAt(s)); step = Math.max(step, Math.abs(T.glowAt(s + 0.1) - T.glowAt(s))); }
    res.glow = { peak, step, after: T.glowAt(T.GLOW_SEC) };

    // the roll through the rain bed at Lo-Fi's default level, next to the rain itself
    const sr = 22050;
    const render = async (what, small = false, rainAt = 0.42) => {
      const ctx = new OfflineAudioContext(2, sr * 22, sr);
      const end = ctx.createBiquadFilter(); // a laptop's or phone's small speaker: little below 200 Hz
      end.type = small ? 'highpass' : 'allpass';
      end.frequency.value = 200;
      end.connect(ctx.destination);
      const buf = I.createNoiseBuffers(ctx);
      if (what === 'rain') {
        const bus = { ambienceIn: end };
        new I.AmbienceBed(ctx, bus, buf).setLevels(ctx, 0.42, 0, true, 'rain');
      } else {
        const th = new T.Thunder(ctx, end, buf.brown);
        th.setLevel(rainAt);
        th.strike();
      }
      const out = await ctx.startRendering();
      const l = out.getChannelData(0), rr = out.getChannelData(1);
      const win = Math.round(sr * 0.1), env = [];
      let pk = 0;
      for (let i = 0; i + win < l.length; i += win) {
        let e = 0;
        for (let j = i; j < i + win; j++) { e += (l[j] * l[j] + rr[j] * rr[j]) / 2; pk = Math.max(pk, Math.abs(l[j]), Math.abs(rr[j])); }
        env.push(Math.sqrt(e / win));
      }
      return { env, pk };
    };
    const db = (x) => +(20 * Math.log10(x + 1e-9)).toFixed(1);
    const rain = await render('rain');
    const mean = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
    res.rainDb = db(mean(rain.env.slice(20)));
    const loudest = (e) => Math.max(...e.map((_, i) => mean(e.slice(Math.max(0, i - 2), i + 3))));
    res.small = { rain: db(mean((await render('rain', true)).env.slice(20))), roll: db(loudest((await render('thunder', true)).env)), lightRain: db(loudest((await render('thunder', true, 0.28)).env)) };
    res.rolls = [];
    for (let k = 0; k < 6; k++) {
      const th = await render('thunder');
      // smoothed over half a second: the noise itself flutters, the roll must not jump
      const sm = th.env.map((_, i) => mean(th.env.slice(Math.max(0, i - 2), i + 3)));
      const max = Math.max(...sm);
      const start = sm.findIndex((x) => x > max * 0.05);
      res.rolls.push({ loudDb: db(max), peakDb: db(th.pk), begins: start / 10, riseSec: (sm.findIndex((x) => x > max * 0.7) - start) / 10 });
    }
    return res;
  });
  const g = r.gates;
  ok(g.rain && !g.clear && !g.cafe && !g.silent, 'thunder needs rain that is both seen and heard', g);
  ok(!g.border && !g.space, 'none in The Border\'s snow or in space');
  ok(r.first >= 45 && r.first <= 91, 'the first comes 45 to 90 seconds into the rain', r.first);
  ok(r.gaps[0] >= 180 && r.gaps[1] <= 361, 'then one every 3 to 6 minutes', r.gaps);
  ok(r.dry === 0, 'none once the rain has stopped');
  ok(r.glow.peak <= 1.05 && r.glow.step < 0.2 && r.glow.after === 0, 'the glow swells slowly and ends', r.glow);
  ok(r.rolls.every((x) => x.begins >= 3.4 && x.begins < 8), 'the roll follows the glow by a few seconds', r.rolls.map((x) => x.begins));
  ok(r.rolls.every((x) => x.riseSec >= 0.5), 'the roll rises gradually, no crack', r.rolls.map((x) => x.riseSec));
  ok(r.rolls.every((x) => x.loudDb < -12 && x.loudDb > -20 && x.peakDb < -1), 'the roll is loud enough to hear through music, with headroom', { rain: r.rainDb, rolls: r.rolls.map((x) => [x.loudDb, x.peakDb]) });
  ok(r.small.roll > r.small.rain + 15, 'on small speakers it is well over the rain', r.small);
  ok(r.small.roll - r.small.lightRain < 4, 'a station with light rain still has thunder one can hear', r.small);
}

async function app(browser, reducedMotion) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, reducedMotion });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE + link);
  await page.waitForSelector('#btn-tune-in');
  await page.evaluate(() => document.querySelector('#btn-tune-in').click());
  await page.waitForFunction(() => window.__audio.playing && window.__audio.thunder?.state.nextAt > 0, null, { timeout: 20000 });
  const r = await page.evaluate(async () => {
    const wait = (ms) => new Promise((f) => setTimeout(f, ms));
    const A = window.__audio, R = window.__renderer, T = A.thunder;
    T.strike();
    const nodes = T.state.nodes;
    let seen = 0, heard = 0;
    for (let i = 0; i < 45; i++) { await wait(100); seen = Math.max(seen, R.storm.level); heard = Math.max(heard, A.getMetrics().thunder.level); }
    const after = R.storm.level;
    T.strike();
    await wait(1500);
    A.updateConfig({ ...A.config, weather: 'clear' }); // the rain stops in the middle of a glow
    await wait(2500);
    const cut = { nodes: T.state.nodes, nextAt: T.state.nextAt, level: T.glow.level };
    return { nodes, seen, heard, after, cut };
  });
  const tag = reducedMotion === 'reduce' ? 'reduced motion' : 'app';
  if (reducedMotion === 'reduce') ok(r.heard > 0.5 && r.seen === 0, `${tag}: the roll is played, the sky stays still`, r);
  else ok(r.seen > 0.3 && r.after < 0.2, `${tag}: the glow reaches the sky and fades`, r);
  ok(r.nodes === 7 && r.cut.nodes === 0 && r.cut.nextAt === -1 && r.cut.level === 0, `${tag}: clearing skies end it`, r.cut);
  ok(errs.length === 0, `${tag}: no errors`, errs);
  await ctx.close();
}

/** In the running app: the roll against the music in 120-500 Hz, where both the ear and small speakers hear it, and the mix's headroom. */
async function overMusic(browser, g) {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 180 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '#v=' + Buffer.from(JSON.stringify({ s: 'GENEVA-BRIEFING-042', g, wt: 'rain', am: 'rain' })).toString('base64url'));
  await page.waitForSelector('#btn-tune-in');
  await page.evaluate(() => { window.__renderer.setAudioOnly(true); document.querySelector('#btn-tune-in').click(); });
  await page.waitForFunction(() => window.__audio.playing);
  const r = await page.evaluate(async () => {
    const wait = (ms) => new Promise((f) => setTimeout(f, ms));
    const { Thunder } = await import('/src/audio/thunder.ts');
    const A = window.__audio, ctx = A.ctx;
    A.thunder.tick = () => {};
    const tap = (from, band) => {
      let n = from;
      if (band) for (const [type, f] of [['highpass', 120], ['highpass', 120], ['lowpass', 500], ['lowpass', 500]]) { const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; n.connect(q); n = q; }
      const a = ctx.createAnalyser();
      a.fftSize = 8192;
      n.connect(a);
      const d = new Float32Array(8192);
      return () => { a.getFloatTimeDomainData(d); let e = 0, p = 0; for (const x of d) { e += x * x; p = Math.max(p, Math.abs(x)); } return { e: e / d.length, p }; };
    };
    // the roll on its own, played beside the app's own so that it can be measured apart from the music
    const solo = ctx.createGain();
    const mute = ctx.createGain();
    mute.gain.value = 0;
    solo.connect(mute).connect(ctx.destination);
    const th = new Thunder(ctx, solo, A.buffers.brown);
    th.setLevel(A.config.rain);
    solo.connect(A.bus.ambienceIn);
    const music = tap(A.bus.masterGain, true), roll = tap(solo, true), all = tap(A.bus.masterGain, false);
    await wait(18000); // past the intro
    const v = A.bus.masterGain.gain.value;
    let m = 0;
    for (let i = 0; i < 80; i++) { await wait(100); m += music().e / 80; }
    th.strike();
    const rolls = [];
    let peak = 0;
    for (let i = 0; i < 190; i++) { await wait(100); rolls.push(roll().e); peak = Math.max(peak, all().p / v); }
    rolls.sort((a, b) => b - a);
    const loud = rolls.slice(0, 30).reduce((a, x) => a + x / 30, 0);
    const db = (x) => +(10 * Math.log10(x)).toFixed(1);
    return { music: db(m / (v * v)), roll: db(loud), peak: +peak.toFixed(2) };
  });
  ok(r.roll > r.music - 12 && r.roll < r.music, `${g}: the roll is heard through the music, and stays under it`, r);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const page = await browser.newPage();
  await logic(page);
  await page.close();
  await Promise.all(['lofi', 'garage', 'synthwave'].map((g) => overMusic(browser, g)));
  await app(browser, 'no-preference');
  await app(browser, 'reduce');
  await browser.close();
  console.log(`v6-thunder: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
