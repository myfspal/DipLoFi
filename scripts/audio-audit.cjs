/* eslint-disable */
/**
 * Offline audio audit.
 *
 * Renders every station through the real Sequencer + effects bus inside an
 * OfflineAudioContext (headless Chromium) and prints objective numbers:
 * per-layer loudness at the default sliders, headroom with every slider at
 * 100 %, how much the arrangement actually rises and falls, and how different
 * the stations are from each other.
 *
 * Usage:   npm run dev -- --port 5173      (in another terminal)
 *          node scripts/audio-audit.cjs [seconds=150] [genre,genre,...] [--json out.json]
 *          node scripts/audio-audit.cjs --calibrate [seconds=120] [genre,...]
 *          node scripts/audio-audit.cjs --leads [seconds=120] [genre,...]
 *
 * --calibrate solos each layer with every layer slider at 100 % and prints the
 * STATION_MIX_DB table (src/audio/engine.ts) that would put each one on target.
 *
 * --leads solos the melody (default sliders) once per lead instrument a station can pick, so the
 * instruments of one station can be matched to each other (StyleSpec.lead.trim).
 * A new chapter may pick a different lead, and the melody must not jump in level.
 *
 * --check also renders each station's default mix for AUDIT_ARC_SECONDS (default 240 s) and prints
 * the full-mix RMS of every section and the station's section `dynamicRange` (loudest minus
 * quietest section). It warns, without failing, when a station's range is above the focus
 * ceiling (5 dB) or when Tropical House's breakdown-to-drop lift is outside 2.8-5 dB.
 *
 * --trace <station[,station]|hero> [seconds=900] schedules the music symbolically (an
 * OfflineAudioContext that is never rendered) and prints, per station: the chord-quality
 * histogram, the lead (or combo line-up) per chapter, how soon a chapter's progression comes
 * back, and where onsets fall against the grid (swing and timing). `hero` = Tropical House,
 * Café Jazz, PCS Packout and Bossa Nova. It takes seconds, not minutes.
 *
 * AUDIT_CONFIG='{"pianoVoice":"grand"}' renders every station with these config fields set
 * (e.g. the Felt Piano station on its grand). Unset: the station defaults, as before.
 */
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const jsonIdx = args.indexOf('--json');
const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : null;
const CALIBRATE = args.includes('--calibrate');
const LEADS = args.includes('--leads');
const CHECK = args.includes('--check');
const traceIdx = args.indexOf('--trace');
// `--trace 300` is the hero stations for 300 s: a number after --trace is the duration, not a station (M6).
const traceArg = traceIdx >= 0 ? args[traceIdx + 1] : undefined;
const traceNamed = !!traceArg && !traceArg.startsWith('--') && !/^\d+(\.\d+)?$/.test(traceArg);
const TRACE = traceIdx >= 0 ? (traceNamed ? traceArg : 'hero') : null;
const positional = args.filter((a, i) => !a.startsWith('--') && (jsonIdx < 0 || i !== jsonIdx + 1) && (!traceNamed || i !== traceIdx + 1));
const SECONDS = Number(positional[0]) || (TRACE ? 900 : CALIBRATE || LEADS || CHECK ? 120 : 150);
/** --check: length of the default-mix render whose sections give the arrangement's dynamic range. */
const ARC_SECONDS = Number(process.env.AUDIT_ARC_SECONDS) || 240;
/** Focus ceiling for the loudest-to-quietest section difference (dB); --check warns above it. */
const FOCUS_RANGE_DB = 5;
const HERO = ['tropical', 'jazz', 'packout', 'bossa'];
/** Solo loudness (active RMS, dBFS, after the master chain) each layer should reach at slider = 100 %. */
const TARGETS = { drums: -18, bass: -16.5, chords: -17, melody: -15, vocals: -15.5 };
const ONLY = TRACE ? (TRACE === 'hero' ? HERO : TRACE.split(',')) : positional[1] ? positional[1].split(',') : null;
const URL = process.env.AUDIT_URL || 'http://localhost:5173/';
/** Cable code to render. The lead instrument is picked per seed, so calibrate over a few (AUDIT_SEED=... node ...). */
const SEED_NAME = process.env.AUDIT_SEED || 'GENEVA-BRIEFING-042';
/** --calibrate and --check average over these, because instruments are picked per cable code. AUDIT_SEED narrows it to one. */
const CAL_SEEDS = process.env.AUDIT_SEED
  ? [process.env.AUDIT_SEED]
  : (process.env.AUDIT_SEEDS || 'GENEVA-BRIEFING-042,LAGOS-ANNEX-317,OSLO-DEMARCHE-908').split(',');
