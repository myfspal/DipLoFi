/**
 * Acoustic grand piano (procedural, no samples), shared by any station that wants one.
 *
 * Every key is rendered once per audio context (on a two-semitone grid, repitched by up to a
 * semitone) for two hammer layers, with and without the sustain pedal, and then cached:
 *  - stretched tuning (the bass a little flat, the treble sharp) and stiff-string inharmonicity:
 *    partials run progressively sharp, more so towards the treble;
 *  - one string per key in the lowest bass, two in the tenor, three from the middle up, each a cent
 *    or two apart, so the tone beats gently and its decay breaks into a prompt sound (the strings
 *    in step, pumping energy into the bridge) and a long, quiet aftersound;
 *  - every partial decays at its own rate, the upper ones much faster;
 *  - the hammer: a harder layer reaches higher partials and starts faster; a continuous low-pass
 *    follows velocity between the layers; the strike point notches the 8th/9th partials;
 *  - mechanics: the hammer's felt thump, the key hitting the key bed, the soundboard and case
 *    knocking under the note; when the key is released the damper lands with a faint felt brush;
 *  - the bass is long and rich: weak fundamentals that speak through their partials, many partials,
 *    several seconds of ring;
 *  - pedal down: dampers lifted, the note rings on, and the other strings answer in sympathy (a
 *    slow-blooming halo of the note's partials and a soundboard wash), baked into a pedal layer.
 *
 * Cost per note: 5 audio nodes (source, low-pass, gain, panner, voice sink) plus 2 for the damper
 * felt when a damped key is released. A buffer is built the first time a key/layer is needed
 * (see `prewarmGrand` to do that ahead of time).
 */
import { StationVoice as Voice } from './instruments';

type Ctx = BaseAudioContext;

export interface GrandOptions {
  /** Hammer hardness / tone, 0 (soft, dark felt) .. 1 (bright, hard). Default 0.5. */
  bright?: number;
  /** Sustain pedal down: the note rings past `dur` up to its natural decay, with sympathetic resonance. Default false. */
  pedal?: boolean;
  /** Stereo spread across the keyboard (player's view, bass left), 0 = mono .. 1 = wide. Default 0.5. */
  spread?: number;
  /** Fixed pan instead of the keyboard spread (-1..1). */
  pan?: number;
  /** Output trim (linear). Default 1. */
  gain?: number;
  /** Damper felt noise at key-up, 0..1. Default 1. */
  damperNoise?: number;
}

const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** Deterministic per-key value in [-1, 1): every key is out of tune in its own way. */
function keyHash(midi: number, salt: number): number {
  const x = Math.sin(midi * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 2;
}

function noiseGen(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

/** Adds an exponentially decaying sine from sample `from` (a rotating phasor, no Math.sin per sample). */
function addMode(out: Float32Array, sr: number, freq: number, amp: number, tau: number, phase = 0, from = 0, attack = 0): void {
  if (freq >= sr * 0.45 || freq <= 0 || amp === 0) return;
  const w = (2 * Math.PI * freq) / sr;
  const r = Math.exp(-1 / (tau * sr));
  const cr = Math.cos(w) * r;
  const sn = Math.sin(w) * r;
  let re = amp * Math.sin(phase);
  let im = amp * Math.cos(phase);
  const n = Math.min(out.length, from + Math.ceil(tau * sr * 7));
  const att = Math.max(1, Math.floor(attack * sr));
  for (let i = from; i < n; i++) {
    const nre = re * cr - im * sn;
    im = re * sn + im * cr;
    re = nre;
    // An optional slow bloom (sympathetic strings take a moment to be drawn in).
    out[i] += attack > 0 && i - from < att * 4 ? re * (1 - Math.exp(-(i - from) / att)) : re;
  }
}

/** One-pole low-pass (6 dB/oct) in place. */
function onePole(x: Float32Array, sr: number, f: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * f) / sr);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] = y;
  }
}

/** Equal temperament stretched the way a tuner stretches a grand (Railsback curve, in cents). */
function stretchCents(midi: number): number {
  const d = (midi - 60) / 24;
  return d >= 0 ? 6 * Math.pow(d, 2.2) : -9 * Math.pow(-d, 2.2);
}

