// Space Ambient's near silence and glass tones. Needs the dev server on 5173 (restart it after editing source).
//   node docs/v6/test-scripts/v6-silence.cjs [case ...]     cases: form lab change glass
const { chromium } = require('playwright');
const want = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const check = (name, ok, got) => { console.log(ok ? 'PASS' : 'FAIL', name, got === undefined ? '' : JSON.stringify(got)); if (!ok) bad++; };
  const render = async (o) => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => check('no page error', false, e.message));
    await page.route('**/__q__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto('http://localhost:5173/__q__');
    const out = await page.evaluate(async (o) => {
      const [S, E, I, Q, G, L] = await Promise.all(['state', 'audio/effects', 'audio/instruments', 'audio/sequencer', 'audio/engine', 'audio/stations/lazy'].map((m) => import(`/src/${m}.ts`)));
      await L.preloadStations();
      const sr = 22050, cfg = { ...S.createDefaultConfig('ambient', 'NAIROBI-CABLE-217'), ...o.cfg }, sections = [];
      if (o.only) cfg.spaceLayers = Object.fromEntries(S.SPACE_LAYER_ORDER.map((k) => [k, o.only.includes(k)]));
      if (o.without) cfg.spaceLayers = Object.fromEntries(S.SPACE_LAYER_ORDER.map((k) => [k, !o.without.includes(k)]));
      const ctx = new OfflineAudioContext(2, sr * o.secs, sr), bus = E.createEffectsBus(ctx);
      const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, { onSection: (n, _c, t) => sections.push([n, Math.round(t)]) });
      G.applyMixer(bus, cfg); bus.masterGain.gain.value = 1; seq.nextTime = 0.05;
      const pump = (t) => { while (seq.nextTime < Math.min(o.secs - 0.5, t + 0.7)) seq.scheduleNext(); };
      pump(0);
      let changed = false;
      for (let t = 0.5; t < o.secs - 0.5; t += 0.5) ctx.suspend(t).then(() => {
        if (o.change && !changed && t >= o.change.at) { changed = true; seq.nextTime = Math.max(seq.nextTime, t + 0.05); seq.setConfig({ ...cfg, ...o.change.cfg }); }
        pump(t); ctx.resume();
      });
      const buf = await ctx.startRendering(), a = buf.getChannelData(0), b = buf.getChannelData(1), db = [];
      for (let i = 0; i + sr * 2 <= a.length; i += sr * 2) { let s = 0; for (let j = i; j < i + sr * 2; j++) s += (a[j] ** 2 + b[j] ** 2) / 2; db.push(Math.round(10 * Math.log10(s / sr / 2 + 1e-9))); }
      return { sections, db };
    }, o);
    await page.close();
    return out;
  };
  const mean = (d, a, b) => { const x = d.slice(a / 2, b / 2); return Math.round(x.reduce((s, v) => s + v, 0) / x.length); };
  const cases = {
    async form() {
      const r = await render({ secs: 540 });
      console.log(r.sections.join(' '), '\n', r.db.join(' '));
      const [a, b] = r.sections.filter((s) => s[0] === 'breakdown').map((s) => s[1]);
      const drop = (t) => mean(r.db, t - 12, t) - mean(r.db, t + 4, t + 10);
      check('the first chapter falls nearly silent after its peak', drop(a) >= 10, drop(a));
      check('and is back within eight bars', Math.abs(mean(r.db, a + 32, a + 44) - mean(r.db, a - 12, a)) <= 5);
      check('the second chapter does not', drop(b) < 8, drop(b));
    },
    async lab() {
      const [off, noStrings] = await Promise.all([render({ secs: 96, only: [] }), render({ secs: 160, without: ['strings', 'nebula'], cfg: { vocals: 0 } })]);
      check('an empty lab is silent all through', Math.max(...off.db) <= -85, Math.max(...off.db));
      check('the held note goes with the strings switch', mean(noStrings.db, 150, 154) < -36, noStrings.db.slice(70));
    },
    async change() {
      const [code, slider] = await Promise.all([render({ secs: 180, change: { at: 150, cfg: { seed: 'OSLO-DEMARCHE-908' } } }), render({ secs: 188, change: { at: 150, cfg: { energy: 0.8 } } })]);
      check('a new cable code in the silence plays at once', mean(code.db, 158, 174) > -20, code.db.slice(72));
      check('a slider moved in the silence leaves it alone', mean(slider.db, 150, 154) < -22 && mean(slider.db, 178, 184) > -20, slider.db.slice(72));
    },
    async glass() {
      const page = await browser.newPage();
      await page.route('**/__q__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
      await page.goto('http://localhost:5173/__q__');
      const r = await page.evaluate(async () => {
        const { AMBIENT_VOICES: V } = await import('/src/audio/stations/ambient.ts'), I = await import('/src/audio/instruments.ts');
        const sr = 44100, ctx = new OfflineAudioContext(2, sr * 10, sr);
        V.playGlass(ctx, ctx.destination, I.createNoiseBuffers(ctx).white, 84, 0.1, 8, 0.05, 0, 4);
        const d = (await ctx.startRendering()).getChannelData(0), pk = (a, b) => d.subarray(a * sr, b * sr).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        let jump = 0; for (let i = 1; i < d.length; i++) jump = Math.max(jump, Math.abs(d[i] - d[i - 1]));
        return { start: pk(0, 0.2), body: pk(2, 4), end: pk(8.5, 10), jump };
      });
      check('a glass note swells in and dies away without a click', r.start < r.body / 5 && r.end < r.body / 5 && r.jump < r.body * 0.3, r);
    },
  };
  await Promise.all((want.length ? want : Object.keys(cases)).map((c) => cases[c]()));
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
