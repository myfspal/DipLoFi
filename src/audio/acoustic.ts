import { bufferBytes, cacheCapBytes, renderRate } from './budget';
import { StationVoice as Voice, type NoiseBuffers } from './instruments';
import { SeededRng } from './prng';
import { midiToFreq } from './theory';

/**
 * Shared physical & modal acoustic instrument library (100% procedural, zero downloads).
 *
 * Extracted and expanded from Café Jazz's acoustic engine so every acoustic/organic station
 * (Lo-Fi Study, Felt Piano, Bossa Nova, Tropical House, Liquid DnB, Zen Garden, Downtempo,
 * Synthwave Midnight Sax, etc.) uses authentic modal bars, wood-body string resonators,
 * bowed string formants, shaped-bore winds, and bronze cymbals instead of raw v1 oscillators.
 */

type Ctx = BaseAudioContext;

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const jitter = (amt: number): number => 1 + (Math.random() - 0.5) * 2 * amt;

export function kBiquad(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.707, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  if (gain !== 0) f.gain.value = gain;
  try {
    (f.frequency as unknown as { automationRate: string }).automationRate = 'k-rate';
    (f.Q as unknown as { automationRate: string }).automationRate = 'k-rate';
  } catch {
    /* a-rate only */
  }
  return f;
}

/* =========================================================================
 * Per-context buffer & PeriodicWave caches
 * ========================================================================= */

/**
 * Most audio the rendered instrument buffers of one context may hold, in seconds (all mono
 * float32: 21 MB at 48 kHz). Guitars are rendered per note (2-3 s each), so a long session across
 * many stations would otherwise grow without limit. The least recently played buffer goes first;
 * a station's own kit and current chords are played constantly and stay. The largest single set
 * is Bossa on its nylon guitar with every layer up (about 95 s): it must fit whole, or that
 * station would keep rebuilding its own notes.
 */
export const ACOUSTIC_CACHE_SECONDS = 110;
/** The same ceiling in bytes (at 48 kHz), and at most 15 MB on a phone. Pitched instruments render at 32 kHz. */
const acousticCapBytes = (): number => cacheCapBytes(ACOUSTIC_CACHE_SECONDS * 48000 * 4);

interface BufCache { map: Map<string, AudioBuffer>; seconds: number; bytes: number; built: number; evicted: number }
const BUF_CACHE = new WeakMap<Ctx, BufCache>();
const WAVE_CACHE = new WeakMap<Ctx, Map<string, PeriodicWave>>();

function cachedBuf(ctx: Ctx, key: string, make: () => AudioBuffer): AudioBuffer {
  let c = BUF_CACHE.get(ctx);
  if (!c) {
    c = { map: new Map(), seconds: 0, bytes: 0, built: 0, evicted: 0 };
    BUF_CACHE.set(ctx, c);
  }
  let b = c.map.get(key);
  if (b) {
    // Most recently used last (a Map iterates in insertion order).
    c.map.delete(key);
    c.map.set(key, b);
    return b;
  }
  b = make();
  c.built++;
  c.map.set(key, b);
  c.seconds += b.duration * b.numberOfChannels;
  c.bytes += bufferBytes(b);
  const cap = acousticCapBytes();
  for (const [k, old] of c.map) {
    if (c.bytes <= cap) break;
    if (k === key) continue;
    c.map.delete(k);
    c.evicted++;
    c.seconds -= old.duration * old.numberOfChannels;
    c.bytes -= bufferBytes(old);
  }
  return b;
}

/** Seconds of audio and number of buffers the instrument cache of this context holds, and how many were built and dropped (for tests). */
export function acousticCacheStats(ctx: Ctx): { seconds: number; buffers: number; built: number; evicted: number } {
  const c = BUF_CACHE.get(ctx);
  return { seconds: c?.seconds ?? 0, buffers: c?.map.size ?? 0, built: c?.built ?? 0, evicted: c?.evicted ?? 0 };
}

function cachedWave(ctx: Ctx, key: string, make: () => PeriodicWave): PeriodicWave {
  let m = WAVE_CACHE.get(ctx);
  if (!m) {
    m = new Map();
    WAVE_CACHE.set(ctx, m);
  }
  let w = m.get(key);
  if (!w) {
    w = make();
    m.set(key, w);
  }
  return w;
}

/* =========================================================================
 * Offline buffer synthesis helpers
 * ========================================================================= */

export function noiseGen(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

/** Exponentially decaying sine mode via complex rotation (no Math.sin per sample). */
export function addMode(out: Float32Array, sr: number, freq: number, amp: number, tau: number, phase = 0, from = 0): void {
  if (freq >= sr * 0.45 || freq <= 0 || amp === 0) return;
  const w = (2 * Math.PI * freq) / sr;
  const r = Math.exp(-1 / (tau * sr));
  const cr = Math.cos(w) * r;
  const sn = Math.sin(w) * r;
  let re = amp * Math.sin(phase);
  let im = amp * Math.cos(phase);
  const n = Math.min(out.length, from + Math.ceil(tau * sr * 7));
  for (let i = from; i < n; i++) {
    const nre = re * cr - im * sn;
    im = re * sn + im * cr;
    re = nre;
    out[i] += re;
  }
}

/** Normalised RBJ biquad coefficients [b0, b1, b2, a1, a2]. */
function biquadCoeffs(sr: number, type: 'lp' | 'hp' | 'bp' | 'peak', f: number, q: number, gainDb: number): [number, number, number, number, number] {
  const w0 = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr;
  const cw = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === 'lp') [b0, b1, b2, a0, a1, a2] = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + alpha, -2 * cw, 1 - alpha];
  else if (type === 'hp') [b0, b1, b2, a0, a1, a2] = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + alpha, -2 * cw, 1 - alpha];
  else if (type === 'bp') [b0, b1, b2, a0, a1, a2] = [alpha, 0, -alpha, 1 + alpha, -2 * cw, 1 - alpha];
  else {
    const A = Math.pow(10, gainDb / 40);
    [b0, b1, b2, a0, a1, a2] = [1 + alpha * A, -2 * cw, 1 - alpha * A, 1 + alpha / A, -2 * cw, 1 - alpha / A];
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/** Second-order RBJ biquad applied in place to a Float32Array. */
export function filterInPlace(x: Float32Array, sr: number, type: 'lp' | 'hp' | 'bp' | 'peak', f: number, q: number, gainDb = 0): void {
  const [b0, b1, b2, a1, a2] = biquadCoeffs(sr, type, f, q, gainDb);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    x[i] = y0;
  }
}

/**
 * `filterInPlace` for long buffers built in the background (src/audio/slices.ts): the same
 * arithmetic, sample for sample, yielding every `chunk` samples.
 */
export function* filterInPlaceSliced(
  x: Float32Array, sr: number, type: 'lp' | 'hp' | 'bp' | 'peak', f: number, q: number, gainDb = 0, chunk = 32768
): Generator<void, void, void> {
  const [b0, b1, b2, a1, a2] = biquadCoeffs(sr, type, f, q, gainDb);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let from = 0; from < x.length; from += chunk) {
    const to = Math.min(x.length, from + chunk);
    for (let i = from; i < to; i++) {
      const x0 = x[i];
      const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      x[i] = y0;
    }
    yield;
  }
}

function peakOf(out: Float32Array, upTo = out.length): number {
  let peak = 1e-9;
  for (let i = 0; i < Math.min(upTo, out.length); i++) peak = Math.max(peak, Math.abs(out[i]));
  return peak;
}

function scale(out: Float32Array, k: number): void {
  for (let i = 0; i < out.length; i++) out[i] *= k;
}