interface GrandCache { notes: Map<string, AudioBuffer>; damper?: AudioBuffer; }
const CACHE = new WeakMap<Ctx, GrandCache>();

function cache(ctx: Ctx): GrandCache {
  let c = CACHE.get(ctx);
  if (!c) {
    c = { notes: new Map() };
    CACHE.set(ctx, c);
  }
  return c;
}

/** Seconds a key's buffer lasts: long in the bass, short in the treble, longer with the pedal down. */
function lengthFor(base: number, pedal: boolean): number {
  const f0 = midiToHz(base);
  const s = 4.2 * Math.pow(262 / f0, 0.42);
  return clamp(pedal ? s * 1.45 : s, 1.4, pedal ? 9 : 7);
}

function renderKey(ctx: Ctx, base: number, hard: boolean, pedal: boolean): AudioBuffer {
  const sr = ctx.sampleRate;
  const f0 = midiToHz(base) * Math.pow(2, (stretchCents(base) + keyHash(base, 1) * 0.8) / 1200);
  const len = Math.floor(sr * lengthFor(base, pedal));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  // Inharmonicity: about 1e-4 in the low tenor, rising steeply into the treble (and in the shortest bass strings).
  const B = clamp(0.00028 * Math.pow(2, (base - 60) / 16), 0.00006, 0.006) + (base < 33 ? 0.0002 * (33 - base) / 12 : 0);
  // Aftersound time constant: many seconds in the bass, under a second at the top.
  const tauAfter = clamp(6.5 * Math.pow(220 / f0, 0.62), 0.7, 16);
  const strings = base >= 46 ? 3 : base >= 33 ? 2 : 1;
  const cents = 0.6 + Math.abs(keyHash(base, 2)) * 1.2;
  const detunes = strings === 3 ? [0, cents, -0.6 * cents] : strings === 2 ? [0, cents] : [0];
  const levels = strings === 3 ? [0.42, 0.33, 0.25] : strings === 2 ? [0.56, 0.44] : [1];
  // Bright layer reaches higher; treble hammers are harder anyway, bass hammers bigger and softer.
  const fmax = (hard ? 8000 : 5200) * (base > 84 ? 1.25 : 1);
  const maxPartials = base < 40 ? 40 : hard ? 26 : 18;
  const count = Math.max(3, Math.min(maxPartials, Math.floor(fmax / f0)));
  const strike = 1 / 8.5;
  const rolloff = (hard ? 9 : 4.6) * clamp(Math.pow(262 / f0, 0.32), 0.5, 2.6);
  for (let k = 1; k <= count; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > sr * 0.42) break;
    const pos = 0.25 + 0.75 * Math.abs(Math.sin(Math.PI * k * strike));
    // The soundboard barely radiates the lowest fundamentals: bass notes speak through partials 2-6.
    const weakFund = k === 1 ? 0.3 + 0.7 * clamp((base - 26) / 22, 0, 1) : k === 2 && base < 34 ? 0.75 : 1;
    const amp = Math.pow(k, -0.55) * Math.exp(-(k - 1) / rolloff) * pos * weakFund;
    const tauK = tauAfter / (1 + Math.pow(fk / 1100, 1.25) + 0.05 * (k - 1));
    // Prompt sound: the strings in step, losing energy fast into the bridge.
    addMode(out, sr, fk, amp * 0.78, tauK * 0.12, k * 2.1);
    // Aftersound: the strings drift apart in phase and keep singing, beating against each other.
    // (All strings for the lowest five partials, where the beating is heard; two above that, one from the 11th.)
    const n = k <= 5 ? detunes.length : k <= 10 ? Math.min(2, detunes.length) : 1;
    const lv = n === detunes.length ? levels : n === 2 ? [0.56, 0.44] : [1];
    for (let i = 0; i < n; i++) addMode(out, sr, fk * Math.pow(2, detunes[i] / 1200), amp * 0.22 * lv[i], tauK * (1 + i * 0.08), k * 1.7 + i * 2.3);
    if (pedal && k <= 8) {
      // Sympathy: undamped strings whose partials coincide join in softly, a hair out of tune, and bloom.
      const sym = amp * 0.05 * (k === 1 ? 0.5 : 1);
      addMode(out, sr, fk * Math.pow(2, (keyHash(base + k, 5) * 3) / 1200), sym, tauK * 1.4, k * 0.9, 0, 0.06);
    }
  }
  let peak = 1e-9;
  for (let i = 0; i < Math.min(len, sr * 0.25); i++) peak = Math.max(peak, Math.abs(out[i]));
  const norm = 0.8 / peak;
  for (let i = 0; i < len; i++) out[i] *= norm;
  // The hammer: harder blows start faster.
  const rise = Math.floor(sr * (hard ? 0.0011 : 0.0026));
  for (let i = 0; i < rise; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / rise);
  // Hammer felt and key bed: a short low "tok" under every note (harder and brighter in the hard layer).
  const rnd = noiseGen(base * 17 + (hard ? 3 : 0) + (pedal ? 11 : 0));
  const thud = new Float32Array(Math.floor(sr * 0.035));
  for (let i = 0; i < thud.length; i++) thud[i] = rnd() * Math.min(1, i / (sr * 0.001)) * Math.exp(-i / (sr * 0.0055));
  onePole(thud, sr, hard ? 2400 : 1200);
  onePole(thud, sr, hard ? 3200 : 1800);
  const tg = (hard ? 0.2 : 0.13) * (base > 80 ? 1.2 : 1);
  for (let i = 0; i < thud.length; i++) out[i] += thud[i] * tg;
  // Soundboard and case: a few low body modes knocked by the blow.
  for (const [bf, ba, bt] of [[92, 0.05, 0.1], [168, 0.04, 0.07], [262, 0.03, 0.05], [415, 0.02, 0.04], [690, 0.012, 0.03]] as const) {
    addMode(out, sr, bf * (1 + keyHash(base, 3) * 0.02), ba * (hard ? 1.3 : 1), bt, bf);
  }
  if (pedal) {
    // Lifted dampers: the whole soundboard rings faintly with the blow (a soft, dark wash).
    const wash = new Float32Array(Math.floor(sr * 1.2));
    for (let i = 0; i < wash.length; i++) wash[i] = rnd() * Math.exp(-i / (sr * 0.35));
    onePole(wash, sr, 900);
    onePole(wash, sr, 1400);
    for (let i = 0; i < wash.length; i++) out[i] += wash[i] * 0.05;
  }
  const fade = Math.floor(sr * Math.min(0.5, lengthFor(base, pedal) * 0.15));
  for (let i = len - fade; i < len; i++) out[i] *= (len - i) / fade;
  return buf;
}

