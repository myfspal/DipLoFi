// Renders a station offline to a WAV file, for listening and measuring. Needs the dev server on 5173 (restart it
// after editing source). Options are name=value:
//   node docs/v6/test-scripts/render-station.cjs out=/tmp/a.wav [station=desert] [code=OSLO-DEMARCHE-908]
//     [seconds=60] [vocals=0.68] [voice=shuffle|singers|full|cry|kargyraa|monastery|sygyt] [solo=vocals] [chops=off]
// solo keeps one layer (drums, bass, chords, melody, vocals, fx); chops=off silences the shared stock vocal chops
// on Desert. Prints the level of every 4 seconds in dBFS.
const { chromium } = require('playwright');
const fs = require('fs');
const o = { station: 'desert', code: 'OSLO-DEMARCHE-908', seconds: '60', ...Object.fromEntries(process.argv.slice(2).map((a) => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)])) };
if (!o.out) { console.error('out=<file.wav> is required'); process.exit(1); }

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
  await page.route('**/__render__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('http://localhost:5173/__render__');
  const r = await page.evaluate(async (o) => {
    const [S, E, I, Q, G, L, ST] = await Promise.all(['state', 'audio/effects', 'audio/instruments', 'audio/sequencer', 'audio/engine', 'audio/stations/lazy', 'audio/styles'].map((m) => import(`/src/${m}.ts`)));
    await L.preloadStations();
    if (o.chops === 'off') ST.STYLES.desert.vocal.own = () => true;
    const sr = 44100, secs = +o.seconds;
    const cfg = { ...S.createDefaultConfig(o.station, o.code) };
    if (o.vocals !== undefined) cfg.vocals = +o.vocals;
    if (o.voice) cfg.desertVoice = o.voice;
    const ctx = new OfflineAudioContext(2, sr * secs, sr), bus = E.createEffectsBus(ctx), sections = [];
    const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, { onSection: (name, _c, t) => sections.push(`${name}@${t.toFixed(0)}s`) });
    G.applyMixer(bus, cfg);
    if (o.solo) for (const l of ['drums', 'bass', 'chords', 'melody', 'vocals', 'fx']) if (l !== o.solo) bus.setLayerLevel(l, 0);
    bus.masterGain.gain.value = 1;
    seq.nextTime = 0.05;
    const pump = (t) => { while (seq.nextTime < Math.min(secs - 0.5, t + 0.7)) seq.scheduleNext(); };
    pump(0);
    for (let t = 0.5; t < secs - 0.5; t += 0.5) ctx.suspend(t).then(() => { pump(t); ctx.resume(); });
    const buf = await ctx.startRendering();
    const a = buf.getChannelData(0), b = buf.getChannelData(1), pcm = new Int16Array(a.length * 2), levels = [];
    for (let i = 0; i < a.length; i++) { pcm[2 * i] = Math.max(-1, Math.min(1, a[i])) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, b[i])) * 32767; }
    for (let i = 0, w = sr * 4; i + w <= a.length; i += w) { let s = 0; for (let j = i; j < i + w; j++) s += (a[j] ** 2 + b[j] ** 2) / 2; levels.push(Math.round(10 * Math.log10(s / w + 1e-9))); }
    const u = new Uint8Array(pcm.buffer); let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return { sections, levels, data: btoa(s) };
  }, o);
  await browser.close();
  const data = Buffer.from(r.data, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(o.out, Buffer.concat([h, data]));
  console.log(r.sections.join(' '), '\ndBFS per 4 s:', r.levels.join(' '));
})().catch((e) => { console.error(e); process.exit(1); });