/** --check fails when a layer soloed at 100 % is further than this from its target (dB, mean of the seeds). */
const CHECK_TOLERANCE_DB = Number(process.env.AUDIT_TOLERANCE_DB) || 3;
/** Extra config fields for every render (AUDIT_CONFIG, JSON). */
const EXTRA = process.env.AUDIT_CONFIG ? JSON.parse(process.env.AUDIT_CONFIG) : {};
/**
 * Zen Garden is audited on its Temple Garden style, which STATION_MIX_DB.zen belongs to; its default, Spa Calm, was
 * balanced by ear. It sits this far under every target on purpose (dB, Dec 28 2026: the owner found it a bit loud).
 */
const UNDER_TARGET = { zen: 2.5 };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  // A bare page on the dev-server origin: module imports work, but the app (and Vite's
  // hot-reload client, which would navigate away mid-render) is never loaded.
  await page.route('**/__audit__', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audit</title>' }));
  await page.goto(URL + '__audit__');

  const result = await page.evaluate(async ({ SECONDS, ONLY, CALIBRATE, LEADS, CHECK, TRACE, ARC_SECONDS, SEED, CAL_SEEDS, EXTRA }) => {
    const S = await import('/src/state.ts');
    const E = await import('/src/audio/effects.ts');
    const I = await import('/src/audio/instruments.ts');
    const Q = await import('/src/audio/sequencer.ts');
    const G = await import('/src/audio/engine.ts');
    // v6: station engines that load on first use (src/audio/stations/lazy.ts): all of them in before any render
    await (await import('/src/audio/stations/lazy.ts')).preloadStations();
    const jazzLineup = TRACE ? (await import('/src/audio/stations/jazz.ts')).jazzLineup : null;
    const sr = 44100;
    const LAYERS = ['drums', 'bass', 'chords', 'melody', 'vocals'];
    const db = (x) => 20 * Math.log10(x + 1e-9);

    async function render(genre, patch, solo, seconds, seed = SEED, forceLead = null) {
      const cfg = { ...S.createDefaultConfig(genre, seed), ...(genre === 'zen' ? { stationStyle: 'classic', bpm: 60 } : {}), ...EXTRA, ...patch };
      const ctx = new OfflineAudioContext(2, Math.floor(sr * seconds), sr);
      const bus = E.createEffectsBus(ctx);
      const buffers = I.createNoiseBuffers(ctx);
      const bank = new I.SampleBank(ctx);
      const sections = [];
      const seq = new Q.Sequencer(ctx, bus, buffers, bank, cfg, {
        onSection: (type, chapter, time) => sections.push({ type, chapter, time }),
      });
      if (forceLead) {
        // Pin the lead instrument for every chapter (the sequencer normally picks one per chapter).
        const load = seq.loadChapter.bind(seq);
        const pin = () => { seq.palette.lead = forceLead; seq.palette.dropLead = forceLead; seq.palette.breakLead = forceLead; };
        seq.loadChapter = () => { load(); pin(); };
        pin();
      }
      G.applyMixer(bus, cfg);
      if (solo) {
        for (const l of LAYERS) if (l !== solo) bus.setLayerLevel(l, 0);
        bus.setLayerLevel('fx', 0);
      }
      bus.masterGain.gain.value = 1;
      seq.nextTime = 0.05;
      // Schedule half a second at a time, exactly like the live engine's lookahead, so finished
      // notes are released as the render goes instead of every note of the piece existing at once.
      const CHUNK = 0.5;
      const pump = (t) => { while (seq.nextTime < Math.min(seconds - 0.5, t + CHUNK + 0.2)) seq.scheduleNext(); };
      pump(0);
      for (let t = CHUNK; t < seconds - CHUNK; t += CHUNK) ctx.suspend(t).then(() => { pump(t); ctx.resume(); });
      const buf = await ctx.startRendering();
      return { L: buf.getChannelData(0), R: buf.getChannelData(1), sections, cfg };
    }

    function stats(r, from = 0, to = Infinity) {
      const { L, R } = r;
      const a = Math.max(0, Math.floor(from * sr));
      const b = Math.min(L.length, Math.floor(to * sr));
      let peak = 0, sum = 0, clipped = 0;
      const win = Math.floor(sr * 0.4);
      const wins = [];
      let wsum = 0, wn = 0;
      for (let i = a; i < b; i++) {
        const l = L[i], rr = R[i];
        const p = Math.max(Math.abs(l), Math.abs(rr));
        if (p > peak) peak = p;
        if (p >= 0.9) clipped++; // the safety shaper tops out at 0.91: this is its hard ceiling
        const e = (l * l + rr * rr) / 2;
        sum += e;
        wsum += e;
        if (++wn === win) { wins.push(Math.sqrt(wsum / wn)); wsum = 0; wn = 0; }
      }
      // "Active" = within 18 dB of the loudest 0.4 s window, so reverb tails and rests between
      // sparse phrases do not drag a layer's loudness down and make it look quieter than it sounds.
      const top = wins.reduce((m, w) => Math.max(m, w), 0);
      const active = wins.filter((w) => db(w) > Math.max(-55, db(top) - 18));
      const activeRms = active.length ? Math.sqrt(active.reduce((s, w) => s + w * w, 0) / active.length) : 0;
      return {
        peak: +db(peak).toFixed(1),
        rms: +db(Math.sqrt(sum / Math.max(1, b - a))).toFixed(1),
        activeRms: +db(activeRms).toFixed(1),
        presence: +(active.length / Math.max(1, wins.length)).toFixed(2),
        clipped,
      };
    }

    /** Spectral centroid + band energies from averaged 4096-pt FFTs (plain radix-2). */
    function spectrum(r, from, to) {
      const N = 4096;
      const mono = r.L;
      const re = new Float32Array(N), im = new Float32Array(N);
      const mag = new Float64Array(N / 2);
      const a = Math.floor(from * sr), b = Math.min(mono.length - N, Math.floor(to * sr));
      let frames = 0;
      for (let pos = a; pos < b; pos += N * 6) {
        for (let i = 0; i < N; i++) { re[i] = mono[pos + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
        for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
        for (let len = 2; len <= N; len <<= 1) {
          const ang = (-2 * Math.PI) / len;
          for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
            const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
            const ur = re[i + k], ui = im[i + k];
            const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
            const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
            re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
          }
        }
        for (let i = 0; i < N / 2; i++) mag[i] += re[i] * re[i] + im[i] * im[i];
        frames++;
      }
      let num = 0, den = 0;
      const bands = { sub: 0, low: 0, mid: 0, high: 0, air: 0 };
      for (let i = 1; i < N / 2; i++) {
        const f = (i * sr) / N, p = mag[i] / Math.max(1, frames);
        num += f * p; den += p;
        if (f < 80) bands.sub += p; else if (f < 300) bands.low += p; else if (f < 2000) bands.mid += p; else if (f < 6000) bands.high += p; else bands.air += p;
      }
      const out = { centroid: Math.round(num / (den + 1e-12)) };
      for (const k of Object.keys(bands)) out[k] = +(10 * Math.log10(bands[k] / (den + 1e-12) + 1e-9)).toFixed(1);
      return out;
    }

    /** Onsets per second from a spectral-flux-ish envelope: tells straight 4/4 from half-time from beatless. */
    function onsetRate(r, from, to) {
      const hop = 512;
      const a = Math.floor(from * sr), b = Math.min(r.L.length, Math.floor(to * sr));
      let prev = 0, count = 0, last = -10;
      const env = [];
      for (let pos = a; pos + hop < b; pos += hop) {
        let s = 0;
        for (let i = 0; i < hop; i++) s += r.L[pos + i] * r.L[pos + i];
        env.push(Math.sqrt(s / hop));
      }
      const mean = env.reduce((s, v) => s + v, 0) / Math.max(1, env.length);
      for (let i = 1; i < env.length; i++) {
        const d = env[i] - prev;
        if (d > mean * 0.5 && i - last > 3) { count++; last = i; }
        prev = env[i];
      }
      return +(count / Math.max(0.001, to - from)).toFixed(2);
    }

    const genres = ONLY || S.GENRE_ORDER;
    const out = {};
    /**
     * Symbolic schedule: the real Sequencer on an OfflineAudioContext that is never rendered (8 kHz,
     * so the few buffers a station makes for itself on first use are cheap). Every source's start
     * time is noted, and the chord, lead and section of every bar.
     */
    async function trace(genre, seconds, seed) {
      const cfg = { ...S.createDefaultConfig(genre, seed), ...EXTRA };
      const ctx = new OfflineAudioContext(2, 8000, 8000);
      const onsets = [];
      // AudioBufferSourceNode has its own start(); oscillators and constant sources use the parent's.
      const protos = [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype];
      const starts = protos.map((p) => Object.getOwnPropertyDescriptor(p, 'start').value);
      protos.forEach((p, k) => {
        p.start = function (when = 0, ...rest) {
          // Sub-audio oscillators are LFOs (vibrato, tremolo), not notes.
          if (this.context === ctx && !(this instanceof OscillatorNode && this.frequency.value < 30)) onsets.push(when);
          return starts[k].call(this, when, ...rest);
        };
      });
      const t0 = performance.now();
      const bars = [];
      const sections = [];
      try {
        const bus = E.createEffectsBus(ctx);
        const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, {
          onSection: (type, chapter, time) => sections.push({ type, chapter, time }),
        });
        G.applyMixer(bus, cfg);
        seq.nextTime = 0.05;
        while (seq.nextTime < seconds) {
          const atBar = seq.step === 0;
          const barStart = seq.nextTime;
          const six = 60 / seq.effectiveBpm / 4;
          seq.scheduleNext();
          if (atBar) {
            const b = seq.barState;
            const ch = seq.chapter;
            const prog = b.section.bank === 'A' ? ch.progA : ch.progB;
            const sig = prog.chords.map((c) => `${(c.rootPc - prog.rootKey + 12) % 12}${c.quality || c.label}`).join(' ');
            let lead = seq.palette.lead;
            if (genre === 'jazz') { const j = jazzLineup?.(seq.comboMem); if (j) lead = `${j.lead}${j.ballad ? ' (ballad)' : ''}`; }
            const pk = seq.comboMem?.packout?.lineup;
            if (genre === 'packout' && pk) lead = (pk.solo ? 'solo guitar' : `guitar + ${pk.guest}`) + (pk.tuning ? ` [${pk.tuning}${pk.capo ? ' capo ' + pk.capo : ''}, p${pk.pick}/${pk.pickB}]` : '');
            bars.push({
              t: barStart, six, chapter: seq.chapterIndex, section: b.section.type,
              q: [b.chord.quality || b.chord.label, ...(b.chord.half ? [b.chord.half.quality || b.chord.half.label] : [])],
              sig, lead, bpm: +seq.effectiveBpm.toFixed(1),
            });
          }
        }
      } finally {
        protos.forEach((p, k) => { p.start = starts[k]; });
      }
      // Chords: quality histogram over bars (a bar with two chords counts both).
      const qual = {};
      let qn = 0;
      for (const b of bars) for (const q of b.q) { qual[q] = (qual[q] || 0) + 1; qn++; }
      // Chapters: lead, progression signature, and how many chapters until a signature returns.
      const chapters = [];
      for (const b of bars) {
        if (!chapters[b.chapter]) chapters[b.chapter] = { lead: b.lead, sigs: new Set(), bpm: b.bpm, t: b.t };
        chapters[b.chapter].sigs.add(b.sig);
      }
      const seen = new Map();
      let minGap = Infinity;
      chapters.forEach((c, i) => {
        if (!c) return;
        for (const sig of c.sigs) {
          if (seen.has(sig)) minGap = Math.min(minGap, i - seen.get(sig));
          seen.set(sig, i);
        }
      });
      const leads = {};
      chapters.forEach((c) => { if (c) leads[c.lead] = (leads[c.lead] || 0) + 1; });
      // Onsets against the grid of the bar they fall in.
      const offs = [];
      const andFrac = [];
      let bi = 0;
      // One onset per moment (M6): a note built from several sources (a pluck's five, a piano's thud
      // and damper) or a chord struck together counts once, within 1 ms.
      const sorted = onsets.sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 0.001);
      for (const t of sorted) {
        while (bi + 1 < bars.length && bars[bi + 1].t <= t + 1e-6) bi++;
        const b = bars[bi];
        if (!b || t < b.t - 0.05) continue;
        const pos = (t - b.t) / b.six;
        const n = Math.round(pos);
        offs.push((t - (b.t + n * b.six)) * 1000);
        const inBeat = (pos % 4) / 4;
        if (inBeat > 0.42 && inBeat < 0.8) andFrac.push(inBeat);
      }
      const med = (xs) => { if (!xs.length) return NaN; const v = [...xs].sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
      const absOff = offs.map(Math.abs);
      const and = med(andFrac);
      return {
        seconds, ms: Math.round(performance.now() - t0), bars: bars.length, chapters: chapters.filter(Boolean).length,
        onsets: onsets.length,
        quality: Object.fromEntries(Object.entries(qual).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / qn).toFixed(3)])),
        leads, minRepeatChapters: Number.isFinite(minGap) ? minGap : null,
        distinctProgressions: seen.size,
        bpm: [...new Set(chapters.filter(Boolean).map((c) => c.bpm))],
        timing: {
          medianAbsOffsetMs: +med(absOff).toFixed(1),
          onGrid3ms: +(absOff.filter((x) => x <= 3).length / Math.max(1, absOff.length)).toFixed(2),
          offbeatAt: +and.toFixed(3),
          swingMpcPct: +(and * 100).toFixed(1),
          swingRatio: +(and / (1 - and)).toFixed(2),
        },
        sections: sections.slice(0, 12).map((s) => `${s.type}@${Math.round(s.time)}s`),
      };
    }
    if (TRACE) {
      const res = {};
      for (const genre of genres) res[genre] = await trace(genre, SECONDS, SEED);
      return res;
    }
    if (LEADS) {
      const Y = await import('/src/audio/styles.ts');
      // Default sliders, not 100 %: a solo at full level leans on the master limiter, which hides
      // part of the difference between instruments.
      for (const genre of genres) {
        const tones = Y.STYLES[genre].lead.tones;
        const rs = await Promise.all(tones.map((t) => render(genre, {}, 'melody', SECONDS, SEED, t).then((r) => stats(r, 1))));
        out[genre] = {};
        tones.forEach((t, i) => { out[genre][t] = rs[i]; });
        console.log('leads ' + genre);
      }
      return out;
    }
    if (CALIBRATE || CHECK) {
      const MAX = { vocals: 1, melody: 1, chords: 1, bass: 1, drumsLevel: 1 };
      for (const genre of genres) {
        out[genre] = { current: G.STATION_MIX_DB[genre], layers: {}, seeds: {} };
        for (const seed of CAL_SEEDS) {
          const solos = await Promise.all(LAYERS.map((l) => render(genre, MAX, l, SECONDS, seed).then((r) => stats(r, 1))));
          out[genre].seeds[seed] = {};
          LAYERS.forEach((l, i) => { out[genre].seeds[seed][l] = solos[i]; });
        }
        for (const l of LAYERS) {
          const per = CAL_SEEDS.map((seed) => out[genre].seeds[seed][l]);
          const vals = per.map((x) => x.activeRms);
          out[genre].layers[l] = {
            activeRms: +(vals.reduce((a, v) => a + v, 0) / vals.length).toFixed(1),
            presence: per.reduce((a, x) => a + x.presence, 0) / per.length,
            spread: +(Math.max(...vals) - Math.min(...vals)).toFixed(1),
          };
        }
        if (CHECK) {
          out[genre].allMax = await render(genre, { ...MAX, energy: 1, rain: 1, vinyl: 0.5 }, null, SECONDS).then((r) => stats(r, 1));
          out[genre].full = await render(genre, {}, null, SECONDS).then((r) => stats(r, 1));
          // The arrangement: the default mix long enough to reach the breakdown and the second peak.
          out[genre].arc = await render(genre, {}, null, ARC_SECONDS).then((r) => {
            const secs = r.sections.map((sct, i) => {
              const end = r.sections[i + 1]?.time ?? ARC_SECONDS - 0.5;
              return { type: sct.type, at: +sct.time.toFixed(1), len: +(end - sct.time).toFixed(1), rms: stats(r, sct.time, end).rms };
            }).filter((sct) => sct.len > 2);
            const rms = secs.map((sct) => sct.rms);
            return { sections: secs, dynamicRange: rms.length ? +(Math.max(...rms) - Math.min(...rms)).toFixed(1) : 0 };
          });
          // The chiptune effect is off in the default mix, so the solos never hear it. Render it at
          // half and at full on every station that offers the slider.
          if (!['chiptune', 'jazz', 'packout'].includes(genre)) {
            out[genre].chipHalf = await render(genre, { chiptune: 0.5 }, null, SECONDS).then((r) => stats(r, 1));
            out[genre].chipMax = await render(genre, { ...MAX, energy: 1, rain: 1, vinyl: 0.5, chiptune: 1 }, null, SECONDS).then((r) => stats(r, 1));
          }
          if (genre === 'zen') {
            out[genre].spaMax = await render(genre, { ...MAX, stationStyle: 'alt', bpm: 52, energy: 1, rain: 1, vinyl: 0.5 }, null, SECONDS).then((r) => stats(r, 1));
          }
        }
        console.log((CHECK ? 'checked ' : 'calibrated ') + genre);
      }
      return out;
    }
    for (const genre of genres) {
      const t0 = performance.now();
      // Each job analyses its own render and returns only numbers, so the big sample buffers are freed at once.
      const fullJob = render(genre, {}, null, SECONDS).then((full) => {
        const secs = full.sections.map((s, i) => {
          const end = full.sections[i + 1]?.time ?? SECONDS - 0.5;
          return { type: s.type, at: +s.time.toFixed(1), len: +(end - s.time).toFixed(1), rms: stats(full, s.time, end).rms };
        }).filter((s) => s.len > 2);
        return { bpm: full.cfg.bpm, full: stats(full, 1), sections: secs, spectrum: spectrum(full, 20, SECONDS - 1), onsets: onsetRate(full, 20, SECONDS - 1) };
      });
      const loudJob = render(genre, { vocals: 1, melody: 1, chords: 1, bass: 1, drumsLevel: 1, energy: 1, rain: 1, vinyl: 0.5 }, null, Math.min(SECONDS, 90)).then((r) => stats(r, 1));
      const soloJobs = LAYERS.map((l) => render(genre, {}, l, SECONDS).then((r) => stats(r, 1)));
      const [full, loud, ...solos] = await Promise.all([fullJob, loudJob, ...soloJobs]);
      const secRms = full.sections.map((s) => s.rms);
      const layers = {};
      LAYERS.forEach((l, i) => { layers[l] = solos[i]; });
      out[genre] = {
        ...full,
        allMax: loud,
        dynamicRange: +(Math.max(...secRms) - Math.min(...secRms)).toFixed(1),
        layers,
        renderMs: Math.round(performance.now() - t0),
      };
      console.log('rendered ' + genre + ' in ' + out[genre].renderMs + ' ms');
    }
    return out;
  }, { SECONDS, ONLY, CALIBRATE, LEADS, CHECK, TRACE, ARC_SECONDS, SEED: SEED_NAME, CAL_SEEDS, EXTRA });

  const pad = (s, n) => String(s).padEnd(n);
  if (TRACE) {
    console.log(`\n=== Symbolic trace, ${SECONDS}s per station, seed ${SEED_NAME} (no audio rendered) ===`);
    for (const [g, r] of Object.entries(result)) {
      const q = Object.entries(r.quality).slice(0, 10).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
      const total = Object.values(r.leads).reduce((a, v) => a + v, 0);
      const leads = Object.entries(r.leads).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((v / total) * 100)}%`).join(', ');
      console.log(`\n${g}  (${r.chapters} chapters, ${r.bars} bars, ${r.onsets} onsets, ${r.ms} ms, bpm ${r.bpm.join('/')})`);
      console.log(`  chords      ${q}`);
      console.log(`  leads       ${leads}`);
      console.log(`  progression ${r.distinctProgressions} distinct; nearest repeat ${r.minRepeatChapters === null ? 'none' : r.minRepeatChapters + ' chapter(s) later'}`);
      const t = r.timing;
      console.log(`  timing      median |offset| ${t.medianAbsOffsetMs} ms from the 16th grid, ${Math.round(t.onGrid3ms * 100)}% within 3 ms; off-beat 8ths at ${t.swingMpcPct}% of the beat (ratio ${t.swingRatio}:1)`);
      console.log(`  sections    ${r.sections.join('  ')}`);
    }
    if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(result, null, 2));
    await browser.close();
    return;
  }
  if (LEADS) {
    console.log(`\n=== Melody solo at the default sliders, per lead instrument (active RMS dBFS / peak / presence), ${SECONDS}s, seed ${SEED_NAME} ===`);
    for (const [genre, tones] of Object.entries(result)) {
      const vals = Object.values(tones).map((t) => t.activeRms);
      const spread = (Math.max(...vals) - Math.min(...vals)).toFixed(1);
      console.log(genre.padEnd(10), Object.entries(tones).map(([t, v]) => `${t} ${v.activeRms} / ${v.peak} (${Math.round(v.presence * 100)}%)`.padEnd(34)).join(''), `spread ${spread} dB`);
    }
    await browser.close();
    return;
  }
  if (CHECK) {
    // The gate for CI: levels may not drift from their targets, and nothing may reach the safety ceiling.
    const problems = [];
    console.log(`\n=== Level check: solo at 100 % vs target (mean of ${CAL_SEEDS.length} cable codes, ${SECONDS}s), tolerance ±${CHECK_TOLERANCE_DB} dB ===`);
    console.log(pad('station', 11) + Object.keys(TARGETS).map((l) => pad(`${l} (${TARGETS[l]})`, 16)).join('') + 'default mix   all-max peak / on ceiling');
    for (const [g, r] of Object.entries(result)) {
      const cells = Object.keys(TARGETS).map((l) => {
        const s = r.layers[l];
        const off = +(s.activeRms - TARGETS[l] + (UNDER_TARGET[g] ?? 0)).toFixed(1);
        // A layer that barely plays in the window (the bass on Felt Piano and Zen Garden only enters at
        // the peaks) cannot be measured reliably.
        const bad = s.presence >= 0.15 && Math.abs(off) > CHECK_TOLERANCE_DB;
        if (bad) problems.push(`${g}: ${l} solo is ${off > 0 ? '+' : ''}${off} dB from its target`);
        return pad(s.presence < 0.15 ? 'sparse' : `${off > 0 ? '+' : ''}${off}${bad ? ' !' : ''}`, 16);
      });
      if (r.allMax.clipped > 0) problems.push(`${g}: ${r.allMax.clipped} samples on the safety ceiling with every slider at 100 %`);
      if (r.spaMax && r.spaMax.clipped > 0) problems.push(`${g} (spa): ${r.spaMax.clipped} samples on the safety ceiling with every slider at 100 %`);
      const floor = -19.5 - (UNDER_TARGET[g] ?? 0);
      if (r.full.rms < floor || r.full.rms > -13) problems.push(`${g}: default mix is ${r.full.rms} dBFS RMS (expected ${floor} to -13)`);
      console.log(pad(g, 11) + cells.join('') + pad(r.full.rms, 14) + `${r.allMax.peak} / ${r.allMax.clipped}${r.spaMax ? `  (spa ${r.spaMax.peak} / ${r.spaMax.clipped})` : ''}`);
    }
    const chipRows = Object.entries(result).filter(([, r]) => r.chipHalf);
    if (chipRows.length) {
      console.log(`\n=== Chiptune effect: default mix at 0 % vs 50 %, and every slider at 100 % with chiptune at 100 % (tolerance ±${CHECK_TOLERANCE_DB} dB) ===`);
      console.log(pad('station', 11) + pad('at 0 %', 10) + pad('at 50 %', 10) + pad('change', 10) + 'all-max peak / on ceiling');
      for (const [g, r] of chipRows) {
        const d = +(r.chipHalf.rms - r.full.rms).toFixed(1);
        const bad = Math.abs(d) > CHECK_TOLERANCE_DB;
        if (bad) problems.push(`${g}: chiptune at 50 % moves the default mix by ${d > 0 ? '+' : ''}${d} dB`);
        if (r.chipMax.clipped > 0) problems.push(`${g}: ${r.chipMax.clipped} samples on the safety ceiling with chiptune and every slider at 100 %`);
        console.log(pad(g, 11) + pad(r.full.rms, 10) + pad(r.chipHalf.rms, 10) + pad(`${d > 0 ? '+' : ''}${d}${bad ? ' !' : ''}`, 10) + `${r.chipMax.peak} / ${r.chipMax.clipped}`);
      }
    }
    console.log(`\n=== Arrangement: default-mix RMS per section (dBFS), ${ARC_SECONDS}s; focus ceiling ${FOCUS_RANGE_DB} dB ===`);
    const warnings = [];
    for (const [g, r] of Object.entries(result)) {
      const a = r.arc;
      if (!a) continue;
      let note = '';
      if (a.dynamicRange > FOCUS_RANGE_DB) { note = ' (above focus ceiling)'; warnings.push(`${g}: section dynamicRange ${a.dynamicRange} dB is above the ${FOCUS_RANGE_DB} dB focus ceiling`); }
      if (g === 'tropical') {
        const bd = a.sections.filter((x) => x.type === 'breakdown').map((x) => x.rms);
        const pk = a.sections.filter((x) => x.type === 'peak' || x.type === 'peak2').map((x) => x.rms);
        if (bd.length && pk.length) {
          const lift = +(Math.max(...pk) - Math.min(...bd)).toFixed(1);
          note += ` breakdown-to-drop lift ${lift} dB`;
          if (lift < 2.8 || lift > 5) warnings.push(`tropical: breakdown-to-drop lift ${lift} dB is outside 2.8-5 dB`);
        }
      }
      console.log(pad(g, 11) + pad(`dynamicRange ${a.dynamicRange} dB`, 22) + a.sections.map((x) => `${x.type}@${Math.round(x.at)}s:${x.rms}`).join('  ') + note);
    }
    if (warnings.length) console.log('\nWarnings (not failures):\n  ' + warnings.join('\n  '));
    if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(result, null, 2));
    await browser.close();
    if (problems.length) {
      console.log('\nFAILED:\n  ' + problems.join('\n  ') + '\nRun `node scripts/audio-audit.cjs --calibrate` and paste the table into STATION_MIX_DB.');
      process.exit(1);
    }
    console.log('\nAll levels within tolerance; nothing on the ceiling.');
    return;
  }
  if (CALIBRATE) {
    console.log(`\n=== Solo loudness at slider 100 % (active RMS dBFS / presence / spread across ${CAL_SEEDS.length} cable codes), ${SECONDS}s ===`);
    console.log(pad('station', 11) + Object.keys(TARGETS).map((l) => pad(`${l} (${TARGETS[l]})`, 22)).join(''));
    const table = [];
    for (const [g, r] of Object.entries(result)) {
      console.log(pad(g, 11) + Object.values(r.layers).map((s) => pad(`${s.activeRms} (${Math.round(s.presence * 100)}%) ±${(s.spread / 2).toFixed(1)}`, 22)).join(''));
      const row = Object.keys(TARGETS).map((l) => {
        const s = r.layers[l];
        // A layer that barely plays cannot be measured reliably: leave its trim alone.
        const next = s.presence < 0.04 ? r.current[l] : Math.max(-24, Math.min(24, r.current[l] + TARGETS[l] - s.activeRms));
        return `${l}: ${+next.toFixed(1)}`;
      });
      table.push(`  ${g}: { ${row.join(', ')} },`);
    }
    console.log('\n=== Paste into STATION_MIX_DB (src/audio/engine.ts) ===');
    console.log(table.join('\n'));
    if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(result, null, 2));
    await browser.close();
    return;
  }
  console.log(`\n=== Per-layer loudness at each station's DEFAULT sliders (active RMS dBFS / presence), ${SECONDS}s ===`);
  console.log(pad('station', 11) + ['drums', 'bass', 'chords', 'melody', 'vocals'].map((l) => pad(l, 15)).join('') + pad('full rms', 10) + pad('peak', 7) + 'crest');
  for (const [g, r] of Object.entries(result)) {
    console.log(
      pad(g, 11) +
      Object.values(r.layers).map((s) => pad(`${s.activeRms} (${Math.round(s.presence * 100)}%)`, 15)).join('') +
      pad(r.full.rms, 10) + pad(r.full.peak, 7) + (r.full.peak - r.full.rms).toFixed(1)
    );
  }
  console.log('\n=== Every slider at 100 %, energy 100 %, rain 100 % (worst case) ===');
  for (const [g, r] of Object.entries(result)) console.log(pad(g, 11) + `rms ${pad(r.allMax.rms, 7)} peak ${pad(r.allMax.peak, 6)} samples on the safety ceiling: ${r.allMax.clipped}`);
  console.log('\n=== Arrangement: full-mix RMS per section (dB) ===');
  for (const [g, r] of Object.entries(result)) {
    console.log(pad(g, 11) + pad(`Δ${r.dynamicRange} dB`, 10) + r.sections.map((s) => `${s.type}@${Math.round(s.at)}s:${s.rms}`).join('  '));
  }
  console.log('\n=== Station fingerprint ===');
  console.log(pad('station', 11) + pad('bpm', 6) + pad('onsets/s', 10) + pad('centroid', 10) + 'sub / low / mid / high / air (dB rel. total)');
  for (const [g, r] of Object.entries(result)) {
    const s = r.spectrum;
    console.log(pad(g, 11) + pad(r.bpm, 6) + pad(r.onsets, 10) + pad(s.centroid + ' Hz', 10) + `${s.sub} / ${s.low} / ${s.mid} / ${s.high} / ${s.air}`);
  }
  if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(result, null, 2));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
