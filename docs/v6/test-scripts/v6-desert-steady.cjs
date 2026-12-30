// Desert's singers in the two cases that once went wrong: Journey at 0, and a locked Melody. About a minute.
//   npm run dev -- --port 5173      (another terminal)
//   node docs/v6/test-scripts/v6-desert-steady.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const URL_ = process.argv[2] || 'http://localhost:5173/';
let fails = 0;
const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d === undefined ? '' : '  ' + JSON.stringify(d))); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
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
    await (await import('/src/audio/stations/lazy.ts')).preloadStations();
    /** Every cry and chant scheduled in `seconds`: when, which kind, and a print of its sound. Nothing is rendered. */
    function sung(seed, patch, seconds, songs = 0) {
      const cfg = { ...S.createDefaultConfig('desert', seed), vocals: 0.6, ...patch };
      const ctx = new OfflineAudioContext(2, 8000, 8000);
      const bus = E.createEffectsBus(ctx);
      const log = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (t, ...r) {
        const b = this.buffer;
        if (b && b.duration > 3 && (b.sampleRate === 32000 || b.sampleRate === 24000)) {
          log.push([+t.toFixed(2), b.numberOfChannels === 2 ? 'chant' : 'cry', b.length + ':' + b.getChannelData(0).filter((_, i) => i % 5003 === 0).join(), seq.chapterIndex]);
        }
        return start.call(this, t, ...r);
      };
      const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, {});
      G.applyMixer(bus, cfg);
      seq.nextTime = 0.05;
      while (songs ? seq.chapterIndex < songs : seq.nextTime < seconds) seq.scheduleNext();
      AudioBufferSourceNode.prototype.start = start;
      return log;
    }
    const res = { steady: [], lock: {} };
    // Journey at 0: a steady loop, with a first song of about five minutes.
    for (const code of ['OSLO-DEMARCHE-908', 'GENEVA-BRIEFING-042', 'LAGOS-ANNEX-317', 'HANOI-CABLE-511']) for (const desertVoice of ['cry', 'full']) {
      const log = sung(code, { desertVoice, journey: 0 }, 290);
      const n = (k) => log.filter((x) => x[1] === k).length;
      res.steady.push({ code, desertVoice, cries: n('cry'), chants: n('chant'), repeats: log.length - new Set(log.map((x) => x[2])).size });
    }
    // Melody locked: another code brings the same singers at the same moments; without the lock it does not.
    for (const desertVoice of ['cry', 'full', 'journey']) {
      const run = (seed, layerSeeds) => JSON.stringify(sung(seed, { desertVoice, layerSeeds }, 180));
      const own = run('OSLO-DEMARCHE-908', {});
      const chords = 'OSLO-DEMARCHE-908'; // keeps the key and the scale, so that only the singers can differ
      res.lock[desertVoice] = { held: own === run('QUITO-MEMO-220', { melody: 'OSLO-DEMARCHE-908', chords }), free: own !== run('QUITO-MEMO-220', { chords }) };
    }
    // Long solo cries belong to every other song, whatever Journey is, and never the same one twice in a row.
    res.cries = [['OSLO-DEMARCHE-908', {}], ['LAGOS-ANNEX-317', {}], ['OSLO-DEMARCHE-908', { journey: 0 }], ['HANOI-CABLE-511', { desertVoice: 'full' }], ['GENEVA-BRIEFING-042', { desertVoice: 'cry' }]].map(([code, patch]) => {
      const songs = patch.desertVoice === 'cry' ? 4 : 6;
      const log = sung(code, patch, 0, songs).filter((x) => x[1] === 'cry');
      return { code, ...patch, perSong: Array.from({ length: songs }, (_, i) => log.filter((x) => x[3] === i).length), again: log.filter((x, i) => i && x[2] === log[i - 1][2]).length };
    });
    return res;
  });
  // A song has one chant with three endings, so a fourth chant may repeat the first.
  ok(R.steady.every((x) => (x.desertVoice === 'cry' ? x.cries >= 3 && !x.repeats : x.chants >= 3 && x.repeats <= 1)), 'Journey at 0: every song has its cries or chants, not one over and over', R.steady);
  ok(Object.values(R.lock).every((x) => x.held && x.free), 'Melody locked: another code keeps the same cries and chants', R.lock);
  ok(R.cries.every((x) => !x.again && x.perSong.every((n, i) => (x.desertVoice === 'cry' || i % 2 ? n >= 1 && n <= 4 : n === 0))), 'long cries in every other song (in every one with Oud & Solo Cry), never the same twice in a row', R.cries);
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nAll steady-loop checks passed.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