/** The damper landing back on the strings: a faint, short brush of felt. */
function damperBuffer(ctx: Ctx): AudioBuffer {
  const c = cache(ctx);
  if (!c.damper) {
    const sr = ctx.sampleRate;
    const b = ctx.createBuffer(1, Math.floor(sr * 0.12), sr);
    const d = b.getChannelData(0);
    const rnd = noiseGen(4242);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * Math.min(1, i / (sr * 0.006)) * Math.exp(-i / (sr * 0.03));
    onePole(d, sr, 1500);
    onePole(d, sr, 2500);
    c.damper = b;
  }
  return c.damper;
}

function grandBuffer(ctx: Ctx, midi: number, hard: boolean, pedal: boolean): { buffer: AudioBuffer; rate: number } {
  const m = clamp(Math.round(midi), 21, 108);
  const base = clamp(Math.round(m / 2) * 2, 22, 108);
  const key = `${base}:${hard ? 1 : 0}:${pedal ? 1 : 0}`;
  const c = cache(ctx);
  let buffer = c.notes.get(key);
  if (!buffer) {
    buffer = renderKey(ctx, base, hard, pedal);
    c.notes.set(key, buffer);
  }
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/** True when this key's buffer (hammer layer, pedal state) has been rendered on this context already. Read-only. */
export function grandCached(ctx: Ctx, midi: number, hard: boolean, pedal: boolean): boolean {
  const base = clamp(Math.round(clamp(Math.round(midi), 21, 108) / 2) * 2, 22, 108);
  return !!CACHE.get(ctx)?.notes.has(`${base}:${hard ? 1 : 0}:${pedal ? 1 : 0}`);
}

/** Renders the buffers for these keys now (e.g. while a station is quiet), so the first notes cost nothing. */
export function prewarmGrand(ctx: Ctx, midis: number[], opts: { hard?: boolean[]; pedal?: boolean } = {}): void {
  for (const m of midis) for (const h of opts.hard ?? [false, true]) grandBuffer(ctx, m, h, !!opts.pedal);
}

/**
 * Renders these keys in the background on a live context, one buffer per idle moment, so a station
 * can ask early for the range it will play and never stall the scheduler on a first note. Offline
 * (audit) contexts render on first use instead.
 */
export function prewarmGrandIdle(ctx: Ctx, midis: number[], opts: { hard?: boolean[]; pedal?: boolean } = {}): void {
  if (typeof window === 'undefined' || !(ctx instanceof AudioContext)) return;
  const jobs: Array<[number, boolean]> = [];
  for (const m of midis) for (const h of opts.hard ?? [false, true]) jobs.push([m, h]);
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const next = (): void => {
    const job = jobs.shift();
    if (!job) return;
    grandBuffer(ctx, job[0], job[1], !!opts.pedal);
    if (idle) idle(next, { timeout: 400 });
    else window.setTimeout(next, 30);
  };
  window.setTimeout(next, 50);
}

/** Pan for a key at a given stereo spread (player's view: bass left, treble right). */
export const grandPan = (midi: number, spread = 0.5): number => clamp(((midi - 64) / 40) * spread * 1.4, -0.85, 0.85);

/**
 * Plays one key of the grand. `dur` is how long the key is held (with the pedal down, how long the
 * pedal holds it); the damper then stops the strings in about a tenth of a second (keys above the
 * dampers, from G6 up, ring on regardless). `velocity` is 0..1.
 */
export function playGrand(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number, opts: GrandOptions = {}): void {
  const v = new Voice(ctx);
  const vel = clamp(velocity, 0.04, 1);
  const bright = clamp(opts.bright ?? 0.5, 0, 1);
  const pedal = !!opts.pedal;
  const hard = vel + (bright - 0.5) * 0.4 > 0.6;
  const { buffer, rate } = grandBuffer(ctx, midi, hard, pedal);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // Brightness follows touch continuously between the two hammer layers; the treble is never shrill.
  lp.frequency.value = Math.min(12000, (1300 + vel * vel * 5600) * (0.7 + bright * 0.6) * (midi > 76 ? 1.2 : 1));
  lp.Q.value = 0.45;
  const amp = ctx.createGain();
  const level = 0.5 * (0.16 + 0.84 * vel) * (opts.gain ?? 1);
  const ring = buffer.duration / rate - 0.02;
  const undamped = midi >= 91;
  const keyUp = time + Math.max(0.05, dur);
  const dest = v.to(out, opts.pan ?? grandPan(midi, opts.spread));
  amp.gain.setValueAtTime(level, time);
  let stopAt = time + ring;
  if (!undamped && keyUp < time + ring) {
    // Dampers: a quick drop, then the last of the tone dies under the felt.
    amp.gain.setTargetAtTime(0.0001, keyUp, midi < 40 ? 0.12 : 0.08);
    stopAt = Math.min(stopAt, keyUp + 0.7);
    const dn = opts.damperNoise ?? 1;
    if (dn > 0 && dur > 0.12) {
      const d = v.src(ctx.createBufferSource());
      d.buffer = damperBuffer(ctx);
      d.playbackRate.value = 0.8 + Math.random() * 0.4;
      const dg = ctx.createGain();
      dg.gain.value = 0.05 * dn * (0.5 + vel * 0.5) * (opts.gain ?? 1);
      d.connect(dg).connect(dest);
      d.start(keyUp);
      d.stop(keyUp + 0.12);
    }
  }
  src.connect(lp).connect(amp).connect(dest);
  src.start(time);
  src.stop(stopAt);
}

/** Audio nodes a note creates (for budgeting): source, low-pass, gain, panner, voice sink; +2 with damper noise. */
export const GRAND_NODES_PER_NOTE = { base: 5, withDamperNoise: 7 };