function edges(out: Float32Array, sr: number, sec: number, tail = 0.05): void {
  const a = Math.max(1, Math.floor(sr * sec));
  for (let i = 0; i < Math.min(a, out.length); i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  const z = Math.floor(sr * tail);
  for (let i = Math.max(0, out.length - z); i < out.length; i++) out[i] *= (out.length - i) / z;
}

/* =========================================================================
 * 1. PHYSICAL UPRIGHT BASS (gut-and-steel, 5 wood body modes, finger thump)
 * ========================================================================= */

function uprightBuffer(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  // Quantise to every 2 semitones to keep memory compact across long sessions.
  const base = Math.round(midi / 2) * 2;
  const buffer = cachedBuf(ctx, `ac:upright:${base}`, () => {
    const sr = renderRate(ctx);
    const f0 = midiToFreq(base);
    const len = Math.floor(sr * 2.2);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const tau0 = 0.98 * Math.pow(55 / f0, 0.2);
    const pluckAt = 0.23;
    for (let k = 1; k <= 14 && k * f0 < 2400; k++) {
      const amp = (Math.abs(Math.sin(Math.PI * k * pluckAt)) / Math.pow(k, 1.0)) * (k === 1 ? 1.12 : 1);
      const fk = k * f0 * Math.sqrt(1 + 0.0002 * k * k);
      const tau = tau0 / (1 + 0.7 * (k - 1));
      addMode(out, sr, fk, amp * 0.8, tau, k === 1 ? 0 : k * 2.39);
      if (k >= 2) addMode(out, sr, fk, amp * 0.35, tau * 0.14, k * 1.3);
    }
    // Wood plate and air cavity modes.
    for (const [bf, ba, bt] of [[98, 0.11, 0.13], [142, 0.085, 0.1], [215, 0.06, 0.07], [300, 0.04, 0.05], [420, 0.025, 0.04]] as const) {
      addMode(out, sr, bf, ba, bt, bf * 0.01);
    }
    const rnd = noiseGen(base * 131 + 17);
    const thump = new Float32Array(Math.floor(sr * 0.04));
    for (let i = 0; i < thump.length; i++) thump[i] = rnd() * Math.sin((Math.PI * i) / thump.length) * (1 - i / thump.length);
    const skin = new Float32Array(thump);
    filterInPlace(thump, sr, 'lp', 260, 0.7);
    filterInPlace(skin, sr, 'bp', 1100, 0.8);
    for (let i = 0; i < thump.length; i++) out[i] += thump[i] * 2.35 + skin[i] * 0.05;
    edges(out, sr, 0.0025, 0.1);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.3)));
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

export function playAcousticUpright(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, glideFrom?: number
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = uprightBuffer(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  if (glideFrom !== undefined && glideFrom !== midi) {
    const semi = clamp(glideFrom - midi, -5, 5);
    src.playbackRate.setValueAtTime(rate * Math.pow(2, semi / 12), time);
    src.playbackRate.setTargetAtTime(rate, time + 0.014, 0.032);
  } else {
    src.playbackRate.setValueAtTime(rate * 1.006, time);
    src.playbackRate.setTargetAtTime(rate, time, 0.022);
  }
  const lp = kBiquad(ctx, 'lowpass', 760 + vel * 1050, 0.55);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(1.32 * vel * jitter(0.05), time);
  amp.gain.setTargetAtTime(0.0001, time + Math.max(0.06, dur), 0.055);
  src.connect(lp).connect(amp).connect(v.to(out));
  src.start(time);
  src.stop(time + Math.min(dur + 0.36, buffer.duration / rate - 0.01));
}

/* =========================================================================
 * 2. MODAL VIBRAPHONE, ROSEWOOD MARIMBA & TRINIDAD STEELPAN
 * ========================================================================= */

function vibeBuf(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cachedBuf(ctx, `ac:vibe:${base}`, () => {
    const sr = renderRate(ctx);
    const f = midiToFreq(base);
    const tau1 = clamp(2.5 * Math.pow(262 / f, 0.4), 1.1, 3.4);
    const len = Math.floor(sr * Math.min(4.6, tau1 * 1.6));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    addMode(out, sr, f, 1.0, tau1);
    addMode(out, sr, f, -0.4, 0.018); // resonator bloom
    addMode(out, sr, f * 3.99, 0.11, clamp(0.5 * Math.pow(262 / f, 0.3), 0.15, 0.65));
    addMode(out, sr, f * 9.92, 0.016, 0.048);
    const rnd = noiseGen(base + 11);
    const tap = new Float32Array(Math.floor(sr * 0.008));
    for (let i = 0; i < tap.length; i++) tap[i] = rnd() * Math.sin((Math.PI * i) / tap.length);
    filterInPlace(tap, sr, 'lp', 1800, 0.6);
    for (let i = 0; i < tap.length; i++) out[i] += tap[i] * 0.38;
    edges(out, sr, 0.0008, 0.18);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

export function playAcousticVibe(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0, tremDepth = 0.16
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = vibeBuf(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = kBiquad(ctx, 'lowpass', 2400 + vel * 2600, 0.55);
  const amp = ctx.createGain();
  const end = Math.min(time + Math.max(0.25, dur) + 0.18, time + buffer.duration / rate - 0.02);
  amp.gain.setValueAtTime(0.36 * vel * jitter(0.04), time);
  amp.gain.setTargetAtTime(0.0001, end, 0.08);
  const dest = v.to(out, pan);
  if (tremDepth > 0.02) {
    const trem = ctx.createGain();
    trem.gain.value = 1 - tremDepth * 0.5;
    const lfo = v.src(ctx.createOscillator());
    lfo.frequency.value = 4.9;
    const lg = ctx.createGain();
    lg.gain.value = tremDepth * 0.5;
    lfo.connect(lg).connect(trem.gain);
    src.connect(lp).connect(amp).connect(trem).connect(dest);
    lfo.start(time);
    lfo.stop(end + 0.35);
  } else {
    src.connect(lp).connect(amp).connect(dest);
  }
  src.start(time);
  src.stop(end + 0.35);
}

/** Rosewood marimba bar: hollow fundamental, tuned 4× overtone that dies quickly, soft yarn mallet thud. */
function marimbaBuf(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cachedBuf(ctx, `ac:marimba:${base}`, () => {
    const sr = renderRate(ctx);
    const f = midiToFreq(base);
    const tau1 = clamp(0.42 * Math.pow(330 / f, 0.42), 0.16, 0.65);
    const len = Math.floor(sr * Math.min(1.5, tau1 * 3.2));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    // Fundamental + slight resonator bloom
    addMode(out, sr, f, 1.0, tau1);
    addMode(out, sr, f, -0.32, 0.009);
    // Rosewood bar overtones: tuned near 4x and 10x (the 1 : 4 : 10 of a marimba bar), the upper one a short knock
    addMode(out, sr, f * 3.98, 0.28, tau1 * 0.22, 0.7);
    addMode(out, sr, f * 9.9, 0.075, 0.02, 1.9);
    // Yarn-wrapped mallet knock
    const rnd = noiseGen(base * 41 + 3);
    const tap = new Float32Array(Math.floor(sr * 0.012));
    for (let i = 0; i < tap.length; i++) tap[i] = rnd() * Math.sin((Math.PI * i) / tap.length) * Math.exp(-i / (sr * 0.0035));
    filterInPlace(tap, sr, 'bp', Math.min(2800, f * 2.6 + 650), 1.1);
    for (let i = 0; i < tap.length; i++) out[i] += tap[i] * 0.65;
    filterInPlace(out, sr, 'peak', Math.min(1400, f * 1.1), 1.4, 2.5);
    edges(out, sr, 0.001, 0.06);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

export function playAcousticMarimba(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = marimbaBuf(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate * jitter(0.004);
  // A harder mallet rings the overtones out brightly for a moment; then they die and the bar sings
  // its warm fundamental (soft strokes stay round from the start).
  const v1 = Math.min(1.2, vel);
  const lp = kBiquad(ctx, 'lowpass', 1800 + v1 * 4200, 0.55);
  lp.frequency.setValueAtTime(1800 + v1 * 4200, time);
  lp.frequency.setTargetAtTime(1500 + v1 * 1300, time + 0.01, 0.12);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.46 * vel, time);
  const end = Math.min(time + Math.max(0.18, dur) + 0.14, time + buffer.duration / rate - 0.01);
  amp.gain.setTargetAtTime(0.0001, end, 0.05);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(end + 0.2);
}

/** Trinidad steelpan: hammered steel harmonic stack (1×, 2×, 3×, 4×) + shimmering pan halo + soft rubber mallet. */
function steelpanBuf(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cachedBuf(ctx, `ac:steelpan:${base}`, () => {
    const sr = renderRate(ctx);
    const f = midiToFreq(base);
    const tau1 = clamp(0.85 * Math.pow(440 / f, 0.35), 0.45, 1.35);
    const len = Math.floor(sr * Math.min(2.2, tau1 * 2.4));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    // Steelpan notes are tuned to harmonic 1×, 2×, 3× with slight metallic beat & coupled shimmer.
    addMode(out, sr, f, 1.0, tau1, 0);
    addMode(out, sr, f * 1.003, 0.22, tau1 * 0.85, 1.2); // gentle metallic shimmer
    addMode(out, sr, f * 2.002, 0.52, tau1 * 0.55, 0.5);
    addMode(out, sr, f * 3.01, 0.24, tau1 * 0.32, 1.8);
    addMode(out, sr, f * 4.04, 0.11, tau1 * 0.18, 2.4);
    addMode(out, sr, f * 5.28, 0.055, 0.09, 0.9);
    // Rubber-tip pan stick ping
    const rnd = noiseGen(base * 67 + 9);
    const tap = new Float32Array(Math.floor(sr * 0.01));
    for (let i = 0; i < tap.length; i++) tap[i] = rnd() * Math.exp(-i / (sr * 0.0025));
    // (The stick's ping stays under 3 kHz: bright, never a sting.)
    filterInPlace(tap, sr, 'bp', Math.min(3000, f * 3.5), 1.4);
    for (let i = 0; i < tap.length; i++) out[i] += tap[i] * 0.35;
    filterInPlace(out, sr, 'lp', 5600, 0.65);
    edges(out, sr, 0.0012, 0.09);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

export function playAcousticSteelpan(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = steelpanBuf(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate * jitter(0.003);
  // Velocity opens the pan's upper harmonics at the strike; they settle as the note rings.
  const v1 = Math.min(1.2, vel);
  const lp = kBiquad(ctx, 'lowpass', 2600 + v1 * 3200, 0.6);
  lp.frequency.setValueAtTime(2600 + v1 * 3200, time);
  lp.frequency.setTargetAtTime(2000 + v1 * 1600, time + 0.015, 0.2);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.36 * vel, time);
  const end = Math.min(time + Math.max(0.2, dur) + 0.15, time + buffer.duration / rate - 0.01);
  amp.gain.setTargetAtTime(0.0001, end, 0.06);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(end + 0.25);
}

/* =========================================================================
 * 3. ACOUSTIC GUITARS (Wood-body Nylon, Dreadnought Steel, Hollow Archtop)
 * ========================================================================= */

/** Classical nylon guitar: Karplus-Strong string coupled to 3 wood-box body modes + finger flesh pluck. */
function nylonBodyBuf(ctx: Ctx, midi: number): AudioBuffer {
  return cachedBuf(ctx, `ac:nylon:${midi}`, () => {
    const sr = renderRate(ctx);
    const f = midiToFreq(midi);
    const period = sr / f;
    const blend = 0.52;
    let n = Math.floor(period - blend);
    let frac = period - blend - n;
    if (frac < 0.12) { n -= 1; frac += 1; }
    n = Math.max(2, n);
    const c = (1 - frac) / (1 + frac);
    const g = Math.pow(10, -3 / (f * 2.8));
    const len = Math.floor(sr * 2.2);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);

    const rnd = noiseGen(midi * 211 + 5);
    const line = new Float32Array(n);
    let lp = 0;
    let mean = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.38 * (rnd() - lp);
      line[i] = lp;
      mean += lp;
    }
    mean /= n;
    for (let i = 0; i < n; i++) line[i] -= mean;

    let idx = 0, prev = 0, apX = 0, apY = 0;
    for (let i = 0; i < len; i++) {
      const x = line[idx];
      const filtered = g * ((1 - blend) * x + blend * prev);
      prev = x;
      const ap = c * filtered + apX - c * apY;
      apX = filtered; apY = ap;
      line[idx] = ap;
      out[i] = x;
      if (++idx >= n) idx = 0;
    }

    // Classical cedar/spruce body resonance (Helmholtz air 102 Hz + top plate 210 Hz + bridge 460 Hz)
    filterInPlace(out, sr, 'peak', 102, 2.6, 4.2);
    filterInPlace(out, sr, 'peak', 212, 2.2, 3.8);
    filterInPlace(out, sr, 'peak', 465, 1.8, 2.4);
    filterInPlace(out, sr, 'lp', 4200, 0.65);

    // Subtle fingertip / nail brush transient
    const flesh = new Float32Array(Math.floor(sr * 0.01));
    for (let i = 0; i < flesh.length; i++) flesh[i] = rnd() * Math.exp(-i / (sr * 0.0028));
    filterInPlace(flesh, sr, 'bp', 1450, 1.0);
    for (let i = 0; i < flesh.length; i++) out[i] += flesh[i] * 0.14;

    edges(out, sr, 0.0014, 0.14);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.25)));
    return buf;
  });
}

export function playNylonBody(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0, damp = false
): void {
  const v = new Voice(ctx);
  const buf = nylonBodyBuf(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.003);
  const lp = kBiquad(ctx, 'lowpass', damp ? 2100 : 2800 + vel * 2400, 0.55);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.46 * vel, time);
  const hold = damp ? Math.min(dur, 0.16) : Math.max(0.08, dur);
  amp.gain.setTargetAtTime(0.0001, time + hold, damp ? 0.032 : 0.09);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + Math.min(hold + (damp ? 0.16 : 0.45), buf.duration));
}

/** Which part of the hand plucks a nylon string (V4-21). */
export type NylonPluck = 'thumb' | 'finger';

/**
 * Bossa Nova's nylon string, dry (V4-21): the body comes from one nylon body IR on the station's
 * bus (stations/bossa.ts). The thumb is round and dark (flesh only, a smooth excitation, the loop
 * losing its highs sooner); the fingers are a little brighter and crisper (a touch of nail) and are
 * damped sooner.
 */
function nylonDryBuf(ctx: Ctx, midi: number, pluck: NylonPluck): AudioBuffer {
  return cachedBuf(ctx, `ac:nylondry:${pluck}:${midi}`, () => {
    const sr = renderRate(ctx);
    const thumb = pluck === 'thumb';
    const f = midiToFreq(midi);
    const period = sr / f;
    const blend = thumb ? 0.56 : 0.49;
    let n = Math.floor(period - blend);
    let frac = period - blend - n;
    if (frac < 0.12) { n -= 1; frac += 1; }
    n = Math.max(2, n);
    const c = (1 - frac) / (1 + frac);
    const g = Math.pow(10, -3 / (f * (thumb ? 3.0 : 2.5)));
    const len = Math.floor(sr * (thumb ? 2.2 : 1.8));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const rnd = noiseGen(midi * 211 + (thumb ? 5 : 9));
    const line = new Float32Array(n);
    let lp = 0;
    let mean = 0;
    const smooth = thumb ? 0.22 : 0.46;
    for (let i = 0; i < n; i++) {
      lp += smooth * (rnd() - lp);
      line[i] = lp;
      mean += lp;
    }
    mean /= n;
    for (let i = 0; i < n; i++) line[i] -= mean;
    let idx = 0, prev = 0, apX = 0, apY = 0;
    for (let i = 0; i < len; i++) {
      const x = line[idx];
      const filtered = g * ((1 - blend) * x + blend * prev);
      prev = x;
      const ap = c * filtered + apX - c * apY;
      apX = filtered; apY = ap;
      line[idx] = ap;
      out[i] = x;
      if (++idx >= n) idx = 0;
    }
    filterInPlace(out, sr, 'hp', 55, 0.7);
    filterInPlace(out, sr, 'lp', thumb ? 3000 : 5200, 0.65);
    // The flesh of the thumb, or the fingertip with a little nail.
    const flesh = new Float32Array(Math.floor(sr * 0.012));
    for (let i = 0; i < flesh.length; i++) flesh[i] = rnd() * Math.exp(-i / (sr * (thumb ? 0.0034 : 0.0022)));
    filterInPlace(flesh, sr, 'bp', thumb ? 760 : 1500, 1.0);
    for (let i = 0; i < flesh.length; i++) out[i] += flesh[i] * (thumb ? 0.12 : 0.09);
    if (!thumb) {
      const nail = new Float32Array(Math.floor(sr * 0.004));
      for (let i = 0; i < nail.length; i++) nail[i] = rnd() * Math.exp(-i / (sr * 0.0009));
      filterInPlace(nail, sr, 'bp', 2600, 1.3);
      for (let i = 0; i < nail.length; i++) out[i] += nail[i] * 0.05;
    }
    edges(out, sr, thumb ? 0.0026 : 0.0012, 0.14);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.25)));
    return buf;
  });
}

/** One dry nylon note, by thumb or fingers (stations/bossa.ts adds the body). */
export function playNylonString(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0, damp = false, pluck: NylonPluck = 'finger'
): void {
  const v = new Voice(ctx);
  const thumb = pluck === 'thumb';
  const buf = nylonDryBuf(ctx, midi, pluck);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.003);
  const cut = thumb ? (damp ? 1300 : 1600) + vel * 1100 : (damp ? 2400 : 2900) + vel * 2600;
  const lp = kBiquad(ctx, 'lowpass', cut, 0.55);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.46 * vel, time);
  const hold = damp ? Math.min(dur, thumb ? 0.22 : 0.16) : Math.max(0.08, dur);
  amp.gain.setTargetAtTime(0.0001, time + hold, damp ? (thumb ? 0.05 : 0.03) : 0.09);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + Math.min(hold + (damp ? 0.2 : 0.45), buf.duration));
}

