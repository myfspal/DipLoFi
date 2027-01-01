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
 * felt when a damped key is released.
 *
 * Rendering a key is 40-200 ms of arithmetic, far too long for the scheduler. On a live context a
 * station therefore says ahead of time which keys it will play (`grandWant`), and they are rendered
 * in the background a few milliseconds at a time (src/audio/slices.ts) while the engine schedules
 * further ahead (`grandRendering`). A note whose key is not ready yet borrows the nearest rendered
 * one (another hammer layer or pedal state of the same key, or a key up to two whole tones away,
 * repitched) and its own key jumps the queue; only when nothing is in reach is a key rendered on
 * the spot. Offline (audit) contexts always render the exact key on first use.
 *
 * Rendered keys are kept, least recently used first out, up to `GRAND_CACHE_SECONDS` of audio
 * (at most 15 MB on a phone). Keys are rendered at 32 kHz (partials stop near 10 kHz), one per
 * semitone from C2 to C6 and on a two-semitone grid outside it.
 *
 * No two strikes of a key are alike: each takes a fresh micro-detune (alternating side, 0.6 to 1.5
 * cents), a level within ±0.8 dB, a slightly different brightness, and its own hammer-felt thud
 * from a shared noise buffer through a jittered filter (most of the thud is no longer baked in).
 */
import { bufferBytes, cacheCapBytes, isMobileDevice, renderRate } from './budget';
import { StationVoice as Voice } from './instruments';
import { runNow, runSliced, slicesChanged, type SliceJob } from './slices';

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
  /** Play the club grand (clubPiano.ts) instead of the concert one. The station that uses it calls `setClubPiano` first. */
  club?: boolean;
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

/** One buffer of the grand: a key (any MIDI note; rendered on the two-semitone grid), a hammer layer, a pedal state. */
export interface GrandKey { midi: number; hard: boolean; pedal: boolean; club?: boolean }

type KeySteps = Generator<void, AudioBuffer, void>;
type ClubRenderer = (ctx: BaseAudioContext, midi: number, f0: number) => KeySteps;
let clubRenderer: ClubRenderer | null = null;
/** Hands over the club grand's renderer: it lives in the chunk of the station that plays it, so no other station loads it. */
export function setClubPiano(render: ClubRenderer): void {
  clubRenderer = render;
}

/**
 * Most audio the rendered keys of one context may hold, in seconds of mono float32 (59 MiB at
 * 48 kHz, 54 MiB at 44.1 kHz). The largest single set is the Felt Piano station's grand: up to
 * about 52 pedal-down buffers (both hammer layers in the middle of the keyboard), 290-305 s over
 * ten minutes of play depending on the cable code. It must fit whole, with a little room, or that
 * station would keep re-rendering its own keys. Together with the instrument cache
 * (`ACOUSTIC_CACHE_SECONDS` in acoustic.ts) this stays under 80 MiB.
 */
export const GRAND_CACHE_SECONDS = 320;
/** The same ceiling in bytes (at 44.1 kHz), capped at 15 MB on a phone. */
const grandCapBytes = (): number => cacheCapBytes(GRAND_CACHE_SECONDS * 44100 * 4);
/** Keys between these (C2-C6) get a buffer each; the rest share one between two semitones. */
const FINE_LO = 36;
const FINE_HI = 84;

interface Job { base: number; hard: boolean; pedal: boolean; club: boolean }

interface GrandCache {
  /** Rendered keys; iteration order is least recently used first. */
  notes: Map<string, AudioBuffer>;
  /** Seconds and bytes of audio held in `notes`. */
  seconds: number;
  bytes: number;
  damper?: AudioBuffer;
  /** Hammer-felt noise for the per-strike thud, and the side the last strike of each key was detuned to. */
  thud?: AudioBuffer;
  lastSide: Map<number, number>;
  /** A live context: keys are rendered in the background and notes never wait for one that is close enough. */
  background: boolean;
  /** Keys still to render, most wanted first. */
  queue: Job[];
  /** The key being rendered in slices right now. */
  current: { key: string; steps: Generator<void, AudioBuffer, void> } | null;
  working: boolean;
  /** Keys the music is waiting for (rendered back to back, not in idle moments) until `rushUntil` (performance.now ms). */
  rush: string[];
  rushUntil: number;
  stats: { rendered: number; atNoteTime: number; borrowed: number; evicted: number };
}
const CACHE = new WeakMap<Ctx, GrandCache>();

