// The singers: Space Ambient's far-off voice (stations/farVoice.ts), Desert's low chant and solo cry (desertChant.ts, desertCry.ts).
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
    const C = await import('/src/audio/stations/farVoice.ts');
    await (await import('/src/audio/stations/lazy.ts')).preloadStations();
    const res = {};
    // ---- 1. Every phrase, over keys, scales and tempos: finite, at a level, in tune where it is held.
    const ctx0 = new OfflineAudioContext(2, 4410, 44100);
    const run = (t) => { const g = t.render(ctx0); let slowest = 0, r; do { const a = performance.now(); r = g.next(); slowest = Math.max(slowest, performance.now() - a); } while (!r.done); return { b: r.value, slowest }; };
    const takes = [
      C.farVoiceTake('GENEVA', 3, 9, [[1, 8, 12, 19], [7, 12, 14, 19]], 4, 0),
      C.farVoiceTake('GENEVA', 4, 4, [[5, 12, 19, 20]], 5, -3),
      C.farVoiceTake('LAGOS', 7, 0, [[0, 7, 12, 16], [5, 9, 12]], 4.4, 4),
    ];
    {
      const H = await import('/src/audio/stations/desertChant.ts');
// Every chant, both lengths, over keys, scales and tempos.
      for (let i = 0; i < 10; i++) for (const long of [false, true]) {
        const barSec = [2.2, 2.79, 3.33][i % 3], t = H.chantTake('GENEVA', i, long, [2, 7, 0, 9][i % 4], i % 2 ? [0, 1, 4, 5, 7, 8, 10] : [0, 1, 3, 5, 7, 8, 10], barSec);
        takes.push(t);
        (res.fits ??= []).push({ key: t.key, over: +(t.seconds - t.bars * barSec).toFixed(2), late: t.drum.filter((h) => h.at > t.seconds).length });
      }
    }
    res.takes = takes.map((t) => {
      const { b, slowest } = run(t);
      let bad = 0, peak = 0, sum = 0, n = 0;
      for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) { if (!Number.isFinite(x)) bad++; peak = Math.max(peak, Math.abs(x)); sum += x * x; n++; }
      const d = b.getChannelData(0);
      return { key: t.key, bad, peak: +peak.toFixed(2), rms: +Math.sqrt(sum / n).toFixed(3), ends: Math.max(Math.abs(d[0]), Math.abs(d[d.length - 1])), slowest: +slowest.toFixed(1), seconds: +b.duration.toFixed(1) };
    });
    const a = run(takes[0]).b.getChannelData(0), b = run(C.farVoiceTake('GENEVA', 3, 9, [[1, 8, 12, 19], [7, 12, 14, 19]], 4, 0)).b.getChannelData(0);
    res.same = a.length === b.length && a.every((x, i) => x === b[i]);

    // ---- 2. In the stations: what is sung, and when.
    async function sung(genre, seed, patch, seconds, raiseAt) {
      const cfg = { ...S.createDefaultConfig(genre, seed), ...patch };
      const ctx = new OfflineAudioContext(2, 8000 * seconds, 8000);
      const bus = E.createEffectsBus(ctx);
      const log = [], plucks = [], hands = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (t, ...r) {
        const sr = this.buffer?.sampleRate;
        if (sr === 32000 || sr === 24000) {
          if (this.buffer.duration < 0.5) hands.push(+t.toFixed(2)); // a clap
          else log.push([+t.toFixed(2), sr === 32000 ? 'cry' : this.buffer.numberOfChannels === 2 ? 'chant' : 'far', +this.buffer.duration.toFixed(2)]);
        }
        else if (!this.loop && this.buffer?.numberOfChannels === 1 && Math.abs(this.buffer.duration - 3.2) < 0.01) plucks.push(+t.toFixed(2)); // Desert's strings (KS_SECONDS)
        return start.call(this, t, ...r);
      };
      const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, {});
      G.applyMixer(bus, cfg);
      seq.nextTime = 0.05;
      let raised = false;
      while (seq.nextTime < seconds) { // never rendered: only what is scheduled
        if (raiseAt && !raised && seq.nextTime >= raiseAt) { raised = true; seq.setConfig({ ...cfg, vocals: 0.68 }); seq.touch('vocals'); }
        seq.scheduleNext();
      }
      AudioBufferSourceNode.prototype.start = start;
      return { log, plucks, hands, takes: V.boothStats(ctx) };
    }
    res.desert = await sung('desert', 'OSLO-DEMARCHE-908', { desertVoice: 'cry', vocals: 0.6 }, 180);
    res.chants = await sung('desert', 'OSLO-DEMARCHE-908', { desertVoice: 'full', vocals: 0.6 }, 222);
    res.chantsOff = await sung('desert', 'OSLO-DEMARCHE-908', { desertVoice: 'full', vocals: 0 }, 222);
    res.journey = await sung('desert', 'OSLO-DEMARCHE-908', { vocals: 0.6 }, 440);
    res.raisedCry = await sung('desert', 'OSLO-DEMARCHE-908', { desertVoice: 'cry', vocals: 0 }, 80, 48);
    res.raisedChant = await sung('desert', 'OSLO-DEMARCHE-908', { desertVoice: 'full', vocals: 0 }, 80, 48);
    // Voices turned up at every point of a song, on several codes: a chant never starts over the oud.
    res.raisedAnywhere = [];
    for (const code of ['OSLO-DEMARCHE-908', 'GENEVA-BRIEFING-042', 'LAGOS-ANNEX-317', 'HANOI-CABLE-511']) for (const at of [28, 50, 72, 94, 116]) {
      const r = await sung('desert', code, { desertVoice: 'full', vocals: 0 }, at + 24, at);
      const over = r.log.filter(([t, k, d]) => k === 'chant' && r.plucks.some((p) => p > t + 0.2 && p < t + d));
      res.raisedAnywhere.push({ code, at, first: r.log[0], over });
    }
    // The shared "ooh" chop answers a raised slider, but not on Desert, which has its own singers.
    const oohs = (genre) => {
      const ctx = new OfflineAudioContext(2, 8000, 8000);
      const seq = new Q.Sequencer(ctx, E.createEffectsBus(ctx), I.createNoiseBuffers(ctx), new I.SampleBank(ctx), { ...S.createDefaultConfig(genre, 'OSLO-DEMARCHE-908'), vocals: 0.68 }, {});
      let n = 0;
      seq.chop = () => { n++; };
      seq.nextTime = 0.05;
      seq.touch('vocals');
      for (let k = 0; k < 64; k++) seq.scheduleNext();
      return n;
    };
    res.ooh = { desert: oohs('desert'), lofi: oohs('lofi') };
    // ---- Variety: twelve chant songs (more than an hour of Journey) on four codes.
    const D = await import('/src/audio/stations/desert.ts'), H = await import('/src/audio/stations/desertChant.ts');
    const codes = ['OSLO-DEMARCHE-908', 'GENEVA-BRIEFING-042', 'LAGOS-ANNEX-317', 'HANOI-CABLE-511'];
    res.form0 = [...D.chantSong(codes[0], 0).form];
    res.hour = Object.fromEntries(codes.map((c) => {
      const n = Array.from({ length: 12 }, (_, i) => i), first = D.chantSong(c, 0);
      return [c, {
        forms: n.map((i) => [...D.chantSong(c, i).form].join()),
        songs: n.map((i) => JSON.stringify(D.chantSong(c, i).slots)),
        chants: Array.from({ length: 40 }, (_, i) => H.chantChoice(c, i).which),
        long: n.every((i) => D.chantSong(c, i).slots.some((s) => s.long)),
        journey: Array.from({ length: 24 }, (_, i) => D.resolveDesertVoice('journey', i, c)[0]).join(''),
        early: first.form.has('intro') || first.form.has('grooveA'),
      }];
    }));
    res.ambient = await sung('ambient', 'OSLO-DEMARCHE-908', {}, 420);
    res.ambientAgain = await sung('ambient', 'OSLO-DEMARCHE-908', {}, 420);
    res.ambientOff = await sung('ambient', 'OSLO-DEMARCHE-908', { vocals: 0 }, 180);
    const none = { nebula: false, pulse: false, motif: false, swells: false, beacon: false, strings: false };
    res.ambientLabOff = await sung('ambient', 'OSLO-DEMARCHE-908', { spaceLayers: none }, 180);

    // ---- 3. Live: phrases are ready in time without long stalls, and the singers stop with the station.
    const live = new AudioContext();
    await live.resume();
    const t = [takes[0], takes[1]];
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
  ok(R.same, 'the same phrase and singer give the same samples');
  const kinds = (r) => r.log.reduce((m, [, k]) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
  ok(kinds(R.desert).cry >= 2, "Desert Acoustic: the solo cry still sings", kinds(R.desert));
  // A song's sections start every 22.3 s (peak2 is twice as long); a chant starts 0.14 s early, on its breath.
  const STARTS = { intro: 0, grooveA: 22.33, build: 44.66, peak: 66.98, breakdown: 89.31, grooveB: 111.64, build2: 133.97, peak2: 156.3, outro: 200.95 };
  const inRefrain = (form) => (t) => form.some((x) => t > STARTS[x] + 0.03 && t < STARTS[x] + (x === 'peak2' ? 44.6 : 22.3));
  const stage = inRefrain(R.form0);
  const chants = R.chants.log.filter(([, k]) => k === 'chant');
  ok(chants.length >= 3 && chants.every(([t]) => stage(t + 0.2)), 'Chants & Drone: the chant only sings in the refrains', { form: R.form0, log: R.chants.log });
  ok(chants.every(([a, , d], i) => !chants.some(([b], j) => j !== i && b > a && b < a + d)), 'two chants never sound together', chants);
  ok(R.fits.every((f) => f.over <= 0.01 && !f.late), 'every chant ends within its bars, and its drum with it', R.fits.filter((f) => f.over > 0.01 || f.late));
  const sungOver = (r) => r.hands.filter((t) => r.log.some(([a, , d]) => t > a + 0.3 && t < a + d - 2.8));
  ok(R.journey.hands.length > 60 && !sungOver(R.journey).length && !sungOver(R.chants).length && !R.chants.hands.some(stage), 'claps come in some verses, never in a refrain or over a cry', { journey: R.journey.hands.length, over: sungOver(R.journey).slice(0, 4) });
  ok(R.chants.plucks.filter(stage).length === 0 && R.chants.plucks.length > 100, 'no oud, guitar or bass while the chant has the stage', { inRefrain: R.chants.plucks.filter(stage).slice(0, 5), elsewhere: R.chants.plucks.length });
  ok(R.chantsOff.plucks.filter(stage).length > 20, 'Voices at 0: the oud plays through the whole song', R.chantsOff.plucks.filter(stage).length);
  ok(kinds({ log: R.journey.log.filter(([t]) => t < 223) }).chant >= 3 && R.journey.log.filter(([t]) => t > 223).length >= 3 && R.journey.log.every(([t, k]) => t < 223 || k === 'cry'), 'Journey: a chant song, then a song of cries', R.journey.log);
  for (const [code, v] of Object.entries(R.hour)) {
    const twice = (l) => l.some((x, i) => i && x === l[i - 1]);
    ok(!twice(v.forms) && new Set(v.forms).size === 6 && !twice(v.chants) && new Set(v.chants.slice(0, 5)).size === 5 && v.long && new Set(v.songs).size >= 11 && !/ff|ccc/.test(v.journey) && v.journey.startsWith('f') && /fcf/.test(v.journey) && /fccf/.test(v.journey), `${code}: twelve chant songs, no layout twice running, no chant twice running, all five in the first five, a long one in every song; Journey never has two chant songs running`, { songs: new Set(v.songs).size, journey: v.journey });
    ok(v.early, `${code}: the first song's chant comes within its first half minute`);
  }
  ok(R.raisedCry.log[0]?.[0] < 53 && R.raisedChant.log[0]?.[0] < 53, 'Voices turned up mid-song: someone sings within two bars', [R.raisedCry.log, R.raisedChant.log]);
  ok(R.raisedAnywhere.every((r) => !r.over.length), 'Voices turned up anywhere in a song: no chant over the oud', R.raisedAnywhere.filter((r) => r.over.length));
  ok(R.raisedAnywhere.every((r) => r.first), 'Voices turned up anywhere in a song: someone sings', R.raisedAnywhere.filter((r) => !r.first));
  ok(R.ooh.desert === 0 && R.ooh.lofi > 0, 'no stock "ooh" answers the slider on Desert', R.ooh);
  ok(JSON.stringify(R.ambient.log) === JSON.stringify(R.ambientAgain.log), 'the same cable code sings at the same moments');
  ok(R.ambient.takes.takes <= R.ambient.takes.cap, 'rendered phrases stay within their cap', R.ambient.takes);
  ok(R.ambientOff.log.length === 0, 'Voices at 0: nobody sings');
  ok(kinds(R.ambient).far >= 4 && Object.keys(kinds(R.ambient)).length === 1, 'Space Ambient: the far voice, a few times a chapter', kinds(R.ambient));
  ok(R.ambientLabOff.log.length === 0, 'Space Ambient with all six layers off: the voice is silent too');
  ok(!R.live.early && R.live.played && R.live.readyMs < 15000 && R.live.longestStall < 60, 'live: an unready phrase is skipped, and rendering never stalls the page', R.live);
  ok(R.live.during === 1 && R.live.after === 0, 'the singers stop with the station');
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nAll voice checks passed.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
