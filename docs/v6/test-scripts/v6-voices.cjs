// The singers (src/audio/singer.ts, stations/chant.ts): Desert Acoustic's chant and cries, Space Ambient's far voice.
//   npm run dev -- --port 5173      (another terminal)
//   node docs/v6/test-scripts/v6-voices.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const URL_ = process.argv[2] || 'http://localhost:5173/';
let fails = 0;
const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d === undefined ? '' : '  ' + JSON.stringify(d))); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => { console.log('[pageerror]', e.message); fails++; });
  await page.route('**/__v6__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>v6</title>' }));
  await page.goto(new URL('__v6__', URL_).href);
  const R = await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const E = await import('/src/audio/effects.ts');
    const I = await import('/src/audio/instruments.ts');
    const Q = await import('/src/audio/sequencer.ts');
    const G = await import('/src/audio/engine.ts');
    const V = await import('/src/audio/singer.ts');
    const C = await import('/src/audio/stations/chant.ts');
    await (await import('/src/audio/stations/lazy.ts')).preloadStations();
    const res = {};
    // ---- 1. Every phrase, over keys, scales and tempos: finite, at a level, in tune where it is held.
    const ctx0 = new OfflineAudioContext(2, 4410, 44100);
    const run = (t) => { const g = t.render(ctx0); let slowest = 0, r; do { const a = performance.now(); r = g.next(); slowest = Math.max(slowest, performance.now() - a); } while (!r.done); return { b: r.value, slowest }; };
    const phrygian = [0, 1, 3, 5, 7, 8, 10], hijaz = [0, 1, 4, 5, 7, 8, 10];
    const takes = [];
    for (let i = 0; i < 5; i++) takes.push(C.cryTake('GENEVA', i, [2, 4, 7, 9, 0][i], i % 2 ? hijaz : phrygian, [2.4, 2.8, 3.33][i % 3]));
    takes.push(C.chantTake('GENEVA', 0, 7, hijaz, 2.4), C.chantTake('GENEVA', 1, 0, phrygian, 3.33));
    takes.push(C.farVoiceTake('GENEVA', 3, 9, [[1, 8, 12, 19], [7, 12, 14, 19]], 4, 0), C.farVoiceTake('GENEVA', 4, 4, [[5, 12, 19, 20]], 5, -3));
    res.takes = takes.map((t) => {
      const { b, slowest } = run(t);
      let bad = 0, peak = 0, sum = 0, n = 0;
      for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) { if (!Number.isFinite(x)) bad++; peak = Math.max(peak, Math.abs(x)); sum += x * x; n++; }
      const d = b.getChannelData(0);
      return { key: t.key, bad, peak: +peak.toFixed(2), rms: +Math.sqrt(sum / n).toFixed(3), ends: Math.max(Math.abs(d[0]), Math.abs(d[d.length - 1])), slowest: +slowest.toFixed(1), seconds: +b.duration.toFixed(1) };
    });
    res.distinct = new Set(takes.slice(0, 5).map((t) => t.key.split(':')[1])).size;
    const a = run(takes[0]).b.getChannelData(0), b = run(C.cryTake('GENEVA', 0, 2, phrygian, 2.4)).b.getChannelData(0);
    res.same = a.length === b.length && a.every((x, i) => x === b[i]);

    // ---- 2. In the stations: what is sung, and when.
    async function sung(genre, seed, patch, seconds) {
      const cfg = { ...S.createDefaultConfig(genre, seed), ...patch };
      const ctx = new OfflineAudioContext(2, 8000 * seconds, 8000);
      const bus = E.createEffectsBus(ctx);
      const log = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (t, ...r) {
        const sr = this.buffer?.sampleRate;
        if (sr === 32000 || sr === 24000) log.push([+t.toFixed(2), sr === 32000 ? 'cry' : this.buffer.numberOfChannels === 2 ? 'chant' : 'far']);
        return start.call(this, t, ...r);
      };
      const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, {});
      G.applyMixer(bus, cfg);
      seq.nextTime = 0.05;
      while (seq.nextTime < seconds) seq.scheduleNext(); // never rendered: only what is scheduled
      AudioBufferSourceNode.prototype.start = start;
      return { log, takes: V.boothStats(ctx) };
    }
    const choir = { desertVoice: 'singers', vocals: 0.6 };
    res.link = S.decodeConfigFromHash('#' + S.encodeConfigToHash({ ...S.createDefaultConfig('desert', 'OSLO-DEMARCHE-908'), ...choir }).replace(/^#/, ''))?.desertVoice;
    res.desert = await sung('desert', 'OSLO-DEMARCHE-908', choir, 420);
    res.desertAgain = await sung('desert', 'OSLO-DEMARCHE-908', choir, 420);
    res.desertOff = await sung('desert', 'OSLO-DEMARCHE-908', { ...choir, vocals: 0 }, 180);
    res.desertOther = await sung('desert', 'OSLO-DEMARCHE-908', { vocals: 0.6, desertVoice: 'cry' }, 180);
    const D = await import('/src/audio/stations/desert.ts');
    res.casts = ['OSLO-DEMARCHE-908', 'GENEVA-BRIEFING-042', 'LAGOS-ANNEX-317', 'HANOI-CABLE-511'].map((c) => Array.from({ length: 10 }, (_, i) => D.castOf('shuffle', c, i)));
    res.ambient = await sung('ambient', 'OSLO-DEMARCHE-908', {}, 420);
    const none = { nebula: false, pulse: false, motif: false, swells: false, beacon: false, strings: false };
    res.ambientLabOff = await sung('ambient', 'OSLO-DEMARCHE-908', { spaceLayers: none }, 180);

    // ---- 3. Live: phrases are ready in time without long stalls, and the singers stop with the station.
    const live = new AudioContext();
    await live.resume();
    const t = [takes[1], takes[5]];
    let longest = 0, last = performance.now();
    const beat = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last - 5); last = now; }, 5);
    const t0 = performance.now();
    const early = V.playTake(live, live.destination, t[0], live.currentTime, 0);
    V.rehearseTakes(live, t);
    while (V.boothStats(live).takes < 2 && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 20));
    clearInterval(beat);
    const ready = performance.now() - t0;
    const played = V.playTake(live, live.destination, t[0], live.currentTime, 0);
    const during = V.boothStats(live).playing;
    V.hushTakes(live);
    await new Promise((r) => setTimeout(r, 1300));
    res.live = { early, readyMs: Math.round(ready), longestStall: Math.round(longest), played, during, after: V.boothStats(live).playing };
    return res;
  });
  for (const t of R.takes) ok(!t.bad && t.peak < 1 && t.rms > 0.02 && t.ends < 0.01, `phrase ${t.key}`, t);
  ok(R.distinct === 5, 'five cries in a row are five different cries');
  ok(R.same, 'the same phrase and singer give the same samples');
  const kinds = (r) => r.log.reduce((m, [, k]) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
  ok(kinds(R.desert).cry >= 3 && kinds(R.desert).chant >= 3, 'Desert Acoustic: cries and chants in seven minutes', kinds(R.desert));
  ok(JSON.stringify(R.desert.log) === JSON.stringify(R.desertAgain.log), 'the same cable code sings at the same moments');
  ok(R.desert.takes.takes <= R.desert.takes.cap, 'rendered phrases stay within their cap', R.desert.takes);
  ok(R.desertOff.log.length === 0, 'Voices at 0: nobody sings');
  ok(R.desertOther.log.length === 0, 'another desert voice picked: the choir stays away');
  ok(R.casts.every((c) => c.filter((x) => x === 'singers').length === 5 && new Set(c).size === 6 && c.every((x, i) => !i || (x === 'singers') !== (c[i - 1] === 'singers'))), 'Shuffle: the choir and the modeled voices take turns, and all of them are heard in ten songs');
  ok(new Set(R.casts.map((c) => c.join())).size === R.casts.length, 'Shuffle: another cable code, another order', R.casts);
  ok(R.link === 'singers', 'a link keeps the Canyon Choir', R.link);
  ok(kinds(R.ambient).far >= 4 && Object.keys(kinds(R.ambient)).length === 1, 'Space Ambient: the far voice, a few times a chapter', kinds(R.ambient));
  ok(R.ambientLabOff.log.length === 0, 'Space Ambient with all six layers off: the voice is silent too');
  ok(!R.live.early && R.live.played && R.live.readyMs < 15000 && R.live.longestStall < 60, 'live: an unready phrase is skipped, and rendering never stalls the page', R.live);
  ok(R.live.during === 1 && R.live.after === 0, 'the singers stop with the station');
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nAll voice checks passed.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