function cache(ctx: Ctx): GrandCache {
  let c = CACHE.get(ctx);
  if (!c) {
    const background = typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;
    c = { notes: new Map(), seconds: 0, bytes: 0, lastSide: new Map(), background, queue: [], current: null, working: false, rush: [], rushUntil: 0, stats: { rendered: 0, atNoteTime: 0, borrowed: 0, evicted: 0 } };
    CACHE.set(ctx, c);
  }
  return c;
}

const baseOf = (midi: number): number => {
  const m = clamp(Math.round(midi), 21, 108);
  return m >= FINE_LO && m <= FINE_HI ? m : clamp(Math.round(m / 2) * 2, 22, 108);
};
/** Semitones from a key to the next one with its own buffer (1 inside C2-C6, else 2): for prewarm loops (M4). */
export const grandGridStep = (midi: number): number => (midi >= FINE_LO && midi < FINE_HI ? 1 : 2);

/** Bytes held and the cap, for the audit's mobile check. */
export function grandCacheStats(ctx: BaseAudioContext): { bytes: number; cap: number; keys: number; evicted: number } | null {
  const c = CACHE.get(ctx);
  return c ? { bytes: c.bytes, cap: grandCapBytes(), keys: c.notes.size, evicted: c.stats.evicted } : null;
}

/**
 * A phone keeps one buffer a key (A9): the soft, pedalled strike stands in for both hammer layers and
 * both pedal states (the damper envelope and the velocity filter still shape each note), so the keys a
 * chapter plays fit the 15 MB cache instead of four buffers a key churning through it.
 * The club grand has one buffer a key everywhere.
 */
const keyOf = (base: number, hard: boolean, pedal: boolean, club: boolean): string => (club ? `${base}:club` : isMobileDevice() ? `${base}:0:1` : `${base}:${hard ? 1 : 0}:${pedal ? 1 : 0}`);

/** Keeps a rendered key, and lets go of the least recently used ones above the memory cap. */
function store(c: GrandCache, key: string, buffer: AudioBuffer): void {
  c.notes.set(key, buffer);
  c.seconds += buffer.duration;
  c.bytes += bufferBytes(buffer);
  c.stats.rendered++;
  const cap = grandCapBytes();
  for (const [k, b] of c.notes) {
    if (c.bytes <= cap) break;
    if (k === key) continue;
    c.notes.delete(k);
    c.seconds -= b.duration;
    c.bytes -= bufferBytes(b);
    c.stats.evicted++;
  }
}

/** Seconds a key's buffer lasts: long in the bass, short in the treble, longer with the pedal down. */
function lengthFor(base: number, pedal: boolean): number {
  const f0 = midiToHz(base);
  const s = 4.2 * Math.pow(262 / f0, 0.42);
  // A phone keeps shorter tails (they are damped long before this in almost every passage).
  // (A9: at 24 kHz a phone's key is at most 350 KB, so a chapter's keys fit the 15 MB cache.)
  const max = isMobileDevice() ? (pedal ? 3.6 : 2.8) : pedal ? 9 : 7;
  return clamp(pedal ? s * 1.45 : s, 1.1, max);
}

/**
 * Renders one key. A generator, so a live context can do it a slice at a time: it yields after
 * every millisecond or two of work (one partial with all its strings) and returns the buffer.
 */