/**
 * Lo-Fi Study's nylon guitar, for chords on worn tape (stations/lofi.ts pitches and filters it).
 * Additive, not Karplus-Strong: a noise-excited string leaves the balance of its overtones to chance,
 * and up in the keys' register they came out louder than the notes, thin and bright like a harpsichord.
 * Here the fundamental always leads. The flesh of the thumb plucks over the soundhole, the overtones
 * fall away fast and die first, and the wooden body blooms under the start of each note.
 */
export function lofiNylonNote(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cachedBuf(ctx, `ac:nylonlofi:${base}`, () => {
    const sr = renderRate(ctx);
    const f0 = midiToFreq(base);
    const len = Math.floor(sr * 2.6);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const pluckAt = 0.29;
    const tau0 = clamp(1.15 * Math.pow(220 / f0, 0.4), 0.6, 1.4);
    for (let k = 1; k <= 12 && k * f0 < 3600; k++) {
      const fk = k * f0 * Math.sqrt(1 + 0.00004 * k * k);
      const amp = (0.08 + Math.abs(Math.sin(Math.PI * k * pluckAt))) / Math.pow(k, 1.6);
      const tau = tau0 / (1 + 0.6 * Math.pow(k - 1, 1.15));
      // Two polarisations of the string: most of the energy goes early, the rest sings on.
      addMode(out, sr, fk, amp * 0.6, tau * 0.38, k * 2.1);
      addMode(out, sr, fk * 1.0004, amp * 0.55, tau, k * 2.1);
    }
    for (const [bf, ba, bt] of [[104, 0.09, 0.09], [208, 0.1, 0.07], [392, 0.05, 0.045]] as const) {
      addMode(out, sr, bf, ba, bt, bf * 0.02);
    }
    const rnd = noiseGen(base * 193 + 29);
    const flesh = new Float32Array(Math.floor(sr * 0.018));
    for (let i = 0; i < flesh.length; i++) flesh[i] = rnd() * Math.sin((Math.PI * i) / flesh.length) * Math.exp(-i / (sr * 0.005));
    filterInPlace(flesh, sr, 'bp', 620, 0.8);
    for (let i = 0; i < flesh.length; i++) out[i] += flesh[i] * 0.3;
    edges(out, sr, 0.004, 0.3);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.25)));
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/** Steel-string dreadnought acoustic guitar for crisp Tropical House & breakdown strums. */
function steelGuitarBuf(ctx: Ctx, midi: number): AudioBuffer {
  return cachedBuf(ctx, `ac:steel:${midi}`, () => {
    const sr = renderRate(ctx);
    const f = midiToFreq(midi);
    const period = sr / f;
    const blend = 0.36;
    let n = Math.floor(period - blend);
    let frac = period - blend - n;
    if (frac < 0.12) { n -= 1; frac += 1; }
    n = Math.max(2, n);
    const c = (1 - frac) / (1 + frac);
    const g = Math.pow(10, -3 / (f * 3.6));
    const len = Math.floor(sr * 2.3);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);

    const rnd = noiseGen(midi * 317 + 19);
    const line = new Float32Array(n);
    let lp = 0;
    let mean = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.66 * (rnd() - lp);
      line[i] = lp;
      mean += lp;
    }
    mean /= n;
    for (let i = 0; i < n; i++) line[i] -= mean;

    let idx = 0, prev = 0, apX = 0, apY = 0;
    for (let i = 0; i < len; i++) {
      const x = line[idx];
      const filtered = g * ((1 - blend) * x + blend * prev);
      prev = x;
      const ap = c * filtered + apX - c * apY;
      apX = filtered; apY = ap;
      line[idx] = ap;
      out[i] = x;
      if (++idx >= n) idx = 0;
    }
    filterInPlace(out, sr, 'peak', 108, 2.4, 3.2);
    filterInPlace(out, sr, 'peak', 220, 2.0, 3.0);
    filterInPlace(out, sr, 'peak', 920, 1.5, 2.2);
    filterInPlace(out, sr, 'peak', 2800, 1.2, 2.0);
    filterInPlace(out, sr, 'lp', 7600, 0.65);

    const pick = new Float32Array(Math.floor(sr * 0.007));
    for (let i = 0; i < pick.length; i++) pick[i] = rnd() * Math.exp(-i / (sr * 0.0018));
    filterInPlace(pick, sr, 'bp', 3100, 1.1);
    for (let i = 0; i < pick.length; i++) out[i] += pick[i] * 0.22;

    edges(out, sr, 0.001, 0.14);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.22)));
    return buf;
  });
}

