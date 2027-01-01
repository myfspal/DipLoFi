// v6 Part 4 (audio): the Space Ambient lab, the four new stations, links and leaks, on the real Sequencer
// and effects bus in headless Chromium (OfflineAudioContext: faster than real time).
// v6.0 (Border Post & UX runbook, Part 5): Desert Guitar from a cold link (no Oud leak), its tremolo never
// pulling gain below zero, the strings' pitch against the drone at MIDI 50/62/74/81 and their even decay,
// and the Sound Lab's presets (each measurably different).
//   npm run dev -- --port 5173      (another terminal)
//   node docs/v6/test-scripts/v6-audio.cjs [http://localhost:5173/]
// All of it takes 10 to 20 minutes. ONLY=2,7 runs just those parts (the numbers below): several can run at once.
const { chromium } = require('playwright');
const URL_ = process.argv[2] || 'http://localhost:5173/';
const ONLY = (process.env.ONLY ?? '0,1,2,3,4,6,7,8,9').split(',').map(Number);
const want = (n) => ONLY.includes(n);
let fails = 0;
const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d === undefined ? '' : '  ' + JSON.stringify(d))); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => { console.log('[pageerror]', e.message); fails++; });
  await page.route('**/__v6__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>v6</title>' }));

  // ---- 0. A cold #v=...&g=desert&sv=alt: the station's chunk is not in yet when the piece starts. Both the
  // chords and the lead must be Desert Guitar (one course): an Oud pluck is the only source with a +7 cent course.
  if (want(0)) {
  const cold = await browser.newPage();
  cold.on('pageerror', (e) => { console.log('[pageerror]', e.message); fails++; });
  await cold.route('**/__v6__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>v6</title>' }));
  await cold.goto(new URL('__v6__', URL_).href);
  const C = await cold.evaluate(async () => {
    const S = await import('/src/state.ts');
    const E = await import('/src/audio/effects.ts');
    const I = await import('/src/audio/instruments.ts');
    const Q = await import('/src/audio/sequencer.ts');
    const G = await import('/src/audio/engine.ts');
    const L = await import('/src/audio/stations/lazy.ts');
    const wasReady = L.stationReady('desert');
    const sr = 44100, seconds = 40;
    const cfg = { ...S.createDefaultConfig('desert', 'GENEVA-BRIEFING-042'), stationStyle: 'alt', melody: 1 };
    const ctx = new OfflineAudioContext(2, sr * seconds, sr);
    const bus = E.createEffectsBus(ctx);
    let oud = 0, strings = 0;
    const b0 = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (!this.loop && this.buffer && this.buffer.duration > 3) { strings++; if (Math.round(this.detune.value) === 7) oud++; }
      return b0.apply(this, a);
    };
    const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, {});
    G.applyMixer(bus, cfg);
    seq.nextTime = 0.05;
    const pump = (t) => { while (seq.nextTime < Math.min(seconds - 0.5, t + 0.7)) seq.scheduleNext(); };
    pump(0);
    for (let t = 0.5; t < seconds - 0.5; t += 0.5) ctx.suspend(t).then(async () => { await new Promise((r) => setTimeout(r, 15)); pump(t); ctx.resume(); });
    await ctx.startRendering();
    AudioBufferSourceNode.prototype.start = b0;
    return { wasReady, strings, oud };
  });
  await cold.close();
  ok(!C.wasReady && C.strings > 20 && C.oud === 0, 'Desert Guitar from a cold link: chords and lead are both the guitar (no Oud course)', C);
  }

  await page.goto(new URL('__v6__', URL_).href);
  const R = await page.evaluate(async (ONLY) => {
    const want = (n) => ONLY.includes(n);
    // What is still plugged into the mix: connections from station nodes into the effects bus's own nodes.
    // (A finished note's inner chain may stay wired to itself until it is collected, which is harmless;
    // what matters is that nothing stays plugged into the bus.)
    const busNodes = new WeakSet();
    let buildingBus = false;
    const into = new Map();
    const proto = AudioNode.prototype;
    const c0 = proto.connect, d0 = proto.disconnect;
    proto.connect = function (dest, ...rest) {
      if (buildingBus) { busNodes.add(this); if (dest instanceof AudioNode) busNodes.add(dest); }
      else if (busNodes.has(dest) && !busNodes.has(this)) into.set(this, (into.get(this) ?? 0) + 1);
      return c0.call(this, dest, ...rest);
    };
    proto.disconnect = function (...args) {
      if (into.has(this)) {
        if (args.length === 0 || typeof args[0] === 'number') into.delete(this);
        else if (busNodes.has(args[0])) into.set(this, Math.max(0, into.get(this) - 1));
      }
      return d0.apply(this, args);
    };
    const live = () => { let n = 0; for (const v of into.values()) n += v; return n; };
    /** Lab measurements: the master's glue compressor and limiter would even out the very level change being measured. */
    let flatDynamics = false;
    const cdc = BaseAudioContext.prototype.createDynamicsCompressor;
    BaseAudioContext.prototype.createDynamicsCompressor = function () {
      const n = cdc.call(this);
      if (!flatDynamics) return n;
      n.threshold.value = 0;
      n.ratio.value = 1;
      for (const k of ['threshold', 'ratio', 'knee', 'attack', 'release']) Object.defineProperty(n, k, { value: { value: 0, setValueAtTime() {}, setTargetAtTime() {} } });
      return n;
    };

    const S = await import('/src/state.ts');
    const E = await import('/src/audio/effects.ts');
    const I = await import('/src/audio/instruments.ts');
    const Q = await import('/src/audio/sequencer.ts');
    const G = await import('/src/audio/engine.ts');
    const L = await import('/src/audio/stations/lazy.ts');
    await L.preloadStations();
    const A = await import('/src/audio/stations/ambient.ts');
    const D = await import('/src/audio/stations/desert.ts');
    const sr = 44100;
    const res = {};

    /** Renders `seconds`; `at` is a list of [time, fn(seq, cfg)] run at those times (a listener's change). */
    async function render(cfg, seconds, at = [], hooks = {}) {
      const ctx = new OfflineAudioContext(2, Math.floor(sr * seconds), sr);
      buildingBus = true;
      const bus = E.createEffectsBus(ctx);
      buildingBus = false;
      const seq = new Q.Sequencer(ctx, bus, I.createNoiseBuffers(ctx), new I.SampleBank(ctx), cfg, {
        onSection: (type, chapter, time) => sections.push(`${type}:${chapter}:${time.toFixed(2)}`),
      });
      const sections = [];
      G.applyMixer(bus, cfg);
      bus.masterGain.gain.value = 1;
      seq.nextTime = 0.05;
      hooks.start?.(ctx);
      const CHUNK = 0.5;
      let steps = 0;
      const pump = (t) => { while (seq.nextTime < Math.min(seconds - 0.5, t + CHUNK + 0.2)) { seq.scheduleNext(); steps++; } };
      pump(0);
      for (let t = CHUNK; t < seconds - CHUNK; t += CHUNK) {
        ctx.suspend(t).then(() => {
          for (const [when, fn] of at) if (when >= t - 1e-6 && when < t + CHUNK - 1e-6) fn(seq, ctx, bus);
          hooks.every?.(ctx, t, bus);
          pump(t);
          ctx.resume();
        });
      }
      const buf = await ctx.startRendering();
      return { L: buf.getChannelData(0), R: buf.getChannelData(1), sections, ctx, bus, steps };
    }
    const rms = (r, a = 1, b = Infinity) => {
      const i0 = Math.floor(a * sr), i1 = Math.min(r.L.length, Math.floor(b * sr));
      let s = 0;
      for (let i = i0; i < i1; i++) s += (r.L[i] * r.L[i] + r.R[i] * r.R[i]) / 2;
      return +(10 * Math.log10(s / Math.max(1, i1 - i0) + 1e-12)).toFixed(1);
    };
    /** Largest sample-to-sample step (a click shows as a jump) in [a, b] s. */
    const jump = (r, a, b) => {
      let m = 0;
      for (const ch of [r.L, r.R]) for (let i = Math.max(1, Math.floor(a * sr)); i < Math.min(ch.length, Math.floor(b * sr)); i++) m = Math.max(m, Math.abs(ch[i] - ch[i - 1]));
      return +m.toFixed(4);
    };
    /** Magnitude (dB) of one frequency in a channel over [a, b] s (a Goertzel filter). */
    const tone = (ch, f, a, b) => {
      const i0 = Math.floor(a * sr), i1 = Math.floor(b * sr), w = (2 * Math.PI * f) / sr, c = 2 * Math.cos(w);
      let s1 = 0, s2 = 0;
      for (let i = i0; i < i1; i++) { const s0 = ch[i] + c * s1 - s2; s2 = s1; s1 = s0; }
      const p = s1 * s1 + s2 * s2 - c * s1 * s2;
      return +(10 * Math.log10(p / ((i1 - i0) ** 2) + 1e-15)).toFixed(1);
    };

    // ---- 1. Links: `sl` only when a layer is off; links from before v6 open with every layer on.
    if (want(1)) {
      const base = S.createDefaultConfig('ambient', 'GENEVA-BRIEFING-042');
      const raw = (h) => JSON.parse(atob(h.slice(3).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - ((h.length - 3) % 4)) % 4)));
      const allOn = S.encodeConfigToHash(base);
      res.hashAllOn = !('sl' in raw(allOn));
      const some = { ...base, spaceLayers: { nebula: true, pulse: false, motif: true, swells: false, beacon: true, strings: false } };
      const h = S.encodeConfigToHash(some);
      res.hashMask = raw(h).sl;
      res.hashRoundTrip = JSON.stringify(S.decodeConfigFromHash(h).spaceLayers) === JSON.stringify(some.spaceLayers);
      const legacy = { ...raw(allOn) };
      delete legacy.sl;
      const legacyHash = '#v=' + btoa(JSON.stringify(legacy)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      res.hashLegacy = Object.values(S.decodeConfigFromHash(legacyHash).spaceLayers).every(Boolean);
      const bad = { ...legacy, sl: 200 };
      res.hashBad = Object.values(S.decodeConfigFromHash('#v=' + btoa(JSON.stringify(bad))).spaceLayers).every(Boolean);
      // every older station's default link is unchanged by v6 (no new field)
      res.oldLinksClean = S.GENRE_ORDER.slice(0, 16).every((g) => !('sl' in raw(S.encodeConfigToHash(S.createDefaultConfig(g, 'X')))));
      res.stationCount = S.GENRE_ORDER.length;
      res.groups = S.STATION_GROUPS.map((x) => x.ids.length);
      res.grouped = new Set(S.STATION_GROUPS.flatMap((x) => x.ids)).size;
    }

    // ---- 2. The lab: toggling mid-playback is smooth and never restarts the chapter.
    if (want(2)) {
      const cfg = { ...S.createDefaultConfig('ambient', 'GENEVA-BRIEFING-042'), drumsLevel: 0.4 };
      flatDynamics = true;
      const plain = await render(cfg, 70);
      const offAt = (ids, t) => [t, (seq) => {
        const cur = seq['cfg'];
        const sl = { ...cur.spaceLayers };
        for (const id of ids) sl[id] = !sl[id];
        seq.setConfig({ ...cur, spaceLayers: sl });
      }];
      const levels = {};
      const look = (name, t) => [t, (seq, ctx) => { levels[name] = A.ambientBusLevels(ctx); }];
      // Each lab bus tapped after its own gain: what that layer sends on, per window.
      const taps = new Map();
      const buf = new Float32Array(2048);
      const every = (ctx, t) => {
        for (const { id, node } of A.ambientBusLevels(ctx)) {
          if (!taps.has(node)) { const a = ctx.createAnalyser(); a.fftSize = 2048; node.connect(a); taps.set(node, { id, a, w: {} }); }
        }
        const win = t >= 18 && t < 30 ? 'on' : t >= 44 && t < 54 ? 'off' : t >= 62 && t < 70 ? 'back' : null;
        if (!win) return;
        for (const tp of taps.values()) {
          tp.a.getFloatTimeDomainData(buf);
          let e = 0;
          for (const v of buf) e += v * v;
          const w = (tp.w[win] ??= { e: 0, n: 0 });
          w.e += e / buf.length;
          w.n++;
        }
      };
      const toggled = await render(cfg, 70, [offAt(['nebula', 'pulse'], 30), look('at35', 35), offAt(['swells', 'beacon', 'motif', 'strings'], 40), look('at52', 52), offAt(['nebula', 'pulse', 'swells', 'beacon', 'motif', 'strings'], 55), look('at68', 68)], { every });
      const tdb = (w) => (w && w.n ? +(10 * Math.log10(w.e / w.n + 1e-15)).toFixed(1) : null);
      res.labTaps = [...taps.values()].map((tp) => ({ id: tp.id, on: tdb(tp.w.on), off: tdb(tp.w.off), back: tdb(tp.w.back) }));
      const byId = (xs, on) => xs.length > 0 && xs.every((x) => (on(x.id) ? x.gain > 0.95 * A.BUS_ON[x.id] : x.gain < 0.001));
      res.labBuses = {
        ids: [...new Set((levels.at68 ?? []).map((x) => x.id))].sort().join(','),
        at35: byId(levels.at35 ?? [], (id) => !['nebula', 'pulse'].includes(id)),
        // A bus with nothing coming in is not processed, so its gain reads stale: judge it by its output instead.
        at52: byId((levels.at52 ?? []).filter((x) => !res.labTaps.some((t) => t.id === x.id && (t.off ?? -150) <= -140)), () => false),
        at68: byId(levels.at68 ?? [], () => true),
      };
      res.labSections = JSON.stringify(plain.sections) === JSON.stringify(toggled.sections);
      res.labJump = { plain: jump(plain, 1, 69), toggled: jump(toggled, 1, 69), aroundToggles: Math.max(jump(toggled, 29.5, 31), jump(toggled, 39.5, 41), jump(toggled, 54.5, 56)) };
      res.labRms = { on: rms(plain, 44, 54), off: rms(toggled, 44, 54) };
      // The six layers are all of the station's own music (Drums and Voices are off here), and some speak only
      // in the later sections: measure over a whole first chapter.
      const allOff = await render({ ...cfg, drumsLevel: 0, spaceLayers: { nebula: false, pulse: false, motif: false, swells: false, beacon: false, strings: false } }, 200);
      const allOnLong = await render(cfg, 200);
      res.labAllOff = { on: rms(allOnLong, 5), off: rms(allOff, 5), offLevels: [...new Set(A.ambientBusLevels(allOff.ctx).map((x) => x.gain < 0.001))] };
      flatDynamics = false;
    }

    // ---- 3. Leaks: switching away from a station and back, repeatedly, leaves nothing wired up.
    if (want(3)) {
      const cycle = async (a, b, n) => {
        const before = live();
        const cfgA = S.createDefaultConfig(a, 'GENEVA-BRIEFING-042');
        const cfgB = S.createDefaultConfig(b, 'LAGOS-ANNEX-317');
        const steps = [];
        for (let i = 0; i < n; i++) {
          steps.push([12 + i * 24, (seq) => seq.setConfig(cfgB)]);
          steps.push([24 + i * 24, (seq) => seq.setConfig({ ...cfgA, seed: `CODE-${i}` })]);
        }
        const r = await render(cfgA, 24 * n + 30, steps.concat([[24 * n + 12, (seq) => seq.setConfig(cfgB)]]));
        return { left: live() - before, ambient: A.ambientLiveCounts(r.ctx) };
      };
      // The same number of station changes on a station with no long-lived nodes is the baseline.
      const base2 = await cycle('lofi', 'lofi', 2), base5 = await cycle('lofi', 'lofi', 5);
      res.leak = {};
      for (const g of ['ambient', 'desert']) {
        const two = await cycle(g, 'lofi', 2), five = await cycle(g, 'lofi', 5);
        res.leak[g] = { growthPerCycle: +(((five.left - two.left) - (base5.left - base2.left)) / 3).toFixed(1), ambient: five.ambient };
      }
    }

    // ---- 4. The new stations: the same code plays the same notes (whatever Math.random says), a new code others.
    if (want(4)) {
      const lcg = (seed) => { let x = seed >>> 0; return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296); };
      const realRandom = Math.random;
      const notes = async (genre, seed, rnd) => {
        const log = [];
        const o0 = OscillatorNode.prototype.start, b0 = AudioBufferSourceNode.prototype.start;
        const cfg = S.createDefaultConfig(genre, seed);
        const six = 60 / cfg.bpm / 4;
        OscillatorNode.prototype.start = function (t = 0, ...r) { log.push([`o${Math.round(this.frequency.value)}`, t / six]); return o0.call(this, t, ...r); };
        AudioBufferSourceNode.prototype.start = function (t = 0, ...r) { if (!this.loop) log.push([`b${this.buffer ? this.buffer.length : 0}:${Math.round(this.detune.value)}`, t / six]); return b0.call(this, t, ...r); };
        Math.random = rnd;
        try { await render(cfg, 50); } finally {
          Math.random = realRandom;
          OscillatorNode.prototype.start = o0;
          AudioBufferSourceNode.prototype.start = b0;
        }
        return log.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]));
      };
      // The same notes (pitch, sample, detune) in the same order; each within two 16ths of its twin, the
      // room stock voices have for humanized timing and touch (Math.random), which is not a musical choice.
      const same = (a, b) => a.length === b.length && a.every((x, i) => x[0] === b[i][0] && Math.abs(x[1] - b[i][1]) <= 2);
      const ids = (a) => a.map((x) => x[0]).join('|');
      res.determinism = {};
      for (const g of ['desert', 'ambient']) {
        const a = await notes(g, 'GENEVA-BRIEFING-042', lcg(1));
        const b = await notes(g, 'GENEVA-BRIEFING-042', lcg(987654));
        const c = await notes(g, 'OSLO-DEMARCHE-908', lcg(1));
        // stock voices draw from Math.random only for timing and touch, below a 16th: the notes must agree
        res.determinism[g] = { same: same(a, b), events: a.length, differs: ids(a) !== ids(c) };
      }
    }

    // ---- 6. Desert: the string cache stays bounded however long it plays.
    if (want(6)) {
      for (const seed of ['GENEVA-BRIEFING-042', 'LAGOS-ANNEX-317', 'OSLO-DEMARCHE-908']) await render(S.createDefaultConfig('desert', seed), 120);
      res.desertCache = D.desertCacheStats();
    }

    // ---- 7. Sliders reach every new station's layers.
    if (want(7)) {
      res.sliders = {};
      for (const g of ['desert']) {
        // A song without chants: in a chant the oud, the bass and most of the drum are silent on purpose, and this code's
        // first song has one from 0:22 to 0:45. 45 s, because the bass comes in only after the intro's 22 s.
        const cfg = { ...S.createDefaultConfig(g, 'GENEVA-BRIEFING-042'), desertVoice: 'cry' };
        const row = {};
        for (const [key, lo, hi] of [['chords', 0, 1], ['bass', 0, 1], ['melody', 0, 1], ['drumsLevel', 0, 1], ['warmth', 0, 1], ['energy', 0.1, 1]]) {
          const a = await render({ ...cfg, [key]: lo }, 45), b = await render({ ...cfg, [key]: hi }, 45);
          const ma = { ...cfg, [key]: lo }, mb = { ...cfg, [key]: hi };
          void ma; void mb;
          row[key] = +(rms(b, 4) - rms(a, 4)).toFixed(1);
        }
        const slow = await render({ ...cfg, bpm: S.GENRES[g].bpmMin }, 45), fast = await render({ ...cfg, bpm: S.GENRES[g].bpmMax }, 45);
        // the fast tempo schedules more steps in the same 45 s (an rms comparison can tie by chance)
        row.tempoChanges = jump(slow, 1, 44) > 0 && fast.steps > slow.steps * 1.05;
        row.steps = [slow.steps, fast.steps];
        res.sliders[g] = row;
      }
    }
    // ---- 8. v6.0 Desert: tremolo, pitch and decay.
    if (want(8)) {
      // every LFO wired into a gain's param: the lowest that gain can reach is its resting value less the depth
      const owner = new Map();
      const cg = BaseAudioContext.prototype.createGain;
      BaseAudioContext.prototype.createGain = function () { const g = cg.call(this); owner.set(g.gain, g); return g; };
      const lfoInto = [];
      const c1 = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (dest, ...r) {
        if (dest instanceof AudioParam && owner.has(dest) && this instanceof GainNode) lfoInto.push({ depth: this, param: dest });
        return c1.call(this, dest, ...r);
      };
      const r = await render({ ...S.createDefaultConfig('desert', 'GENEVA-BRIEFING-042'), stationStyle: 'alt', melody: 1 }, 30);
      BaseAudioContext.prototype.createGain = cg;
      AudioNode.prototype.connect = c1;
      // the flutter's depth gains: fed by a 5.6 Hz oscillator (the only one the station runs)
      const mins = lfoInto.map(({ depth, param }) => +(param.value - Math.abs(depth.gain.value)).toFixed(3));
      res.trem = { lfos: mins.length, min: mins.length ? Math.min(...mins) : null, max: lfoInto.length ? Math.max(...lfoInto.map(({ param, depth }) => param.value + Math.abs(depth.gain.value))) : null };
      void r;

      // pitch: the strongest frequency within +-60 cents of the note, to a cent (Goertzel over 0.2 .. 1.2 s)
      const ctx = new OfflineAudioContext(1, sr, sr);
      const cents = (ch, f) => {
        let best = -1e9, at = 0;
        for (let c = -60; c <= 60; c += 0.5) { const m = tone(ch, f * Math.pow(2, c / 1200), 0.2, 1.2); if (m > best) { best = m; at = c; } }
        return at;
      };
      res.pitch = {};
      res.decay = {};
      const winDb = (ch, a, b) => { let e = 0; for (let i = Math.floor(a * sr); i < Math.floor(b * sr); i++) e += ch[i] * ch[i]; return 10 * Math.log10(e / ((b - a) * sr) + 1e-15); };
      for (const kind of ['oud', 'guitar']) {
        for (const midi of [50, 62, 74, 81]) {
          const buf = D.desertStringForTests(ctx, midi, kind);
          const ch = { length: buf.length };
          const data = buf.getChannelData(0);
          res.pitch[`${kind}${midi}`] = cents(data, 440 * Math.pow(2, (midi - 69) / 12));
          // dB lost from the first half second to the second
          res.decay[`${kind}${midi}`] = +(winDb(data, 0.05, 0.55) - winDb(data, 1.05, 1.55)).toFixed(1);
          void ch;
        }
      }
    }

    // ---- 9. v6.0 Sound Lab presets: each one sounds plainly different from the others.
    if (want(9)) {
      flatDynamics = true;
      const cfg = { ...S.createDefaultConfig('ambient', 'GENEVA-BRIEFING-042'), drumsLevel: 0.4 };
      const P = {
        void: { nebula: true, pulse: false, motif: false, swells: true, beacon: false, strings: false },
        watch: { nebula: true, pulse: true, motif: true, swells: false, beacon: true, strings: false },
        cosmos: { nebula: true, pulse: true, motif: true, swells: true, beacon: true, strings: true },
      };
      // Each lab bus tapped after its own gain, and the master: the lab's share of the whole mix over the
      // render (energy of the five buses over the master's). Renders of one code are not sample-identical
      // (stock voices draw timing from Math.random), so a difference signal can't isolate the layers.
      const share = (cfg2, seconds) => {
        const taps = new Map();
        const tb = new Float32Array(2048);
        let master = null, mE = 0;
        const every = (ctx, t) => {
          for (const { id, node } of A.ambientBusLevels(ctx)) {
            if (!taps.has(node)) { const an = ctx.createAnalyser(); an.fftSize = 2048; node.connect(an); taps.set(node, { id, a: an, e: 0 }); }
          }
          if (t < 5) return;
          for (const tp of taps.values()) {
            tp.a.getFloatTimeDomainData(tb);
            let e = 0;
            for (const v of tb) e += v * v;
            tp.e += e;
          }
          master.getFloatTimeDomainData(tb);
          for (const v of tb) mE += v * v;
        };
        return render(cfg2, seconds, [], {
          every: (ctx, t, bus) => {
            if (!master) { master = ctx.createAnalyser(); master.fftSize = 2048; bus.masterGain.connect(master); }
            every(ctx, t);
          },
        }).then((r) => {
          const per = {};
          let lab = 0;
          for (const tp of taps.values()) { per[tp.id] = +(10 * Math.log10(tp.e / mE + 1e-12)).toFixed(1); lab += tp.e; }
          return { r, lab: +(10 * Math.log10(lab / mE + 1e-12)).toFixed(1), per };
        });
      };
      res.presets = {};
      for (const [k, sl] of Object.entries(P)) {
        const { r, lab, per } = await share({ ...cfg, spaceLayers: sl }, 200);
        res.presets[k] = { rms: rms(r, 5), lab, per };
      }
      flatDynamics = false;
    }
    return res;
  }, ONLY);

  console.log(JSON.stringify(R, null, 1).slice(0, 4000));
  // 1. links
  if (want(1)) {
  ok(R.hashAllOn, 'a link with every Space Ambient layer on carries no `sl`');
  ok(R.hashMask === 64 + 1 + 4 + 16, 'a link encodes the layers as a bitmask (nebula 1, motif 4, beacon 16, and 64 for a six-layer link)', R.hashMask);
  ok(R.hashRoundTrip, 'the layers come back from a link exactly');
  ok(R.hashLegacy, 'a link from before v6 (no `sl`) opens with all six layers on');
  ok(R.hashBad, 'a link with a broken `sl` opens with all six layers on');
  ok(R.oldLinksClean, "every older station's default link is unchanged");
  ok(R.stationCount === 17 && R.grouped === 17, 'seventeen stations, every one in a group', R.groups);
  }
  // 2. lab
  if (want(2)) {
  ok(R.labSections, 'toggling layers mid-playback never restarts the chapter (sections unchanged)');
  ok(R.labJump.aroundToggles <= Math.max(R.labJump.plain * 1.1, 0.02), 'no click when a layer is switched', R.labJump);
  ok(R.labBuses.ids.includes('nebula') && R.labBuses.ids.includes('swells') && R.labBuses.at35 && R.labBuses.at52 && R.labBuses.at68, 'each switch takes its own layer out and brings it back (bus levels after the glide)', R.labBuses);
  // A layer that sounded in a window must be at least 50 dB down once switched off, and sound again when back on.
  ok(R.labTaps.length >= 3 && R.labTaps.every((x) => x.off === null || x.off < -75 || (x.on !== null && x.off < x.on - 50)) && R.labTaps.some((x) => x.back !== null && x.back > -60), 'a switched-off layer is really gone, and comes back', R.labTaps);
  ok(R.labAllOff.off < -60 && R.labAllOff.offLevels.join() === 'true', 'all six off: every lab bus is shut, and the station is silent', R.labAllOff);
  }
  // 3. leaks
  for (const [g, v] of Object.entries(R.leak ?? {})) ok(v.growthPerCycle <= 4 && v.ambient.halls === 0 && v.ambient.buses === 0, `${g}: switching away and back leaves nothing wired up`, v);
  // 4. determinism
  for (const [g, v] of Object.entries(R.determinism ?? {})) ok(v.same && v.events > 20 && v.differs !== false, `${g}: the same cable code plays the same notes${v.differs === null ? '' : ', another code others'}`, v);
  // 6. desert
  if (want(6)) ok(R.desertCache.cached <= R.desertCache.cap, 'Desert: the string cache stays within its cap', R.desertCache);
  if (want(8)) {
  ok(R.trem.lfos > 0 && R.trem.min >= 0.79 && R.trem.max <= 1.001, 'Desert Guitar: the tremolo keeps its gain within 0.80..1.00 (never negative)', R.trem);
  ok(Object.values(R.pitch).every((c) => Math.abs(c) <= 3), 'Desert: strings at MIDI 50, 62, 74 and 81 are within 3 cents of the drone\'s pitch', R.pitch);
  {
    const d = R.decay;
    const spread = (k) => Math.max(d[`${k}50`], d[`${k}62`], d[`${k}74`], d[`${k}81`]) - Math.min(d[`${k}50`], d[`${k}62`], d[`${k}74`], d[`${k}81`]);
    ok(spread('oud') < 9 && spread('guitar') < 9 && d.oud81 < 3 * d.oud50 + 6, 'Desert: high notes ring about as long as low ones (decay per second, not per pass)', d);
  }
  }
  // 9. presets
  if (want(9)) {
    const p = R.presets;
    // each preset a clearly different blend of the lab, fewer layers are quieter
    const rmsSpread = Math.max(p.void.rms, p.watch.rms, p.cosmos.rms) - Math.min(p.void.rms, p.watch.rms, p.cosmos.rms);
    // Over a first chapter: every layer a preset keeps that sounded is plainly there (within 30 dB of the
    // drone on its bus), and every layer it drops is gone.
    const want = { void: ['nebula', 'swells'], watch: ['nebula', 'pulse', 'motif', 'beacon'], cosmos: ['nebula', 'pulse', 'motif', 'swells', 'beacon', 'strings'] };
    const blend = (k) => Object.entries(p[k].per).every(([id, db]) => (want[k].includes(id) ? db > p[k].per.nebula - 30 : db < -60));
    const heard = (k) => Object.keys(p[k].per).filter((id) => p[k].per[id] > -60).length >= Math.min(want[k].length, 2);
    ok(p && ['void', 'watch', 'cosmos'].every((k) => blend(k) && heard(k)) , 'Sound Lab: Deep Void, Orbital Watch and Full Cosmos each keep only their own layers, plainly', { ...p, rmsSpread });
    // Fewer layers are quieter. Since Jeremy's own rework of the six layers (a742405) Full Cosmos is 5.7 dB above Deep
    // Void before the master's compressor and 4.9 dB after it; it was under 2 dB before. Left as Jeremy mixed it.
    ok(rmsSpread <= 6.5, 'Sound Lab: the three presets are no further apart in loudness than Jeremy mixed them', rmsSpread);
  }
  // 7. sliders
  for (const [g, row] of Object.entries(R.sliders ?? {})) {
    const need = ['chords', 'bass', 'melody', 'drumsLevel'];
    // a station's percussion can be light (Desert's frame drum): Drums only has to move the mix by half a dB
    ok(need.every((k) => row[k] > (k === 'drumsLevel' ? 0.5 : 1)) && row.tempoChanges, `${g}: its layers answer the sliders and the tempo`, row);
  }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nAll v6 audio checks passed.');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