function* renderKey(ctx: Ctx, base: number, hardAsked: boolean, pedalAsked: boolean): Generator<void, AudioBuffer, void> {
  const phone = isMobileDevice();
  const hard = phone ? false : hardAsked;
  const pedal = phone ? true : pedalAsked;
  // A phone renders at 24 kHz (a phone speaker has nothing above 12 kHz): a quarter less memory (A9).
  const sr = renderRate(ctx, isMobileDevice() ? 24000 : 32000);
  const f0 = midiToHz(base) * Math.pow(2, (stretchCents(base) + keyHash(base, 1) * 0.8) / 1200);
  const treble = clamp((base - 68) / 24, 0, 1);
  const len = Math.floor(sr * lengthFor(base, pedal));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  yield;
  // Inharmonicity: about 1e-4 in the low tenor, rising steeply into the treble (and in the shortest bass strings).
  const B = clamp(0.00028 * Math.pow(2, (base - 60) / 16), 0.00006, 0.0075) + (base < 33 ? 0.0002 * (33 - base) / 12 : 0);
  // Aftersound time constant: many seconds in the bass, crisp ~0.4 s acoustic decay at the top.
  const tauAfter = clamp(6.5 * Math.pow(220 / f0, 0.62 + 0.28 * treble), 0.38, 16);
  const strings = base >= 46 ? 3 : base >= 33 ? 2 : 1;
  const cents = (0.6 + Math.abs(keyHash(base, 2)) * 1.2) * (1 - 0.35 * treble);
  const detunes = strings === 3 ? [0, cents, -0.6 * cents] : strings === 2 ? [0, cents] : [0];
  const levels = strings === 3 ? [0.42, 0.33, 0.25] : strings === 2 ? [0.56, 0.44] : [1];
  // Bright layer reaches higher; keep enough treble partials on soft strikes so upper keys don't collapse to sine/Rhodes.
  const fmax = (hard ? 8000 : 5200) * (1 + treble * 0.48);
  const maxPartials = base < 40 ? 40 : hard ? 26 : 18;
  const count = Math.max(3, Math.min(maxPartials, Math.floor(fmax / f0)));
  const strike = 1 / 8.5;
  const rolloff = (hard ? 9 : 4.6) * clamp(Math.pow(262 / f0, 0.32), 0.5, 2.6);
  const promptRolloff = rolloff * (1 + treble * 0.55);
  for (let k = 1; k <= count; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > sr * 0.42) break;
    const pos = 0.25 + 0.75 * Math.abs(Math.sin(Math.PI * k * strike));
    // The soundboard barely radiates the lowest fundamentals: bass notes speak through partials 2-6.
    const weakFund = k === 1 ? 0.3 + 0.7 * clamp((base - 26) / 22, 0, 1) : k === 2 && base < 34 ? 0.75 : 1;
    const promptAmp = Math.pow(k, -0.52) * Math.exp(-(k - 1) / promptRolloff) * pos * weakFund;
    const amp = Math.pow(k, -0.55) * Math.exp(-(k - 1) / rolloff) * pos * weakFund;
    const tauK = tauAfter / (1 + Math.pow(fk / 1100, 1.25) + 0.05 * (k - 1));
    // Prompt sound: the strings in step, losing energy fast into the bridge.
    addMode(out, sr, fk, promptAmp * 0.78, tauK * 0.12, k * 2.1);
    // Aftersound: the strings drift apart in phase and keep singing, beating against each other.
    // (All strings for the lowest five partials, where the beating is heard; two above that, one from the 11th.)
    const n = k <= 5 ? detunes.length : k <= 10 ? Math.min(2, detunes.length) : 1;
    const lv = n === detunes.length ? levels : n === 2 ? [0.56, 0.44] : [1];
    for (let i = 0; i < n; i++) {
      addMode(out, sr, fk * Math.pow(2, detunes[i] / 1200), amp * 0.22 * lv[i], tauK * (1 + i * 0.08), k * 1.7 + i * 2.3);
      // (One long string of a low key is 1-3 ms of work: a step of its own.)
      if (len > sr * 3) yield;
    }
    if (pedal && k <= 8) {
      // Sympathy: undamped strings whose partials coincide join in softly, a hair out of tune, and bloom.
      const sym = amp * 0.05 * (k === 1 ? 0.5 : 1);
      addMode(out, sr, fk * Math.pow(2, (keyHash(base + k, 5) * 3) / 1200), sym, tauK * 1.4, k * 0.9, 0, 0.06);
    }
    yield;
  }
  let peak = 1e-9;
  for (let i = 0; i < Math.min(len, sr * 0.25); i++) peak = Math.max(peak, Math.abs(out[i]));
  const norm = 0.8 / peak;
  for (let i = 0; i < len; i++) out[i] *= norm;
  yield;
  // The hammer: harder blows and smaller treble hammers start faster.
  const rise = Math.floor(sr * (hard ? 0.0011 : 0.0026) * (1 - 0.35 * treble));
  for (let i = 0; i < rise; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / rise);
  // Hammer felt and key bed: a short low "tok" under every note plus treble hammer-on-wire wood knock above C5.
  const rnd = noiseGen(base * 17 + (hard ? 3 : 0) + (pedal ? 11 : 0));
  const thud = new Float32Array(Math.floor(sr * 0.035));
  for (let i = 0; i < thud.length; i++) thud[i] = rnd() * Math.min(1, i / (sr * 0.001)) * Math.exp(-i / (sr * 0.0055));
  onePole(thud, sr, hard ? 2400 : 1200);
  onePole(thud, sr, hard ? 3200 : 1800);
  // Two fifths of the thud is baked in; the rest is struck fresh with every note (playGrand).
  const tg = 0.4 * (hard ? 0.2 : 0.13) * (base > 80 ? 1.2 : 1);
  let ka = 0;
  let kb = 0;
  // Tuned at 32 kHz; the same corner frequencies at any render rate (24 kHz on phones).
  const kaK = 1 - Math.pow(1 - 0.52, 32000 / sr);
  const kbK = 1 - Math.pow(1 - 0.18, 32000 / sr);
  for (let i = 0; i < thud.length; i++) {
    const w = rnd();
    ka += kaK * (w - ka);
    kb += kbK * (ka - kb);
    const kEnv = Math.exp(-i / (sr * 0.006)) * Math.min(1, i / (sr * 0.0007));
    out[i] += thud[i] * tg + (ka - kb) * kEnv * 0.14 * treble * (hard ? 1.2 : 1);
  }
  yield;
  // Soundboard and case: a few low body modes knocked by the blow.
  for (const [bf, ba, bt] of [[92, 0.05, 0.1], [168, 0.04, 0.07], [262, 0.03, 0.05], [415, 0.02, 0.04], [690, 0.012, 0.03]] as const) {
    addMode(out, sr, bf * (1 + keyHash(base, 3) * 0.02), ba * (hard ? 1.3 : 1), bt, bf);
  }
  yield;
  if (pedal) {
    // Lifted dampers: the whole soundboard rings faintly with the blow (a soft, dark wash).
    const wash = new Float32Array(Math.floor(sr * 1.2));
    for (let i = 0; i < wash.length; i++) wash[i] = rnd() * Math.exp(-i / (sr * 0.35));
    onePole(wash, sr, 900);
    onePole(wash, sr, 1400);
    for (let i = 0; i < wash.length; i++) out[i] += wash[i] * 0.05;
    yield;
  }
  const fade = Math.floor(sr * Math.min(0.5, lengthFor(base, pedal) * 0.15));
  for (let i = len - fade; i < len; i++) out[i] *= (len - i) / fade;
  return buf;
}