export function playAcousticGuitar(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0, damp = false
): void {
  const v = new Voice(ctx);
  const buf = steelGuitarBuf(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.003);
  const lp = kBiquad(ctx, 'lowpass', damp ? 2800 : 4200 + vel * 3000, 0.55);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.42 * vel, time);
  const hold = damp ? Math.min(dur, 0.14) : Math.max(0.1, dur);
  amp.gain.setTargetAtTime(0.0001, time + hold, damp ? 0.028 : 0.1);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + Math.min(hold + (damp ? 0.15 : 0.45), buf.duration));
}

/** Flatwound hollow-body archtop jazz guitar (warm neck pickup + carved top resonance). */
function archtopBuf(ctx: Ctx, midi: number): AudioBuffer {
  return cachedBuf(ctx, `ac:archtop:${midi}`, () => {
    const sr = renderRate(ctx);
    const f0 = midiToFreq(midi);
    const len = Math.floor(sr * clamp(2.1 * Math.pow(196 / f0, 0.3), 1.2, 2.5));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const pickAt = 0.27;
    const tau0 = clamp(1.6 * Math.pow(196 / f0, 0.35), 0.7, 2.2);
    for (let k = 1; k <= 18 && k * f0 < 4200; k++) {
      const fk = k * f0 * Math.sqrt(1 + 0.00006 * k * k);
      const amp = (0.15 + Math.abs(Math.sin(Math.PI * k * pickAt))) / Math.pow(k, 1.05);
      const tau = tau0 / (1 + 0.85 * Math.pow(k - 1, 1.2));
      addMode(out, sr, fk, amp, tau, k * 2.7);
    }
    for (const [bf, ba, bt] of [[108, 0.08, 0.08], [205, 0.07, 0.06], [395, 0.05, 0.05], [740, 0.04, 0.03]] as const) {
      addMode(out, sr, bf, ba, bt, bf * 0.02);
    }
    const rnd = noiseGen(midi * 23 + 7);
    const tick = new Float32Array(Math.floor(sr * 0.008));
    for (let i = 0; i < tick.length; i++) tick[i] = rnd() * Math.exp(-i / (sr * 0.0015));
    filterInPlace(tick, sr, 'bp', 1800, 0.9);
    for (let i = 0; i < tick.length; i++) out[i] += tick[i] * 0.18;
    filterInPlace(out, sr, 'lp', 3800, 0.6);
    filterInPlace(out, sr, 'peak', 700, 0.8, 2.5);
    edges(out, sr, 0.0015, 0.15);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.2)));
    return buf;
  });
}

export function playArchtopGuitar(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0, octave = false
): void {
  const v = new Voice(ctx);
  const lvl = 0.48 * (0.25 + 0.75 * clamp(vel, 0, 1));
  const lp = kBiquad(ctx, 'lowpass', 1800 + vel * 2400, 0.5);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(lvl, time);
  amp.gain.setTargetAtTime(0.0001, time + Math.max(0.06, dur), 0.045);
  for (const m of octave ? [midi, midi - 12] : [midi]) {
    const buf = archtopBuf(ctx, m);
    const src = v.src(ctx.createBufferSource());
    src.buffer = buf;
    src.connect(lp);
    const t = m === midi ? time : Math.max(0, time - 0.004);
    src.start(t);
    src.stop(Math.min(time + dur + 0.35, t + buf.duration));
  }
  lp.connect(amp).connect(v.to(out, pan));
}

/* =========================================================================
 * 4. BOWED ACOUSTIC STRING SECTION (Replaces sawsq 'strings' pad!)
 * ========================================================================= */

/** Bowed-string Helmholtz wave with wood-body spectral shaping baked into harmonics (zero square wave). */
function bowedWave(ctx: Ctx): PeriodicWave {
  return cachedWave(ctx, 'ac:bowed', () => {
    const K = 28;
    const real = new Float32Array(K + 1);
    const imag = new Float32Array(K + 1);
    let power = 0;
    for (let k = 1; k <= K; k++) {
      // Softened Helmholtz bow spectrum: rich warm lows, gentle 1/k^1.22 rolloff, dipped even-high harshness
      const a = Math.pow(k, -1.22) * (1 - 0.16 * Math.sin(k * 0.9)) * Math.exp(-k / 19);
      const ph = k * k * 0.41;
      real[k] = a * Math.cos(ph);
      imag[k] = a * Math.sin(ph);
      power += (a * a) / 2;
    }
    const norm = 0.5 / Math.sqrt(power);
    for (let k = 1; k <= K; k++) {
      real[k] *= norm;
      imag[k] *= norm;
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  });
}

/**
 * Chamber string ensemble (cello + violas + violins):
 * Wood-body formant resonators (260 / 520 / 1180 / 2450 Hz), soft bow-rosin onset,
 * independent gentle vibrato, and natural orchestral stereo seating.
 */
export function playBowedStrings(
  ctx: Ctx, out: AudioNode, voicing: number[], time: number, duration: number, velocity: number,
  opts: { attack?: number; release?: number; brightness?: number } = {}
): void {
  if (!voicing.length) return;
  const v = new Voice(ctx);
  const attack = Math.min(opts.attack ?? 1.1, duration * 0.6);
  const release = opts.release ?? 1.1;
  const bright = clamp(opts.brightness ?? 0.45, 0.1, 1);
  const stop = time + duration + release + 0.5;
  const wave = bowedWave(ctx);

  // Shared wood-body acoustic filter chain (Helmholtz air + spruce plate + bridge hill + velvet lowpass)
  const air = kBiquad(ctx, 'peaking', 260, 2.0, 3.0);
  const plate = kBiquad(ctx, 'peaking', 520, 1.8, 2.6);
  const bridge = kBiquad(ctx, 'peaking', 1180, 1.5, 1.8);
  const lp = kBiquad(ctx, 'lowpass', 1200 + bright * 2800, 0.65);
  lp.frequency.setValueAtTime(950 + bright * 1400, time);
  lp.frequency.exponentialRampToValueAtTime(1600 + bright * 2800, time + Math.min(duration * 0.55, 1.6));
  lp.frequency.exponentialRampToValueAtTime(1000 + bright * 1400, time + duration + release * 0.6);

  const amp = ctx.createGain();
  const peak = (0.34 / Math.sqrt(voicing.length)) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + attack);
  amp.gain.setTargetAtTime(0.0001, time + duration, release / 3);

  // Two gentle independent vibrato LFOs so the section breathes like multiple players
  const vibA = v.src(ctx.createOscillator());
  vibA.frequency.value = 5.05 + Math.random() * 0.35;
  const vibB = v.src(ctx.createOscillator());
  vibB.frequency.value = 5.45 + Math.random() * 0.35;
  const vibGainA = ctx.createGain();
  const vibGainB = ctx.createGain();
  vibGainA.gain.setValueAtTime(0, time);
  vibGainA.gain.linearRampToValueAtTime(7.5, time + Math.min(1.1, attack + 0.4));
  vibGainB.gain.setValueAtTime(0, time);
  vibGainB.gain.linearRampToValueAtTime(8.5, time + Math.min(1.2, attack + 0.5));
  vibA.connect(vibGainA);
  vibB.connect(vibGainB);
  vibA.start(time); vibA.stop(stop);
  vibB.start(time); vibB.stop(stop);

  const sorted = [...voicing].sort((a, b) => a - b);
  sorted.forEach((midi, idx) => {
    const f0 = midiToFreq(midi);
    // Double each chair with a softly detuned stand partner
    const panVal = sorted.length <= 1 ? 0 : ((idx / (sorted.length - 1)) * 2 - 1) * 0.42;
    const chairPan = ctx.createStereoPanner();
    chairPan.pan.value = panVal;
    chairPan.connect(air);
    for (let p = 0; p < 2; p++) {
      const o = v.src(ctx.createOscillator());
      o.setPeriodicWave(wave);
      o.frequency.setValueAtTime(f0, time);
      o.detune.value = (p === 0 ? -5.5 : 5.5) + (Math.random() - 0.5) * 3;
      (p === 0 ? vibGainA : vibGainB).connect(o.detune);
      const g = ctx.createGain();
      g.gain.value = 0.55;
      o.connect(g).connect(chairPan);
      o.start(time);
      o.stop(stop);
    }
  });

  air.connect(plate).connect(bridge).connect(lp).connect(amp).connect(v.to(out));
}

/* =========================================================================
 * 5. SHAPED HARMONIC WINDS (Tenor Sax, Alto Sax, Muted Trumpet, Pan Flute; the Alto Flute has its own model below)
 * ========================================================================= */

export type AcousticWindId = 'tenor' | 'alto' | 'trumpet' | 'clarinet' | 'panflute';

interface WindCfg {
  breathHz: number; breathQ: number; breath: number; puff: number;
  attack: number; dark: number; open: number; scoop: number; vib: number; vibRate: number; gain: number;
}

const WIND_CFG: Record<AcousticWindId, WindCfg> = {
  tenor: { breathHz: 1700, breathQ: 0.55, breath: 0.16, puff: 0.3, attack: 0.048, dark: 760, open: 2000, scoop: 48, vib: 15, vibRate: 5.0, gain: 0.30 },
  alto: { breathHz: 2100, breathQ: 0.65, breath: 0.12, puff: 0.24, attack: 0.036, dark: 1100, open: 2400, scoop: 35, vib: 14, vibRate: 5.3, gain: 0.28 },
  trumpet: { breathHz: 2600, breathQ: 0.9, breath: 0.05, puff: 0.14, attack: 0.028, dark: 1350, open: 1950, scoop: 26, vib: 7, vibRate: 5.5, gain: 0.25 },
  clarinet: { breathHz: 1500, breathQ: 0.7, breath: 0.06, puff: 0.14, attack: 0.032, dark: 1000, open: 1900, scoop: 0, vib: 4, vibRate: 5.1, gain: 0.42 },
  panflute: { breathHz: 2150, breathQ: 0.85, breath: 0.28, puff: 0.42, attack: 0.055, dark: 1300, open: 1950, scoop: 22, vib: 9, vibRate: 4.9, gain: 0.44 },
};

const wBell = (f: number, fc: number, oct: number, g: number): number => 1 + (g - 1) * Math.exp(-Math.pow(Math.log2(f / fc) / oct, 2));
const wLowShelf = (f: number, fc: number, n: number): number => 1 / (1 + Math.pow(f / fc, n));
const wHighPass = (f: number, fc: number, n: number): number => Math.pow(f / fc, n) / (1 + Math.pow(f / fc, n));