/** The steps that make a key: the club grand's or the concert grand's. */
function keySteps(ctx: Ctx, base: number, hard: boolean, pedal: boolean, club: boolean): KeySteps {
  if (club && clubRenderer) return clubRenderer(ctx, base, midiToHz(base) * Math.pow(2, (stretchCents(base) + keyHash(base, 1) * 0.8) / 1200));
  return renderKey(ctx, base, hard, pedal);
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

/** A quarter-second of hammer-felt noise: every strike plays its own slice of it through its own filter. */
function thudBuffer(ctx: Ctx): AudioBuffer {
  const c = cache(ctx);
  if (!c.thud) {
    const sr = ctx.sampleRate;
    const b = ctx.createBuffer(1, Math.floor(sr * 0.25), sr);
    const d = b.getChannelData(0);
    const rnd = noiseGen(6007);
    for (let i = 0; i < d.length; i++) d[i] = rnd();
    onePole(d, sr, 3400);
    c.thud = b;
  }
  return c.thud;
}

/** Damper time constant: slow in the bass (long, heavy strings), quick in the upper treble. */
const damperTau = (midi: number): number => clamp(0.06 + 0.11 * Math.pow(clamp((91 - midi) / 70, 0, 1), 1.2), 0.06, 0.17);

/** Renders a key right now (finishing the slices already done if it is the one in progress) and keeps it. */
function renderNow(ctx: Ctx, c: GrandCache, base: number, hard: boolean, pedal: boolean, club: boolean): AudioBuffer {
  const key = keyOf(base, hard, pedal, club);
  let steps: Generator<void, AudioBuffer, void>;
  if (c.current?.key === key) {
    steps = c.current.steps;
    c.current = null;
  } else steps = keySteps(ctx, base, hard, pedal, club);
  const buffer = runNow(steps);
  const at = c.queue.findIndex((j) => keyOf(j.base, j.hard, j.pedal, j.club) === key);
  if (at >= 0) c.queue.splice(at, 1);
  store(c, key, buffer);
  return buffer;
}

/** The background job of one context: renders the queue, one key after another, a slice at a time. */
function* worker(ctx: Ctx, c: GrandCache): SliceJob {
  try {
    for (;;) {
      const job = c.queue.shift();
      if (!job) break;
      const key = keyOf(job.base, job.hard, job.pedal, job.club);
      if (c.notes.has(key)) continue;
      const steps = keySteps(ctx, job.base, job.hard, job.pedal, job.club);
      c.current = { key, steps };
      for (;;) {
        // (A note that could not wait may have finished these steps itself: then there is nothing left to keep.)
        const r = steps.next();
        if (r.done) {
          if (r.value && c.current?.key === key) store(c, key, r.value);
          break;
        }
        yield;
      }
      if (c.current?.key === key) c.current = null;
    }
  } finally {
    // Also when a render throws (the runner drops this job): the half-made key is forgotten, so a
    // note cannot pick up its dead steps, and the next request starts a new worker.
    c.current = null;
    c.working = false;
  }
}

const rushing = (c: GrandCache): boolean => {
  if (!c.rush.length) return false;
  if (performance.now() > c.rushUntil || c.rush.every((k) => c.notes.has(k))) {
    c.rush = [];
    return false;
  }
  return true;
};

function startWorker(ctx: Ctx, c: GrandCache): void {
  if (!c.working && c.queue.length) {
    c.working = true;
    runSliced(worker(ctx, c), { urgent: () => (rushing(c) ? 2 : 0) });
  } else slicesChanged();
}

/** Adds keys to the background queue (at the front when `first`), skipping what is rendered or queued already. */
function enqueue(c: GrandCache, jobs: Job[], first: boolean): void {
  const fresh: Job[] = [];
  const seen = new Set<string>();
  for (const j of jobs) {
    const key = keyOf(j.base, j.hard, j.pedal, j.club);
    if (seen.has(key) || c.notes.has(key) || c.current?.key === key) continue;
    seen.add(key);
    fresh.push(j);
  }
  if (!fresh.length) return;
  if (first) c.queue = [...fresh, ...c.queue.filter((j) => !seen.has(keyOf(j.base, j.hard, j.pedal, j.club)))];
  else {
    const queued = new Set(c.queue.map((j) => keyOf(j.base, j.hard, j.pedal, j.club)));
    for (const j of fresh) if (!queued.has(keyOf(j.base, j.hard, j.pedal, j.club))) c.queue.push(j);
  }
}

/** The nearest rendered buffer that can stand in for a key that is not ready: same key first, then up to two keys away. */
function borrow(c: GrandCache, base: number, hard: boolean, pedal: boolean, club: boolean): { buffer: AudioBuffer; base: number } | null {
  for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const nb = base + d;
    if (nb < 21 || nb > 108 || baseOf(nb) !== nb) continue;
    for (const [h, p] of [[hard, pedal], [!hard, pedal], [hard, !pedal], [!hard, !pedal]]) {
      const key = keyOf(nb, h, p, club);
      const buffer = c.notes.get(key);
      // (A stand-in keeps its place in the cache order: a station that keeps borrowing another
      // station's keys must not hold them in memory ahead of its own.)
      if (buffer) return { buffer, base: nb };
    }
  }
  return null;
}