function windWaveFor(ctx: Ctx, inst: AcousticWindId, midi: number): PeriodicWave {
  const base = Math.round(midi / 2) * 2;
  return cachedWave(ctx, `ac:wind:${inst}:${base}`, () => {
    const f0 = midiToFreq(base);
    const K = Math.max(2, Math.min(44, Math.floor(7000 / f0)));
    const real = new Float32Array(K + 1);
    const imag = new Float32Array(K + 1);
    let power = 0;
    for (let k = 1; k <= K; k++) {
      const f = k * f0;
      let a = 0;
      if (inst === 'tenor') {
        a = Math.pow(k, -0.6) * (k === 1 ? 1.2 : 1) * wBell(f, 520, 0.8, 2.1) * wBell(f, 1500, 0.6, 1.5) * wBell(f, 2600, 0.5, 1.2) * wLowShelf(f, 2300, 3);
      } else if (inst === 'alto') {
        a = Math.pow(k, -0.58) * (k === 1 ? 1.05 : 1) * wBell(f, 760, 0.75, 2.0) * wBell(f, 1900, 0.55, 1.55) * wLowShelf(f, 2800, 3);
      } else if (inst === 'trumpet') {
        a = Math.pow(k, -0.4) * (0.3 + 0.7 * wHighPass(f, 900, 2)) * wBell(f, 1650, 0.5, 2.0) * wLowShelf(f, 3000, 4);
      } else if (inst === 'clarinet') {
        const odd = k % 2 === 1;
        a = (odd ? Math.pow(k, -0.85) : (f < 1600 ? 0.1 : 0.5) * Math.pow(k, -0.9)) * wBell(f, 1400, 0.6, 1.35) * wLowShelf(f, 2500, 3);
      } else {
        // Closed-pipe bamboo pan flute: strong odd harmonics (1, 3, 5), softer even harmonics
        const odd = k % 2 === 1;
        a = (k === 1 ? 1 : odd ? 0.42 * Math.pow(k, -1.45) : 0.14 * Math.pow(k, -1.8)) * wLowShelf(f, 2400, 3);
      }
      const ph = k * k * 0.73;
      real[k] = a * Math.cos(ph);
      imag[k] = a * Math.sin(ph);
      power += (a * a) / 2;
    }
    const norm = 0.5 / Math.sqrt(Math.max(1e-6, power));
    for (let k = 1; k <= K; k++) {
      real[k] *= norm;
      imag[k] *= norm;
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  });
}

/** The last note each wind played into each output, so the next one can slur into it (legato). */
const WIND_LAST = new WeakMap<AudioNode, Map<AcousticWindId, { midi: number; end: number }>>();

/**
 * One wind note. Its tone is shaped by a control curve at 200 Hz over the whole note (as Café Jazz's
 * breath groups are), not only on the attack:
 *  - loudness: an attack, a gentle swell toward the middle of a held note, easing off at its end, a
 *    breath that wavers a little, and a release;
 *  - brightness follows loudness: the note enters darker, opens as it swells, and closes as it tapers;
 *  - breath noise follows the loudness too (more of it when playing softly), with a puff on a fresh attack;
 *  - pitch: a scoop into a fresh note, a delayed vibrato on held ones, and a small irregular drift of
 *    a few cents, never a steady electronic pitch.
 * A note that starts as the previous one on the same output ends, within 3-5 semitones, is slurred:
 * no scoop or puff, a short attack, and a 35-65 ms glide up or down from the previous pitch.
 */
export function playAcousticWind(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, inst: AcousticWindId, midi: number,
  time: number, duration: number, velocity: number, pan = 0
): void {
  const spec = WIND_CFG[inst];
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const dur = Math.max(0.06, duration);
  const rel = Math.min(0.18, Math.max(0.08, dur * 0.25));
  const len = dur + rel + 0.06;
  const stop = time + len + 0.02;

  // Legato: does this note follow the last one closely enough to be slurred into it?
  let last = WIND_LAST.get(out);
  if (!last) WIND_LAST.set(out, (last = new Map()));
  const prev = last.get(inst);
  const gap = prev ? time - prev.end : Infinity;
  const interval = prev ? midi - prev.midi : 0;
  const legato = !!prev && gap > -0.1 && gap < 0.07 && Math.abs(interval) >= 1 && Math.abs(interval) <= 5;
  last.set(inst, { midi, end: time + dur });
  const glide = legato ? 0.035 + Math.random() * 0.03 : 0;

  const vel = Math.max(0.05, Math.min(1.3, velocity));
  const peak = spec.gain * vel;
  const att = legato ? Math.min(0.014, dur * 0.3) : Math.min(spec.attack, dur * 0.35);
  const vibDelay = Math.min(0.45, Math.max(0.14, dur * 0.55));
  const vibRate = spec.vibRate * jitter(0.05);
  const drift = Math.random() * 6.28;
  // Soft notes are breathier.
  const breathiness = spec.breath * (1.18 - 0.3 * Math.min(1, vel));

  const rate = 200;
  const N = Math.max(4, Math.ceil(len * rate));
  const amp = new Float32Array(N);
  const air = new Float32Array(N);
  const cut = new Float32Array(N);
  const det = new Float32Array(N);
  let sh = 0;
  let j1 = 0;
  let j2 = 0;
  let held = 1;
  for (let i = 0; i < N; i++) {
    const t = i / rate;
    // Loudness, 0..1 of the note's peak.
    let e: number;
    if (t < att) {
      const x = t / att;
      e = legato ? 0.6 + 0.4 * x : 0.5 - 0.5 * Math.cos(Math.PI * x);
    } else if (t < dur) {
      const x = (t - att) / Math.max(0.02, dur - att);
      // A held note swells a little toward its middle and eases off toward its end; a short one just sits.
      const swell = dur > 0.3 ? 0.88 + 0.12 * Math.sin(Math.PI * Math.min(1, x * 1.15)) - (x > 0.75 ? (x - 0.75) * 0.32 : 0) : 0.94;
      e = swell;
      held = e;
    } else e = held * Math.exp(-(t - dur) / (rel / 3));
    // Breath support wavers (smoothed noise).
    sh += 0.3 * (Math.random() * 2 - 1 - sh);
    e *= 1 + 0.03 * sh;
    if (i === 0) e = 0;
    amp[i] = Math.max(0, e) * peak;
    // The air follows the tone, with a puff at a fresh (tongued or breathed) attack.
    const puff = legato ? 0 : (spec.breath + spec.puff) * Math.exp(-t / 0.022);
    // A faint breath floor while the note sounds; in the release the air dies away with the tone (A6).
    air[i] = Math.max(0, peak * (1.9 * breathiness * (t <= dur ? Math.max(e, 0.05) : e) + 2.1 * puff * Math.min(1, t / 0.004)));
    // Brightness: darker on the way in, opening with the swell, closing as the note tapers.
    const entry = legato ? 0.82 + 0.18 * Math.min(1, t / 0.04) : Math.min(1, 0.55 + t / 0.13);
    cut[i] = spec.dark + spec.open * vel * entry * (0.5 + 0.5 * Math.min(1.1, e));
    // Pitch: scoop or glide in, delayed vibrato on held notes, and a small irregular drift (about ±3 cents).
    j1 += 0.22 * (Math.random() * 2 - 1 - j1);
    j2 += 0.05 * (Math.random() * 2 - 1 - j2);
    let c = 2.2 * j1 + 3.2 * j2 + 1.2 * Math.sin(2 * Math.PI * 0.6 * t + drift);
    if (legato) {
      const x = Math.min(1, t / glide);
      c += -interval * 100 * (1 - x * x * (3 - 2 * x));
    } else if (spec.scoop > 0) c -= spec.scoop * Math.exp(-t / 0.045);
    if (t > vibDelay && t < dur + rel) {
      const ramp = Math.min(1, (t - vibDelay) / 0.3);
      c += spec.vib * ramp * Math.sin(2 * Math.PI * vibRate * (t - vibDelay));
    }
    det[i] = c;
  }
  // The curves end at exactly zero (A6): the last 15 ms fade out, so the stop never cuts a sound.
  const tail = Math.min(N - 1, Math.ceil(0.015 * rate));
  for (let k = 0; k < tail; k++) {
    const i = N - tail + k;
    const f = 1 - (k + 1) / tail;
    amp[i] *= f;
    air[i] *= f;
  }
  amp[N - 1] = 0;
  air[N - 1] = 0;

  const osc = v.src(ctx.createOscillator());
  osc.setPeriodicWave(windWaveFor(ctx, inst, midi));
  osc.frequency.setValueAtTime(freq, time);
  osc.detune.setValueCurveAtTime(det, time, len);

  const lp = kBiquad(ctx, 'lowpass', spec.dark, 0.65);
  lp.frequency.setValueCurveAtTime(cut, time, len);
  const ampG = ctx.createGain();
  ampG.gain.setValueCurveAtTime(amp, time, len);

  const noise = v.src(ctx.createBufferSource());
  noise.buffer = buffers.pink;
  noise.loop = true;
  const airBP = kBiquad(ctx, 'bandpass', spec.breathHz, spec.breathQ);
  const airG = ctx.createGain();
  airG.gain.setValueCurveAtTime(air, time, len);

  const dest = v.to(out, pan);
  osc.connect(lp).connect(ampG).connect(dest);
  noise.connect(airBP).connect(airG).connect(dest);

  osc.start(time); osc.stop(stop);
  noise.start(time, Math.random() * Math.max(0.1, buffers.pink.duration - 0.5));
  noise.stop(stop);
}

/** The last note the alto flute played into each output (legato, as WIND_LAST). */
const FLUTE_LAST = new WeakMap<AudioNode, { midi: number; end: number }>();

/** The alto flute's compass here: F3 to E5, where the tone is all air and wood and nothing whistles. */
const ALTO_FLUTE_LO = 53;
const ALTO_FLUTE_HI = 76;

/**
 * The alto flute's tone in three layers, so its colour can move while a note sounds: the fundamental,
 * the body (harmonics 2 and 3, strong in the low register and thinner higher up) and the edge (4 to 9).
 */
function altoFluteWave(ctx: Ctx, layer: 0 | 1 | 2, midi: number): PeriodicWave {
  return cachedWave(ctx, `ac:altoflute:${layer}:${midi}`, () => {
    const low = Math.max(0, Math.min(1, (ALTO_FLUTE_HI - midi) / (ALTO_FLUTE_HI - ALTO_FLUTE_LO)));
    const h = [0, 1, 0.26 + 0.5 * low, 0.12 + 0.3 * low, 0.05 + 0.13 * low, 0.03 + 0.08 * low, 0.02 + 0.035 * low, 0.012 + 0.02 * low, 0.008, 0.005];
    const [from, to] = [[1, 1], [2, 3], [4, 9]][layer];
    const real = new Float32Array(h.length);
    const imag = new Float32Array(h.length);
    for (let k = from; k <= to; k++) {
      real[k] = h[k] * Math.cos(k * k * 0.73);
      imag[k] = h[k] * Math.sin(k * k * 0.73);
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  });
}

/**
 * Alto flute, an octave under the line it is given. What tells a flute from a whistle is that its colour
 * never holds still, so nothing here is a fixed tone behind a filter:
 *  - the overtones follow the breath more steeply than the fundamental does, so a note fills out as it
 *    swells and goes hollow as it fades;
 *  - vibrato is in the breath (loudness and colour), with only a few cents of pitch; it arrives late,
 *    and its speed and depth wander;
 *  - a fresh note starts with air and a brief overblown edge, a little flat, before the tone settles;
 *  - the breath is heard through the tube (noise ringing at the note and its octave) with soft air on top.
 * Notes that follow closely are slurred, as in `playAcousticWind`.
 */
export function playAltoFlute(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midiIn: number, time: number, duration: number, velocity: number, pan = 0
): void {
  let midi = midiIn - 12;
  while (midi < ALTO_FLUTE_LO) midi += 12;
  while (midi > ALTO_FLUTE_HI) midi -= 12;
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const dur = Math.max(0.09, duration);
  const rel = Math.min(0.24, Math.max(0.1, dur * 0.3));
  const len = dur + rel + 0.06;
  const stop = time + len + 0.02;

  let last = FLUTE_LAST.get(out);
  if (!last) FLUTE_LAST.set(out, (last = { midi, end: -Infinity }));
  const gap = time - last.end;
  const interval = midi - last.midi;
  const legato = gap > -0.1 && gap < 0.07 && Math.abs(interval) >= 1 && Math.abs(interval) <= 7;
  last.midi = midi;
  last.end = time + dur;

  const vel = Math.max(0.05, Math.min(1.3, velocity));
  const peak = 0.3 * vel;
  const att = legato ? Math.min(0.03, dur * 0.3) : Math.min(0.075 * jitter(0.2), dur * 0.4);
  const glide = 0.03 + Math.random() * 0.025;
  const swellAt = 0.35 + Math.random() * 0.25;
  const vibDelay = Math.min(0.6, Math.max(0.22, dur * 0.4)) * jitter(0.2);
  const vibDepth = 0.75 + Math.random() * 0.5;
  const flat = 14 + Math.random() * 12;

  const rate = 200;
  const N = Math.max(4, Math.ceil(len * rate));
  const [fund, body, edge, air, det] = [0, 1, 2, 3, 4].map(() => new Float32Array(N));
  const tail = Math.ceil(0.015 * rate);
  let slow = 0;
  let fast = 0;
  let wander = 0;
  let phase = 0;
  let held = 1;
  for (let i = 0; i < N; i++) {
    const t = i / rate;
    slow += 0.04 * (Math.random() * 2 - 1 - slow);
    fast += 0.3 * (Math.random() * 2 - 1 - fast);
    wander += 0.02 * (Math.random() * 2 - 1 - wander);
    // The breath, 0..1: in over the attack, a swell that crests somewhere mid-note, then easing off.
    let e: number;
    if (t < dur) {
      const x = t / dur;
      const arc = dur > 0.35 ? 0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, x < swellAt ? (0.5 * x) / swellAt : 0.5 + (0.5 * (x - swellAt)) / (1 - swellAt))) : 0.88;
      const on = Math.min(1, t / att);
      e = arc * (legato ? 0.65 + 0.35 * on : 0.5 - 0.5 * Math.cos(Math.PI * on));
      held = e;
    } else e = held * Math.exp(-(t - dur) / (rel / 3.2));
    // Vibrato from the diaphragm, never quite even.
    phase += (2 * Math.PI * (4.7 + 5 * wander)) / rate;
    const vib = t > vibDelay ? Math.min(1, (t - vibDelay) / 0.45) * vibDepth * Math.sin(phase) : 0;
    const breath = Math.max(0, e * (1 + 0.07 * vib + 0.5 * slow + 0.05 * fast));
    // The overblown edge of a fresh attack, gone in about 50 ms.
    const chiff = legato ? 0 : 0.5 * Math.min(1, t / 0.012) * Math.exp(-t / 0.028);
    const end = Math.min(1, (N - 1 - i) / tail);
    fund[i] = i === 0 ? 0 : peak * breath * end;
    body[i] = i === 0 ? 0 : peak * (Math.pow(breath, 1.7) * (0.75 + 0.3 * vel) * (1 + 0.1 * vib) + 0.35 * chiff) * end;
    edge[i] = i === 0 ? 0 : peak * (Math.pow(breath, 2.8) * (0.55 + 0.6 * vel) * (1 + 0.22 * vib) + chiff) * end;
    air[i] = i === 0 ? 0 : peak * (breath * (1.15 - 0.3 * vel) * (1 + 1.2 * fast) + 1.6 * chiff + (legato ? 0 : 0.5 * Math.exp(-t / 0.06) * Math.min(1, t / 0.01))) * end;
    let c = 5 * vib + 14 * slow + 1.5 * fast;
    if (legato) {
      const x = Math.min(1, t / glide);
      c -= interval * 100 * (1 - x * x * (3 - 2 * x));
    } else c -= flat * Math.exp(-t / 0.05);
    det[i] = c;
  }

  const dest = v.to(out, pan);
  const layer = (curve: Float32Array): GainNode => {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueCurveAtTime(curve, time, len);
    g.connect(dest);
    return g;
  };
  [fund, body, edge].forEach((curve, i) => {
    const osc = v.src(ctx.createOscillator());
    osc.setPeriodicWave(altoFluteWave(ctx, i as 0 | 1 | 2, midi));
    osc.frequency.value = freq;
    osc.detune.setValueCurveAtTime(det, time, len);
    osc.connect(layer(curve));
    osc.start(time);
    osc.stop(stop);
  });

  const noise = v.src(ctx.createBufferSource());
  noise.buffer = buffers.pink;
  noise.loop = true;
  const airG = layer(air);
  // [filter centre, Q, level]: the tube at the note and its octave, then the open air at the lips.
  for (const [hz, q, level] of [[freq, 7, 1.3], [freq * 2.01, 6, 1.1], [1500, 0.5, 0.48]]) {
    const g = ctx.createGain();
    g.gain.value = level;
    noise.connect(kBiquad(ctx, 'bandpass', hz, q)).connect(g).connect(airG);
  }
  noise.start(time, Math.random() * Math.max(0.1, buffers.pink.duration - 0.5));
  noise.stop(stop);
}

/* =========================================================================
 * 6. ELECTRONIC SPECIALTY VOICES (FM Crystal EP, Glide Sub Bass)
 * ========================================================================= */

/** 80s FM crystal electric piano (crystalline bell-tine transient + warm tine body) for Synthwave. */
export function playCrystalEp(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan = 0
): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const stop = time + Math.max(0.35, dur) + 0.9;

  // Warm body pair
  const c1 = v.src(ctx.createOscillator());
  c1.frequency.setValueAtTime(f, time);
  const m1 = v.src(ctx.createOscillator());
  m1.frequency.setValueAtTime(f, time);
  const idx1 = ctx.createGain();
  idx1.gain.setValueAtTime(f * (0.9 + vel * 0.9), time);
  idx1.gain.exponentialRampToValueAtTime(f * 0.15, time + 0.45);
  m1.connect(idx1).connect(c1.frequency);

  // Crystalline 14:1 tine shimmer (the glassy sparkle of an 80s FM electric piano)
  const c2 = v.src(ctx.createOscillator());
  c2.frequency.setValueAtTime(f * 2, time);
  c2.detune.value = 5;
  const m2 = v.src(ctx.createOscillator());
  m2.frequency.setValueAtTime(f * 14, time);
  const idx2 = ctx.createGain();
  idx2.gain.setValueAtTime(f * (1.2 + vel * 1.4), time);
  idx2.gain.exponentialRampToValueAtTime(0.01, time + 0.14);
  m2.connect(idx2).connect(c2.frequency);

  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.18 * vel, time);
  g2.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.32 * vel, time + 0.004);
  amp.gain.setTargetAtTime(0.14 * vel, time + 0.08, 0.35);
  amp.gain.setTargetAtTime(0.0001, time + Math.max(0.2, dur), 0.22);

  const dest = v.to(out, pan);
  c1.connect(amp).connect(dest);
  c2.connect(g2).connect(dest);
  for (const o of [c1, m1, c2, m2]) {
    o.start(time);
    o.stop(stop);
  }
}

let glideSatCurve: Float32Array<ArrayBuffer> | null = null;
function glideBassCurve(): Float32Array<ArrayBuffer> {
  if (!glideSatCurve) {
    const n = 512;
    glideSatCurve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      glideSatCurve[i] = Math.tanh(x * 2.15) / Math.tanh(2.15);
    }
  }
  return glideSatCurve;
}

/** Punchy glide sub bass (a long sine kick-bass) with fast pitch-drop transient and warm harmonic saturation for Stutter Electronic. */
export function playGlideBass(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, glideFrom?: number
): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const from = glideFrom !== undefined ? midiToFreq(glideFrom) : f;
  const stop = time + dur + 0.35;

  const osc = v.src(ctx.createOscillator());
  osc.type = 'sine';
  if (glideFrom !== undefined && glideFrom !== midi) {
    osc.frequency.setValueAtTime(from, time);
    osc.frequency.exponentialRampToValueAtTime(f, time + 0.11);
  } else {
    // Classic drum-machine knock transient on fresh attacks
    osc.frequency.setValueAtTime(f * 2.3, time);
    osc.frequency.exponentialRampToValueAtTime(f, time + 0.032);
  }

  const drive = ctx.createGain();
  drive.gain.value = 1.45;
  const shaper = ctx.createWaveShaper();
  shaper.curve = glideBassCurve();
  const lp = kBiquad(ctx, 'lowpass', 360 + vel * 240, 0.7);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.56 * vel, time + 0.005);
  amp.gain.setTargetAtTime(0.42 * vel, time + 0.05, 0.35);
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.075);

  osc.connect(drive).connect(shaper).connect(lp).connect(amp).connect(v.to(out));
  osc.start(time);
  osc.stop(stop);
}

/* =========================================================================
 * 7. ACOUSTIC DRUMS, MODAL BRONZE CYMBALS & HAND PERCUSSION
 * ========================================================================= */

/** 18-inch acoustic bass drum / surdo with soft felt beater (zero square-wave click!). */
function feltKickBuf(ctx: Ctx, deep: boolean): AudioBuffer {
  return cachedBuf(ctx, `ac:feltkick:${deep ? 'd' : 's'}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.65);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const f0 = deep ? 50 : 57;
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const f = f0 * (1 + 0.22 * Math.exp(-t / 0.024));
      ph += (2 * Math.PI * f) / sr;
      out[i] = Math.sin(ph) * Math.exp(-t / (deep ? 0.26 : 0.21));
    }
    addMode(out, sr, f0 * 1.68, 0.28, 0.095, 0.5);
    addMode(out, sr, f0 * 2.45, 0.14, 0.06, 1.2);
    const rnd = noiseGen(deep ? 83 : 55);
    const felt = new Float32Array(Math.floor(sr * 0.028));
    for (let i = 0; i < felt.length; i++) felt[i] = rnd() * Math.exp(-i / (sr * 0.0055));
    filterInPlace(felt, sr, 'lp', deep ? 560 : 720, 0.7);
    for (let i = 0; i < felt.length; i++) out[i] += felt[i] * 1.5;
    edges(out, sr, 0.0028, 0.09);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playFeltKick(ctx: Ctx, out: AudioNode, time: number, level: number, deep = false): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = feltKickBuf(ctx, deep);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.01);
  const amp = ctx.createGain();
  amp.gain.value = 0.88 * level;
  src.connect(amp).connect(v.to(out));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Coated snare wire-brush pat (for Felt Piano drums, Bossa, acoustic breaks). */
function brushPatBuf(ctx: Ctx, variant: number): AudioBuffer {
  return cachedBuf(ctx, `ac:brushpat:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.36);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const rnd = noiseGen(311 + variant * 977);
    const burst = new Float32Array(len);
    const wires = new Float32Array(len);
    let scr = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.003) * (0.75 * Math.exp(-t / 0.022) + 0.25 * Math.exp(-t / 0.082));
      if (rnd() > 0.52) scr += rnd() * 1.1;
      scr *= 0.72;
      burst[i] = (rnd() * 0.6 + scr) * env;
      wires[i] = rnd() * Math.min(1, t / 0.004) * Math.exp(-t / 0.068);
    }
    filterInPlace(burst, sr, 'hp', 380, 0.6);
    filterInPlace(burst, sr, 'lp', 4600, 0.6);
    filterInPlace(burst, sr, 'peak', 1900, 1.0, 3);
    filterInPlace(wires, sr, 'bp', 3200 + variant * 180, 1.4);
    for (let i = 0; i < len; i++) out[i] = burst[i] + wires[i] * 0.42;
    const tune = 1 + variant * 0.025;
    addMode(out, sr, 182 * tune, 0.26, 0.068, 0.4);
    addMode(out, sr, 292 * tune, 0.14, 0.048, 1.3);
    edges(out, sr, 0.0012, 0.07);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playBrushSnare(ctx: Ctx, out: AudioNode, time: number, level: number, pan = 0): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = brushPatBuf(ctx, Math.random() < 0.5 ? 0 : 1);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.018);
  const amp = ctx.createGain();
  amp.gain.value = 0.62 * level;
  src.connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Modal bronze cymbal bank: closed hat, open hat, dusty hat, ride ping, stick ride, crash wash. */