function grandBuffer(ctx: Ctx, midi: number, hard: boolean, pedal: boolean, club: boolean): { buffer: AudioBuffer; rate: number } {
  const base = baseOf(midi);
  const key = keyOf(base, hard, pedal, club);
  const c = cache(ctx);
  let buffer = c.notes.get(key);
  if (buffer) {
    // Most recently used last.
    c.notes.delete(key);
    c.notes.set(key, buffer);
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }
  if (c.background) {
    const near = borrow(c, base, hard, pedal, club);
    if (near) {
      c.stats.borrowed++;
      enqueue(c, [{ base, hard, pedal, club }], true);
      startWorker(ctx, c);
      return { buffer: near.buffer, rate: Math.pow(2, (midi - near.base) / 12) };
    }
    c.stats.atNoteTime++;
  }
  buffer = renderNow(ctx, c, base, hard, pedal, club);
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/** Which hammer layer a note uses: the hard one from about mezzo-forte up (a brighter hammer sooner). */
export const grandHard = (velocity: number, bright = 0.5): boolean => clamp(velocity, 0.04, 1) + (clamp(bright, 0, 1) - 0.5) * 0.4 > 0.6;

/** True when this key's buffer (hammer layer, pedal state) has been rendered on this context already. Read-only. */
export function grandCached(ctx: Ctx, midi: number, hard: boolean, pedal: boolean): boolean {
  return !!CACHE.get(ctx)?.notes.has(keyOf(baseOf(midi), hard, pedal, false));
}

/** True when every one of these keys is rendered (or the context renders on first use anyway: offline). */
export function grandReady(ctx: Ctx, keys: GrandKey[]): boolean {
  const c = cache(ctx);
  return !c.background || keys.every((k) => c.notes.has(keyOf(baseOf(k.midi), k.hard, k.pedal, !!k.club)));
}

/** Renders the buffers for these keys now, in one go (before a station's clock starts, or offline). */
export function prewarmGrand(ctx: Ctx, midis: number[], opts: { hard?: boolean[]; pedal?: boolean } = {}): void {
  const c = cache(ctx);
  for (const m of midis) for (const h of opts.hard ?? [false, true]) {
    if (!c.notes.has(keyOf(baseOf(m), h, !!opts.pedal, false))) renderNow(ctx, c, baseOf(m), h, !!opts.pedal, false);
  }
}

/**
 * A station's keys, most wanted first, to be rendered in the background on a live context (an
 * offline one renders on first use, and this does nothing).
 *  - `replace`: forget what was queued before (another station's keys);
 *  - `first`: put these ahead of what is queued;
 *  - `rush`: the music is waiting for the first `rush` keys: they are rendered back to back, in
 *    short slices, for at most `rushMs` (default 1500), instead of in idle moments.
 */
export function grandWant(ctx: Ctx, keys: GrandKey[], opts: { replace?: boolean; first?: boolean; rush?: number; rushMs?: number } = {}): void {
  const c = cache(ctx);
  if (!c.background) return;
  if (opts.replace) {
    c.queue.length = 0;
    c.rush = [];
  }
  const jobs = keys.map((k) => ({ base: baseOf(k.midi), hard: k.hard, pedal: k.pedal, club: !!k.club }));
  enqueue(c, jobs, !!opts.first || !!opts.rush);
  if (opts.rush) {
    c.rush = jobs.slice(0, opts.rush).map((j) => keyOf(j.base, j.hard, j.pedal, j.club)).filter((k) => !c.notes.has(k));
    c.rushUntil = performance.now() + (opts.rushMs ?? 1500);
  }
  startWorker(ctx, c);
}

/** Drops the keys still waiting to be rendered (the station that wanted them is no longer on). */
export function grandForget(ctx: Ctx): void {
  const c = CACHE.get(ctx);
  if (!c) return;
  c.queue.length = 0;
  c.rush = [];
}

/**
 * Renders these keys in the background on a live context, a few milliseconds per idle moment, so a
 * station can ask early for the range it will play and never stall the scheduler on a first note.
 * Offline (audit) contexts render on first use instead.
 */
export function prewarmGrandIdle(ctx: Ctx, midis: number[], opts: { hard?: boolean[]; pedal?: boolean; club?: boolean } = {}): void {
  const keys: GrandKey[] = [];
  for (const m of midis) for (const h of opts.hard ?? [false, true]) keys.push({ midi: m, hard: h, pedal: !!opts.pedal, club: opts.club });
  grandWant(ctx, keys);
}

/** True while keys are still being rendered in the background on this context (the engine schedules further ahead meanwhile). */
export function grandRendering(ctx: Ctx): boolean {
  const c = CACHE.get(ctx);
  return !!c && (c.queue.length > 0 || c.current !== null);
}

/** Counters for tests and the console: keys rendered, how many of them at note time, notes that borrowed a neighbour, memory. */
export function grandStats(ctx: Ctx): { rendered: number; atNoteTime: number; borrowed: number; evicted: number; cached: number; bytes: number; queued: number } {
  const c = cache(ctx);
  return { ...c.stats, cached: c.notes.size, bytes: c.bytes, queued: c.queue.length + (c.current ? 1 : 0) };
}

/** Tests only: make an offline context behave like a live one (background rendering, borrowing), or back. */
export function grandBackground(ctx: Ctx, on: boolean): void {
  cache(ctx).background = on;
}

/** Pan for a key at a given stereo spread (player's view: bass left, treble right). */
export const grandPan = (midi: number, spread = 0.5): number => clamp(((midi - 64) / 40) * spread * 1.4, -0.85, 0.85);

/** A sounding key: `damp` lets the dampers down on it at `at` (a pedal lifted at a chord change). */
export interface GrandNote { damp(at: number): void }

/**
 * Plays one key of the grand. `dur` is how long the key is held (with the pedal down, how long the
 * pedal holds it); the damper then stops the strings in about a tenth of a second (keys above the
 * dampers, from G6 up, ring on regardless). `velocity` is 0..1.
 */
export function playGrand(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number, opts: GrandOptions = {}): GrandNote {
  const v = new Voice(ctx);
  const vel = clamp(velocity, 0.04, 1);
  const bright = clamp(opts.bright ?? 0.5, 0, 1);
  const pedal = !!opts.pedal;
  const hard = grandHard(vel, bright);
  const club = !!opts.club;
  const { buffer, rate } = grandBuffer(ctx, midi, hard, pedal, club);
  const c = cache(ctx);
  // This strike's own tuning: the other side of the last strike of this key, 0.6 to 1.5 cents out.
  const side = -(c.lastSide.get(midi) ?? (Math.random() < 0.5 ? 1 : -1));
  c.lastSide.set(midi, side);
  const cents = side * (0.6 + Math.random() * 0.9);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate * Math.pow(2, cents / 1200);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // Brightness follows touch continuously between the two hammer layers; the treble is never shrill.
  // (A few per cent either way from one strike to the next: no hand strikes twice alike.)
  lp.frequency.value = Math.min(12000, (1300 + vel * vel * 5600) * (0.7 + bright * 0.6) * (midi > 76 ? 1.2 : 1) * (0.94 + Math.random() * 0.12));
  lp.Q.value = 0.45;
  if (club) {
    // Measured on the real one: from piano to forte the overtones above 1 or 2 kHz gain about 15 dB
    // on the rest and nothing else changes much, so the touch is a shelf, not a low-pass.
    lp.type = 'highshelf';
    lp.frequency.value = 1900;
    lp.gain.value = clamp((vel - 0.4) * 20, -8, 8) + Math.random() * 1.6 - 0.8;
  }
  const amp = ctx.createGain();
  const level = 0.5 * (0.16 + 0.84 * vel) * (opts.gain ?? 1) * Math.pow(10, ((Math.random() * 2 - 1) * 0.8) / 20);
  const ring = buffer.duration / rate - 0.02;
  const undamped = midi >= 91;
  const keyUp = time + Math.max(0.05, dur);
  const dest = v.to(out, opts.pan ?? grandPan(midi, opts.spread));
  amp.gain.setValueAtTime(level, time);
  let stopAt = time + ring;
  const tau = damperTau(midi);
  /** The damper's brush at key-up (moved if the note is damped sooner, M4). */
  let brush: { src: AudioBufferSourceNode; gain: GainNode; level: number } | null = null;
  if (!undamped && keyUp < time + ring) {
    // Dampers: a quick drop, then the last of the tone dies under the felt (slower on the long bass strings).
    amp.gain.setTargetAtTime(0.0001, keyUp, tau);
    stopAt = Math.min(stopAt, keyUp + Math.max(0.7, tau * 7));
    const dn = opts.damperNoise ?? 1;
    if (dn > 0 && dur > 0.12) {
      const d = v.src(ctx.createBufferSource());
      d.buffer = damperBuffer(ctx);
      d.playbackRate.value = 0.8 + Math.random() * 0.4;
      const dg = ctx.createGain();
      // Soft: a key let go gently barely brushes; the treble's small dampers are quieter still.
      dg.gain.value = 0.042 * dn * (0.3 + vel * 0.7) * (midi > 72 ? 0.75 : 1) * (opts.gain ?? 1);
      d.connect(dg).connect(dest);
      d.start(keyUp);
      d.stop(keyUp + 0.12);
      brush = { src: d, gain: dg, level: dg.gain.value };
    }
  }
  src.connect(lp).connect(amp).connect(dest);
  src.start(time);
  src.stop(stopAt);
  // The hammer's felt and the key bed, struck fresh: its own slice of noise through its own filter.
  const th = v.src(ctx.createBufferSource());
  const tb = thudBuffer(ctx);
  th.buffer = tb;
  th.playbackRate.value = 0.85 + Math.random() * 0.3;
  const tf = ctx.createBiquadFilter();
  tf.type = 'bandpass';
  tf.frequency.value = (hard ? 1500 : 820) * (0.75 + Math.random() * 0.5) * (midi > 80 ? 1.25 : 1);
  tf.Q.value = 0.7 + Math.random() * 0.4;
  const tg = ctx.createGain();
  // (The club grand's knock is measured, and already in the key: only a trace is added, so no two strikes match.)
  const tl = (club ? 0.2 : 0.6) * (hard ? 0.2 : 0.13) * (midi > 80 ? 1.2 : 1) * level * 1.9;
  tg.gain.setValueAtTime(0, time);
  tg.gain.linearRampToValueAtTime(tl, time + 0.001);
  tg.gain.setTargetAtTime(0, time + 0.001, hard ? 0.005 : 0.0065);
  th.connect(tf).connect(tg).connect(dest);
  th.start(time, Math.random() * (tb.duration - 0.06));
  th.stop(time + 0.05);
  return {
    damp: (at: number): void => {
      if (undamped || at >= stopAt || at <= time) return;
      amp.gain.cancelScheduledValues(at);
      amp.gain.setTargetAtTime(0.0001, at, tau);
      stopAt = Math.min(stopAt, at + Math.max(0.7, tau * 7));
      try {
        src.stop(stopAt);
      } catch {
        // (Already stopped: nothing left to damp.)
      }
      // Damped before the key came up: the brush goes with the damper, not later over silence (M4).
      if (brush && at < keyUp) {
        const b = brush;
        brush = null;
        b.gain.gain.setValueAtTime(0, at);
        try {
          b.src.stop(at);
        } catch {
          /* not started yet or already done */
        }
        const d = ctx.createBufferSource();
        d.buffer = damperBuffer(ctx);
        d.playbackRate.value = 0.8 + Math.random() * 0.4;
        const dg = ctx.createGain();
        dg.gain.value = b.level;
        d.connect(dg).connect(dest);
        d.start(at);
        d.stop(at + 0.12);
      }
    },
  };
}

/** Audio nodes a note creates (for budgeting): source, low-pass, gain, panner, voice sink, thud source, filter and gain; +2 with damper noise. */
export const GRAND_NODES_PER_NOTE = { base: 8, withDamperNoise: 10 };