function bronzeBuf(ctx: Ctx, kind: 'closed' | 'open' | 'dusty' | 'ride' | 'stickRide' | 'crash'): AudioBuffer {
  return cachedBuf(ctx, `ac:bronze:${kind}`, () => {
    const sr = ctx.sampleRate;
    const spec = {
      closed: { sec: 0.11, modes: 28, fLo: 2800, fHi: 12500, tau: 0.032, noise: 0.55, hp: 5600, lp: 14000, bell: 0 },
      open: { sec: 0.48, modes: 42, fLo: 2100, fHi: 12000, tau: 0.18, noise: 0.52, hp: 4600, lp: 13500, bell: 0 },
      dusty: { sec: 0.12, modes: 24, fLo: 2100, fHi: 8600, tau: 0.036, noise: 0.48, hp: 4000, lp: 8400, bell: 0 },
      ride: { sec: 1.5, modes: 78, fLo: 650, fHi: 9800, tau: 0.58, noise: 0.28, hp: 1600, lp: 10500, bell: 0.35 },
      stickRide: { sec: 1.4, modes: 82, fLo: 580, fHi: 9600, tau: 0.55, noise: 0.22, hp: 1200, lp: 9800, bell: 0.55 },
      crash: { sec: 2.2, modes: 110, fLo: 480, fHi: 11500, tau: 0.92, noise: 0.42, hp: 1800, lp: 11200, bell: 0.15 },
    }[kind];
    const len = Math.floor(sr * spec.sec);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const rng = new SeededRng(`ac:bronze:${kind}`);
    for (let k = 0; k < spec.modes; k++) {
      const f = spec.fLo * Math.pow(spec.fHi / spec.fLo, rng.next());
      const t = spec.tau * (0.55 + rng.next() * 0.9) * Math.pow(3500 / Math.max(800, f), 0.32);
      const a = (0.045 + rng.next() * 0.04) * (rng.chance(0.5) ? 1 : -1);
      addMode(out, sr, f, a, t, rng.next() * 6.283);
    }
    if (spec.bell > 0) {
      // Wood-tip stick ping on the ride bow/bell
      addMode(out, sr, 2940, 0.16 * spec.bell, 0.045, 0.2);
      addMode(out, sr, 4720, 0.12 * spec.bell, 0.032, 1.4);
      addMode(out, sr, 6810, 0.07 * spec.bell, 0.02, 2.6);
    }
    const rnd = noiseGen(kind.charCodeAt(0) * 191 + 13);
    const air = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      air[i] = rnd() * Math.exp(-t / (spec.tau * 0.85));
    }
    filterInPlace(air, sr, 'hp', spec.hp, 0.7);
    filterInPlace(air, sr, 'lp', spec.lp, 0.7);
    for (let i = 0; i < len; i++) out[i] += air[i] * spec.noise;
    filterInPlace(out, sr, 'hp', spec.hp * 0.65, 0.65);
    filterInPlace(out, sr, 'lp', spec.lp, 0.65);
    edges(out, sr, kind === 'crash' ? 0.005 : 0.0012, Math.min(0.22, spec.sec * 0.22));
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playBronzeHat(
  ctx: Ctx, out: AudioNode, time: number, level: number, kind: 'closed' | 'open' | 'dusty' | 'ride' | 'stickRide', pan = 0
): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = bronzeBuf(ctx, kind);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.018);
  const gainMap = { closed: 0.34, open: 0.3, dusty: 0.32, ride: 0.28, stickRide: 0.34 };
  const amp = ctx.createGain();
  amp.gain.value = gainMap[kind] * level;
  src.connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

export function playBronzeCrash(ctx: Ctx, out: AudioNode, time: number, level: number, pan = 0): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = bronzeBuf(ctx, 'crash');
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.015);
  const amp = ctx.createGain();
  amp.gain.value = 0.36 * level;
  src.connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Granular ganzá / cabasa shaker: organic micro-grain seed rattles (replaces flat white-noise shaker). */
function shakerBuf(ctx: Ctx, variant: number): AudioBuffer {
  return cachedBuf(ctx, `ac:shaker:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.11);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const rnd = noiseGen(409 + variant * 613);
    // Cluster of tiny metallic beads / dried seeds hitting the tube wall over 25 ms
    let grain = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.sin(Math.min(1, t / 0.018) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.012) / 0.028);
      if (rnd() > 0.36) grain += rnd() * 1.4;
      grain *= 0.58;
      out[i] = (grain * 0.72 + rnd() * 0.32) * env;
    }
    filterInPlace(out, sr, 'hp', 4100, 0.7);
    filterInPlace(out, sr, 'lp', 11500, 0.7);
    filterInPlace(out, sr, 'peak', 7200 + variant * 400, 1.3, 3.2);
    edges(out, sr, 0.002, 0.025);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playGanzaShaker(ctx: Ctx, out: AudioNode, time: number, level: number, pan = 0): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = shakerBuf(ctx, Math.random() < 0.5 ? 0 : 1);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.035);
  const amp = ctx.createGain();
  amp.gain.value = 0.28 * level;
  src.connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Realistic wooden cross-stick rimshot / clave (wood crack + 2 maple shell modes, zero square wave). */
function woodRimBuf(ctx: Ctx, woodBlock: boolean): AudioBuffer {
  return cachedBuf(ctx, `ac:rim:${woodBlock ? 'w' : 'r'}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.09);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    if (woodBlock) {
      addMode(out, sr, 1080, 0.85, 0.024, 0.1);
      addMode(out, sr, 1890, 0.42, 0.014, 1.2);
      addMode(out, sr, 3120, 0.16, 0.008, 2.3);
    } else {
      addMode(out, sr, 425, 0.52, 0.026, 0.3);
      addMode(out, sr, 845, 0.78, 0.018, 1.0);
      addMode(out, sr, 1690, 0.45, 0.011, 2.0);
    }
    const rnd = noiseGen(woodBlock ? 911 : 733);
    const click = new Float32Array(Math.floor(sr * 0.014));
    for (let i = 0; i < click.length; i++) click[i] = rnd() * Math.exp(-i / (sr * 0.0022));
    filterInPlace(click, sr, 'bp', woodBlock ? 2400 : 1950, 1.2);
    for (let i = 0; i < click.length; i++) out[i] += click[i] * 0.85;
    edges(out, sr, 0.0005, 0.02);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playWoodRim(ctx: Ctx, out: AudioNode, time: number, level: number, pan = 0, woodBlock = false): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = woodRimBuf(ctx, woodBlock);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.022);
  const amp = ctx.createGain();
  amp.gain.value = (woodBlock ? 0.48 : 0.58) * level;
  src.connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Acoustic hand-slapped conga / bongo (palm-slap noise transient + 2 coupled skin modes). */
function congaBuf(ctx: Ctx, high: boolean): AudioBuffer {
  return cachedBuf(ctx, `ac:conga:${high ? 'h' : 'l'}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.34);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const f0 = high ? 315 : 225;
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const f = f0 * (1 + 0.24 * Math.exp(-t / 0.022));
      ph += (2 * Math.PI * f) / sr;
      out[i] = Math.sin(ph) * Math.exp(-t / (high ? 0.095 : 0.135));
    }
    addMode(out, sr, f0 * 1.56, 0.34, 0.055, 0.7);
    addMode(out, sr, f0 * 2.28, 0.14, 0.032, 1.8);
    // Hand palm slap transient
    const rnd = noiseGen(high ? 503 : 499);
    const slap = new Float32Array(Math.floor(sr * 0.024));
    for (let i = 0; i < slap.length; i++) slap[i] = rnd() * Math.exp(-i / (sr * 0.0042));
    filterInPlace(slap, sr, 'bp', high ? 1350 : 980, 1.0);
    for (let i = 0; i < slap.length; i++) out[i] += slap[i] * 1.15;
    edges(out, sr, 0.001, 0.05);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playAcousticConga(ctx: Ctx, out: AudioNode, time: number, level: number, pan = 0, high = false): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = congaBuf(ctx, high);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.03);
  const amp = ctx.createGain();
  amp.gain.value = 0.56 * level;
  src.connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Crisp human finger snap (Tropical House intros/breakdowns). */
function fingerSnapBuf(ctx: Ctx): AudioBuffer {
  return cachedBuf(ctx, 'ac:snap', () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.085);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const rnd = noiseGen(881);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // Finger release pop + palm resonance 5 ms later
      const pop = Math.exp(-t / 0.0035);
      const palm = t > 0.0045 ? Math.exp(-(t - 0.0045) / 0.011) * 0.85 : 0;
      out[i] = rnd() * (pop + palm);
    }
    filterInPlace(out, sr, 'bp', 2350, 1.6);
    addMode(out, sr, 1480, 0.22, 0.009, 0.4);
    addMode(out, sr, 2650, 0.3, 0.007, 1.1);
    edges(out, sr, 0.0005, 0.02);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playFingerSnap(ctx: Ctx, out: AudioNode, wet: AudioNode, time: number, level: number, pan = 0): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const buf = fingerSnapBuf(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.035);
  const amp = ctx.createGain();
  amp.gain.value = 0.52 * level;
  src.connect(amp);
  amp.connect(v.to(out, pan));
  const w = ctx.createGain();
  w.gain.value = 0.28;
  amp.connect(w).connect(v.to(wet, pan));
  src.start(time);
  src.stop(time + buf.duration);
}

/** Organic foley micro-percussion for Future Garage (key click, wooden knock, rain-rim pop). */
function foleyBuf(ctx: Ctx, variant: 0 | 1 | 2): AudioBuffer {
  return cachedBuf(ctx, `ac:foley:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.075);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const rnd = noiseGen(1201 + variant * 353);
    if (variant === 0) {
      // Metallic key-clink tick
      addMode(out, sr, 4120, 0.4, 0.018, 0.3);
      addMode(out, sr, 6450, 0.35, 0.012, 1.7);
      addMode(out, sr, 9180, 0.2, 0.008, 2.5);
    } else if (variant === 1) {
      // Hollow wooden pen tap
      addMode(out, sr, 920, 0.7, 0.016, 0.2);
      addMode(out, sr, 1740, 0.38, 0.01, 1.3);
    } else {
      // Vinyl pop-rim snap
      addMode(out, sr, 1380, 0.5, 0.012, 0.6);
      addMode(out, sr, 2860, 0.35, 0.007, 1.9);
    }
    const burst = new Float32Array(Math.floor(sr * 0.012));
    for (let i = 0; i < burst.length; i++) burst[i] = rnd() * Math.exp(-i / (sr * 0.002));
    filterInPlace(burst, sr, 'bp', variant === 0 ? 5200 : variant === 1 ? 1600 : 2800, 1.4);
    for (let i = 0; i < burst.length; i++) out[i] += burst[i] * 0.65;
    edges(out, sr, 0.0005, 0.015);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
}

export function playFoleyPerc(ctx: Ctx, out: AudioNode, wet: AudioNode, time: number, level: number, pan = 0, variant?: 0 | 1 | 2): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const idx = variant ?? (Math.floor(Math.random() * 3) as 0 | 1 | 2);
  const buf = foleyBuf(ctx, idx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.05);
  const amp = ctx.createGain();
  amp.gain.value = 0.44 * level;
  src.connect(amp);
  amp.connect(v.to(out, pan));
  const w = ctx.createGain();
  w.gain.value = 0.32;
  amp.connect(w).connect(v.to(wet, pan));
  src.start(time);
  src.stop(time + buf.duration);
}
