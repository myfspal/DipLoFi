import { addMode, filterInPlace, noiseGen, playBrushSnare, playFeltKick, playGanzaShaker } from '../acoustic';
import type { Intensities, SectionType } from '../arrangement';
import type { Mix } from '../effects';
import { playVocalChop, StationVoice as Voice, type NoiseBuffers, type SampleBank } from '../instruments';
import { bufferBytes, cacheCapBytes, isMobileDevice, renderRate } from '../budget';
import { SeededRng } from '../prng';
import { bodyIR, convolver } from '../roomIR';
import { midiToFreq, SCALES, type ChordStep, type Progression } from '../theory';
import type { DipLoFiConfig } from '../../state';

/**
 * PCS Packout ("Last Night at Post"): one steel-string guitar in a half-packed house, and a few
 * friends who drop by to help (procedural, no samples).
 *
 * The station plays every part itself (StyleSpec.combo) and plans each bar on its downbeat.
 *
 *  - The guitar is fingerpicked: an alternating thumb bass (palm-muted in the grooves, ringing in
 *    the intro and outro) under fingers on the off-beats, with the tune on the top strings. Chord
 *    shapes are worked out on a real six-string fretboard in standard tuning, preferring open
 *    strings, so the drones ring through the changes. One voice per string: a new note on a string
 *    stops the one before. Hammer-ons, slides, a fret squeak on the bigger shifts, and natural
 *    harmonics at the ends of sections.
 *  - Harmony: major keys with borrowed chords (the minor iv, the flat seven), sus and add9 colours.
 *  - The tune: written whole over the eight bars (writeTune), an idea and its reply, the same again ending on a
 *    question, a second idea that climbs to the top, and home. The cello has a line of its own under it
 *    (writeUnder), from the middle of the lift through the peak; in the last peak the second guitar harmonises
 *    the tune. The thumb walks into some chord changes (bassRun).
 *  - Supporting cast, sparse and rotating per chapter: a second guitar (soft strums, or a capo'd
 *    arpeggio high up the neck), an upright or a soft electric bass, a cajón or brushes with a
 *    shaker, and a guest for the tune in the peaks: a cello, a reed (harmonica-like), or a
 *    glockenspiel from the kids' room.
 *  - Form: one guitar alone, the band joins, a lift, a "box count" breakdown (knuckles knocking on
 *    a cardboard box, harmonics, the glockenspiel, a roll of tape somewhere), the peak, and the
 *    guitar alone again.
 *  - Room: an empty house, a little roomy: a set of early reflections before the shared reverb.
 *
 * Guitar and bass strings are rendered once per audio context (a two-polarisation plucked string
 * dry, the body on the bus), in idle moments, ahead of need (see `warmChapter`). Everything else is oscillators
 * and the shared noise buffers.
 */

type Ctx = BaseAudioContext;

/** What the sequencer hands the station's combo hook on every 16th (only the downbeat is used). */
export interface PackoutStep {
  ctx: Ctx;
  mix: Mix;
  buffers: NoiseBuffers;
  bank: SampleBank;
  cfg: DipLoFiConfig;
  time: number;
  six: number;
  step: number;
  absBar: number;
  chapterIndex: number;
  I: Intensities;
  tier: number;
  chord: ChordStep;
  nextChord: ChordStep;
  section: SectionType;
  barInSection: number;
  sectionBars: number;
  barInPhrase: number;
  phraseBars: number;
  seeds: { chords: string; drums: string; melody: string };
  mem: Record<string, unknown>;
  /** The chapter's two progressions (their key, and the chords the guitar will reach). */
  progA?: Progression;
  progB?: Progression;
  /** Handover Note: 1 untouched, falling to 0 in the last half-minute of a sprint. */
  handover?: number;
}

/* =========================================================================
 * Small helpers
 * ========================================================================= */

const pc = (m: number): number => ((m % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const jitter = (amount: number): number => 1 + (Math.random() - 0.5) * 2 * amount;

function peakOf(out: Float32Array, upTo = out.length): number {
  let peak = 1e-9;
  for (let i = 0; i < Math.min(upTo, out.length); i++) peak = Math.max(peak, Math.abs(out[i]));
  return peak;
}

function scaleBy(out: Float32Array, k: number): void {
  for (let i = 0; i < out.length; i++) out[i] *= k;
}

/** Raised-cosine fade-in over `sec` and a linear fade-out over the last `tail` seconds. */
function edges(out: Float32Array, sr: number, sec: number, tail: number): void {
  const a = Math.max(1, Math.floor(sr * sec));
  for (let i = 0; i < Math.min(a, out.length); i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  const z = Math.floor(sr * tail);
  for (let i = Math.max(0, out.length - z); i < out.length; i++) out[i] *= (out.length - i) / z;
}

function filt(ctx: Ctx, type: BiquadFilterType, hz: number, q = 0.707, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  if (gain) f.gain.value = gain;
  return f;
}

/** A slice of one of the shared noise buffers, from a random offset. */
function noiseSrc(v: Voice, ctx: Ctx, buffer: AudioBuffer, time: number, seconds: number): AudioBufferSourceNode {
  const s = v.src(ctx.createBufferSource());
  s.buffer = buffer;
  s.start(time, Math.random() * Math.max(0, buffer.duration - seconds - 0.05));
  s.stop(time + seconds + 0.02);
  return s;
}

/* =========================================================================
 * String buffers, rendered ahead of need in idle moments
 * ========================================================================= */

interface StringCache {
  /** Rendered buffers, least recently used first. */
  bufs: Map<string, AudioBuffer>;
  bytes: number;
  queue: string[];
  busy: boolean;
  /** A chapter has asked for its strings. */
  started: boolean;
  /** The current chapter's strings: evicted only if nothing else is left to let go (A9). */
  protect: Set<string>;
  evicted: number;
  evictedProtected: number;
}
const CACHE = new WeakMap<Ctx, StringCache>();
/** All of the station's string buffers together: 48 MB on a computer, at most 15 MB on a phone (V4-16). */
const cacheCap = (): number => cacheCapBytes(48_000_000);

function cacheOf(ctx: Ctx): StringCache {
  let c = CACHE.get(ctx);
  if (!c) CACHE.set(ctx, (c = { bufs: new Map(), bytes: 0, queue: [], busy: false, started: false, protect: new Set(), evicted: 0, evictedProtected: 0 }));
  return c;
}

function cacheGet(c: StringCache, key: string): AudioBuffer | undefined {
  const b = c.bufs.get(key);
  if (b) {
    c.bufs.delete(key);
    c.bufs.set(key, b);
  }
  return b;
}

function cachePut(c: StringCache, key: string, b: AudioBuffer): void {
  if (c.bufs.has(key)) return;
  c.bufs.set(key, b);
  c.bytes += bufferBytes(b);
  const cap = cacheCap();
  // Least recently used first, the chapter's own strings last of all (A9).
  for (const pass of [false, true]) {
    for (const [k, old] of c.bufs) {
      if (c.bytes <= cap) return;
      if (k === key || c.protect.has(k) !== pass) continue;
      c.bufs.delete(k);
      c.bytes -= bufferBytes(old);
      c.evicted++;
      if (pass) c.evictedProtected++;
    }
  }
}

/** Bytes held, the cap, and how many buffers were let go (and of those, the chapter's own), for the audit. */
export function packoutCacheStats(ctx: BaseAudioContext): { bytes: number; cap: number; keys: number; protect: number; evicted: number; evictedProtected: number } | null {
  const c = CACHE.get(ctx as Ctx);
  return c ? { bytes: c.bytes, cap: cacheCap(), keys: c.bufs.size, protect: c.protect.size, evicted: c.evicted, evictedProtected: c.evictedProtected } : null;
}

const isLive = (ctx: Ctx): boolean => typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;

/**
 * Guitar strings on every semitone, low D (drop D and DADGAD) to D6, three strikes of each (V4-16);
 * bass strings every two semitones, E1 to D3. Only the pitches a chapter reaches are rendered.
 */
const GUITAR_LO = 38;
const GUITAR_HI = 86;
/** Strikes of each pitch: three on a computer, two on a phone (A9: a chapter's strings fit its 15 MB). */
const variants = (): number => (isMobileDevice() ? 2 : 3);
const BASS_LO = 28;
const BASS_HI = 50;
const gKey = (midi: number, v: number): string => `g:${midi}:${v}`;
const bBase = (midi: number): number => clamp(Math.round(midi / 2) * 2, BASS_LO, BASS_HI);

/** The three strikes of a pitch: a hair of detune, a slightly different decay, pluck point and flesh. */
const VAR_DETUNE = [0, 0.7, -0.6];
const VAR_DECAY = [1, 1.08, 0.93];
const VAR_PLUCK = [0, 0.035, -0.03];
const VAR_POL = [0, 0.5, -0.4];
const VAR_NOISE = [0.28, 0.24, 0.32];

/**
 * Steel string, dry (V4-17): a plucked string (Karplus-Strong) in two polarisations, the second a
 * hair sharp and dying sooner, so the note blooms and shimmers. A flesh pluck (a rounded shape, not
 * a pick); the wound strings lose their highs faster. No body here: every note goes through one
 * guitar body on the bus (guitarBus), so the wood is the same on every fret.
 */
function renderGuitar(ctx: Ctx, base: number, variant: number): AudioBuffer {
  const sr = renderRate(ctx, isMobileDevice() ? 24000 : 32000);
  const f0 = midiToFreq(base) * Math.pow(2, VAR_DETUNE[variant] / 1200);
  const full = clamp(3.4 - (base - 40) * 0.036, 1.9, 3.4);
  const seconds = isMobileDevice() ? Math.min(full, 2.1) : full;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const rnd = noiseGen(base * 977 + 31 + variant * 7919);
  const wound = base < 53;
  const t60 = clamp(6.5 * Math.sqrt(110 / f0), 2.2, 7) * VAR_DECAY[variant];
  const blend = clamp(0.3 * Math.pow(110 / f0, 0.45), 0.08, 0.34) * (wound ? 1.22 : 1);
  const pols: Array<[number, number, number]> = [[1, t60, 0.74], [Math.pow(2, (1.2 + VAR_POL[variant]) / 1200), t60 * 0.55, 0.26]];
  for (const [mult, T, amp] of pols) {
    const f = f0 * mult;
    const period = sr / f;
    let n = Math.floor(period - blend);
    let frac = period - blend - n;
    if (frac < 0.12) {
      n -= 1;
      frac += 1;
    }
    n = Math.max(2, n);
    const c = (1 - frac) / (1 + frac);
    const g = Math.pow(10, -3 / (f * T));
    const line = new Float32Array(n);
    const pk = Math.max(1, Math.floor(n * (0.17 + VAR_PLUCK[variant])));
    for (let i = 0; i < n; i++) line[i] = (i < pk ? i / pk : (n - i) / (n - pk)) * 0.9 + rnd() * VAR_NOISE[variant];
    // Fingertip, not a pick: smooth the shape twice.
    for (let pass = 0; pass < 2; pass++) {
      let lp = line[n - 1];
      for (let i = 0; i < n; i++) {
        lp += 0.55 * (line[i] - lp);
        line[i] = lp;
      }
    }
    let mean = 0;
    for (let i = 0; i < n; i++) mean += line[i];
    mean /= n;
    for (let i = 0; i < n; i++) line[i] -= mean;
    let idx = 0, prev = 0, apX = 0, apY = 0;
    for (let i = 0; i < len; i++) {
      const x = line[idx];
      const lowp = g * ((1 - blend) * x + blend * prev);
      prev = x;
      const ap = c * lowp + apX - c * apY;
      apX = lowp;
      apY = ap;
      line[idx] = ap;
      out[i] += x * amp;
      if (++idx >= n) idx = 0;
    }
  }
  filterInPlace(out, sr, 'hp', 45, 0.7);
  // The flesh on the string.
  const flesh = new Float32Array(Math.floor(sr * 0.012));
  for (let i = 0; i < flesh.length; i++) flesh[i] = rnd() * Math.exp(-i / (sr * 0.0022));
  filterInPlace(flesh, sr, 'bp', 2300, 0.9);
  for (let i = 0; i < flesh.length; i++) out[i] += flesh[i] * 0.06;
  edges(out, sr, 0.0012, 0.14);
  scaleBy(out, 0.9 / peakOf(out, Math.floor(sr * 0.25)));
  return buf;
}

/**
 * Bass string, additive: the partials of a finger pluck with their own decays. 'upright' has the
 * wood (body modes and a thump); 'electric' is a soft, rolled-off fingered bass with a longer ring.
 */
function renderBass(ctx: Ctx, base: number, upright: boolean): AudioBuffer {
  const sr = renderRate(ctx, 24000);
  const f0 = midiToFreq(base);
  const len = Math.floor(sr * 2.0);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const pluckAt = upright ? 0.21 : 0.26;
  const tau0 = (upright ? 0.95 : 1.5) * Math.pow(55 / f0, 0.2);
  const top = upright ? 14 : 9;
  for (let k = 1; k <= top && k * f0 < (upright ? 2400 : 1500); k++) {
    const a = (Math.abs(Math.sin(Math.PI * k * pluckAt)) / Math.pow(k, upright ? 1.0 : 1.25)) * (k === 1 ? 1.15 : 1);
    const fk = k * f0 * Math.sqrt(1 + 0.00018 * k * k);
    addMode(out, sr, fk, a * 0.8, tau0 / (1 + (upright ? 0.7 : 0.42) * (k - 1)), k * 2.39);
  }
  const rnd = noiseGen(base * 131 + (upright ? 17 : 29));
  const thump = new Float32Array(Math.floor(sr * 0.035));
  for (let i = 0; i < thump.length; i++) thump[i] = rnd() * Math.sin((Math.PI * i) / thump.length) * (1 - i / thump.length);
  filterInPlace(thump, sr, 'lp', upright ? 280 : 200, 0.7);
  for (let i = 0; i < thump.length; i++) out[i] += thump[i] * (upright ? 2.2 : 1.1);
  if (upright) {
    for (const [bf, ba, bt] of [[98, 0.1, 0.12], [146, 0.07, 0.09], [221, 0.05, 0.06]] as const) addMode(out, sr, bf, ba, bt, bf * 0.01);
  }
  edges(out, sr, upright ? 0.0025 : 0.004, 0.1);
  scaleBy(out, 0.9 / peakOf(out, Math.floor(sr * 0.3)));
  return buf;
}

function renderKey(ctx: Ctx, key: string): AudioBuffer {
  const [kind, a, b] = key.split(':');
  if (kind === 'g') return renderGuitar(ctx, Number(a), Number(b));
  return renderBass(ctx, Number(b), a === 'u');
}

/** Renders queued buffers in idle moments, a few milliseconds' worth (at least one) per moment. */
function runQueue(ctx: Ctx, c: StringCache): void {
  if (c.busy) return;
  c.busy = true;
  type Deadline = { timeRemaining(): number; didTimeout?: boolean };
  type Idle = (cb: (d: Deadline) => void, o?: { timeout: number }) => number;
  const idle = (window as Window & { requestIdleCallback?: Idle }).requestIdleCallback;
  const next = (): void => {
    if (idle) idle(work, { timeout: 150 });
    else window.setTimeout(() => work(null), 16);
  };
  const work = (deadline: Deadline | null): void => {
    const t0 = performance.now();
    for (;;) {
      const key = c.queue.shift();
      if (!key) {
        c.busy = false;
        return;
      }
      if (!c.bufs.has(key)) cachePut(c, key, renderKey(ctx, key));
      if (performance.now() - t0 > 8 || (deadline && !deadline.didTimeout && deadline.timeRemaining() < 3)) break;
    }
    next();
  };
  next();
}

/** Asks for buffers ahead of need (live contexts only; offline renders make them on first use). */
function want(ctx: Ctx, keys: string[], front = false): void {
  if (!isLive(ctx)) return;
  const c = cacheOf(ctx);
  const missing = keys.filter((k) => !c.bufs.has(k));
  if (!missing.length) return;
  const rest = c.queue.filter((k) => !missing.includes(k));
  c.queue = front ? [...missing, ...rest] : [...rest, ...missing];
  runQueue(ctx, c);
}

/**
 * True while this station still has strings to render in the background (or has not started on
 * them): the engine schedules further ahead meanwhile.
 */
export function packoutRendering(ctx: Ctx): boolean {
  const c = CACHE.get(ctx);
  return !c || !c.started || c.queue.length > 0;
}

/** Drops queued string renders when switching to another station so idle CPU isn't spent on Packout. */
export function packoutForget(ctx: Ctx): void {
  const c = CACHE.get(ctx);
  if (c) c.queue.length = 0;
}

/**
 * The strings this chapter will reach, queued for idle rendering (V4-16): every strike of the
 * chord shapes' notes first, then the chapter's bass, then the tune's pitches and the notes a
 * hammer-on or slide starts from.
 */
function warmChapter(ctx: Ctx, s: PackoutStep, L: Lineup, songs: Songs): void {
  if (!isLive(ctx)) return;
  const c = cacheOf(ctx);
  c.started = true;
  const chords = [...(s.progA?.chords ?? [s.chord]), ...(s.progB?.chords ?? [])];
  const shapes = new Set<number>();
  const high = new Set<number>();
  const tune = new Set<number>();
  const starts = new Set<number>();
  for (const bar of [...songs.tune.A, ...songs.tune.B]) for (const n of bar) tune.add(n.midi); // what is sung first of all
  for (const ch of chords) {
    for (const m of shapeFor(ch, L.open).notes) if (m !== null) shapes.add(m);
    for (const m of shapeFor(ch, L.open, true).notes) if (m !== null) high.add(m);
    const sc = chordScale(ch);
    for (let m = L.tuneLo; m <= L.tuneHi; m++) if (sc.includes(pc(m))) tune.add(m);
  }
  for (const m of [...shapes, ...tune]) {
    starts.add(m - 1);
    starts.add(m - 2);
  }
  // The thumb's walks between neighbouring chords.
  for (const prog of [s.progA?.chords, s.progB?.chords]) {
    prog?.forEach((ch, i) => {
      const a = shapeFor(ch, L.open), n = shapeFor(prog[(i + 1) % prog.length], L.open);
      const from = a.notes[a.bass], to = n.notes[n.bass];
      if (from !== null && to !== null) for (const x of bassRun(L.open, L.key, from, to) ?? []) shapes.add(x.midi);
    });
  }
  const p = pedalFor(L.open, L.key);
  if (p) shapes.add(p.midi);
  const ok = (m: number): boolean => m >= GUITAR_LO && m <= GUITAR_HI;
  const nv = variants();
  // In order of need: the chord shapes, the bass, the tune, the second guitar, then the notes a slide or hammer-on starts from.
  const order: string[] = [];
  const seen = new Set<string>();
  const add = (k: string): void => {
    if (!seen.has(k)) {
      seen.add(k);
      order.push(k);
    }
  };
  for (let v = 0; v < nv; v++) for (const m of shapes) if (ok(m)) add(gKey(m, v));
  for (let m = BASS_LO; m <= BASS_HI; m += 2) add(`b:${L.upright ? 'u' : 'e'}:${m}`);
  for (let v = 0; v < nv; v++) for (const m of tune) if (ok(m)) add(gKey(m, v));
  for (let v = 0; v < nv; v++) for (const m of high) if (ok(m)) add(gKey(m, v));
  for (let v = 0; v < nv; v++) for (const m of starts) if (ok(m)) add(gKey(m, v));
  // The chapter's set stops at 85 % of the cache (A9), so warming it never pushes out its own first strings.
  const budget = cacheCap() * 0.85;
  let bytes = 0;
  const keep: string[] = [];
  for (const k of order) {
    const b = estimateBytes(ctx, k);
    if (bytes + b > budget) break;
    bytes += b;
    keep.push(k);
  }
  c.protect = new Set(keep);
  // The last chapter's queue is dropped: only this chapter's strings are rendered now.
  c.queue = keep.filter((k) => !c.bufs.has(k));
  runQueue(ctx, c);
}

/** The size a string's buffer will have, before it is rendered (as renderGuitar and renderBass size them). */
function estimateBytes(ctx: Ctx, key: string): number {
  const [kind, a] = key.split(':');
  if (kind === 'g') {
    const base = Number(a);
    const full = clamp(3.4 - (base - 40) * 0.036, 1.9, 3.4);
    const seconds = isMobileDevice() ? Math.min(full, 2.1) : full;
    return Math.floor(renderRate(ctx, isMobileDevice() ? 24000 : 32000) * seconds) * 4;
  }
  return Math.floor(renderRate(ctx, 24000) * 2.0) * 4;
}

/**
 * A buffer for this pitch and strike, and the playback rate that tunes it (within a cent or two of
 * 1.0). On a live context nothing is ever rendered here: a string not rendered yet borrows another
 * strike of the same pitch, then a neighbour a semitone or two away (only in the moments before a
 * chapter's strings are ready), and with nothing near the caller plays a light oscillator pluck.
 * Offline renders (the audit) make the buffer on first use.
 */
function guitarBuffer(ctx: Ctx, midi: number, variant: number): { buffer: AudioBuffer; rate: number } | null {
  const base = clamp(Math.round(midi), GUITAR_LO, GUITAR_HI);
  const rateFor = (b: number): number => Math.pow(2, (midi - b) / 12);
  const c = cacheOf(ctx);
  const key = gKey(base, variant);
  const have = cacheGet(c, key);
  if (have) return { buffer: have, rate: rateFor(base) };
  if (isLive(ctx)) {
    want(ctx, [key], true);
    const nv = variants();
    const near: Array<[number, number]> = [[0, (variant + 1) % nv], [0, (variant + 2) % nv], [1, 0], [-1, 0], [1, 1], [-1, 1], [2, 0], [-2, 0]];
    for (const [d, v] of near) {
      const m = base + d;
      if (m < GUITAR_LO || m > GUITAR_HI) continue;
      const b = cacheGet(c, gKey(m, v));
      if (b) return { buffer: b, rate: rateFor(m) };
    }
    return null;
  }
  const b = renderKey(ctx, key);
  cachePut(c, key, b);
  return { buffer: b, rate: rateFor(base) };
}

function bassBuffer(ctx: Ctx, midi: number, upright: boolean): { buffer: AudioBuffer; rate: number } | null {
  const base = bBase(midi);
  const t = upright ? 'u' : 'e';
  const c = cacheOf(ctx);
  const key = `b:${t}:${base}`;
  const have = cacheGet(c, key);
  if (have) return { buffer: have, rate: Math.pow(2, (midi - base) / 12) };
  if (isLive(ctx)) {
    want(ctx, [key], true);
    for (const d of [2, -2, 4, -4]) {
      const b = cacheGet(c, `b:${t}:${clamp(base + d, BASS_LO, BASS_HI)}`);
      if (b) return { buffer: b, rate: Math.pow(2, (midi - clamp(base + d, BASS_LO, BASS_HI)) / 12) };
    }
    return null;
  }
  const b = renderKey(ctx, key);
  cachePut(c, key, b);
  return { buffer: b, rate: Math.pow(2, (midi - base) / 12) };
}

/* =========================================================================
 * The fretboard: chord shapes on six strings in standard tuning
 * ========================================================================= */

/** Open strings, low to high, in the station's three tunings (V4-19). */
const TUNINGS = {
  std: [40, 45, 50, 55, 59, 64], // EADGBE
  dropD: [38, 45, 50, 55, 59, 64], // DADGBE
  dadgad: [38, 45, 50, 55, 57, 62], // DADGAD
} as const;
type TuningId = keyof typeof TUNINGS;

/** How well a set of open strings rings in a key: the tonic and fifth best, notes outside it worst. */
function droneScore(open: readonly number[], key: number): number {
  const scale = SCALES.major.map((i) => pc(key + i));
  let score = 0;
  for (const m of open) {
    const iv = pc(m - key);
    if (iv === 0) score += 2;
    else if (iv === 7) score += 1.6;
    else if (iv === 4) score += 1;
    else if (scale.includes(pc(m))) score += 0.7;
    else score -= 3;
  }
  return score;
}

/**
 * The chapter's tuning and capo: standard tuning with the capo (0-4) that leaves the most open
 * strings ringing in the key, or, in D, G and E, drop D or DADGAD (capo 2 for E).
 */
function chooseTuning(r: SeededRng, key: number): { tuning: TuningId; capo: number; open: number[] } {
  const alt: Record<number, Array<[TuningId, number]>> = { 2: [['dropD', 0], ['dadgad', 0]], 7: [['dropD', 0], ['dadgad', 0]], 4: [['dropD', 2], ['dadgad', 2]] };
  const std = [0, 1, 2, 3, 4].map((c) => ({ c, score: droneScore(TUNINGS.std.map((m) => m + c), key) - c * 0.35 })).sort((x, y) => y.score - x.score);
  const stdCapo = std[1] && std[0].score - std[1].score < 1 && r.chance(0.3) ? std[1].c : std[0].c;
  const options: Array<{ tuning: TuningId; capo: number; w: number }> = [{ tuning: 'std', capo: stdCapo, w: alt[key] ? 0.5 : 1 }];
  for (const [tuning, capo] of alt[key] ?? []) options.push({ tuning, capo, w: 0.25 });
  let x = r.next() * options.reduce((a, o) => a + o.w, 0);
  let pick = options[0];
  for (const o of options) {
    pick = o;
    if ((x -= o.w) <= 0) break;
  }
  return { tuning: pick.tuning, capo: pick.capo, open: TUNINGS[pick.tuning].map((m) => m + pick.capo) };
}

/** A tonic on the two lowest strings for a pedal (an open string if there is one, else low on the neck). */
function pedalFor(open: readonly number[], key: number): { str: number; midi: number } | null {
  for (let f = 0; f <= 5; f++) {
    for (const str of [0, 1]) if (pc(open[str] + f) === pc(key)) return { str, midi: open[str] + f };
  }
  return null;
}

interface Shape {
  /** MIDI note per string (null = not played). */
  notes: Array<number | null>;
  /** Thumb strings: root, the alternate, and the root's partner for beat three. */
  bass: number;
  alt: number;
  bass2: number;
  /** Finger strings (from the G string up), low to high. */
  fingers: number[];
  pos: number;
}

const SHAPES = new Map<string, Shape>();

/** The chord's third as an interval above the root (0 when it is a sus or power chord). */
function thirdOf(chord: ChordStep): number {
  if (chord.pcs.includes(pc(chord.rootPc + 4))) return 4;
  if (chord.pcs.includes(pc(chord.rootPc + 3))) return 3;
  return 0;
}

/**
 * Finds a playable shape: the root in the bass, the third covered, open strings wherever they are
 * chord tones or the ninth (that is the drone), at most four fretted notes inside a four-fret span.
 * `high` asks for a shape up the neck (the capo'd second guitar).
 */
function shapeFor(chord: ChordStep, OPEN: readonly number[], high = false): Shape {
  const id = `${chord.label}:${OPEN.join(',')}:${high ? 1 : 0}`;
  const known = SHAPES.get(id);
  if (known) return known;
  const root = chord.rootPc;
  const third = thirdOf(chord);
  const allowed = new Set([...chord.pcs, pc(root + 2)]);
  const weight = (p: number): number => {
    const iv = pc(p - root);
    if (third && iv === third) return 3;
    if (iv === 10 || iv === 11 || iv === 9) return chord.pcs.includes(p) ? 2 : 0.6;
    if (iv === 7) return 1.1;
    if (iv === 0) return 1;
    if (iv === 2) return chord.pcs.includes(p) ? 1.6 : 1.1;
    return chord.pcs.includes(p) ? 1.4 : 0;
  };
  let best: Shape | null = null;
  let bestScore = -1e9;
  for (const pos of high ? [5, 7, 4, 9] : [0, 2, 3, 4, 5, 7]) {
    const lo = pos === 0 ? 1 : pos;
    const hi = pos === 0 ? 3 : pos + 3;
    const frets = (): number[] => {
      const out = high ? [] : [0];
      for (let f = lo; f <= hi; f++) out.push(f);
      return out;
    };
    // Root in the bass on string 6, 5 or 4.
    let bassStr = -1;
    let bassNote = 0;
    for (let s = 0; s <= 2 && bassStr < 0; s++) {
      for (const f of frets()) {
        if (pc(OPEN[s] + f) === root) {
          bassStr = s;
          bassNote = OPEN[s] + f;
          break;
        }
      }
    }
    if (bassStr < 0) continue;
    const notes: Array<number | null> = OPEN.map(() => null);
    notes[bassStr] = bassNote;
    let score = 0;
    let fretted = bassNote > OPEN[bassStr] ? 1 : 0;
    let opens = bassNote === OPEN[bassStr] ? 1 : 0;
    for (let s = bassStr + 1; s < 6; s++) {
      let pick: number | null = null;
      let pickScore = -1e9;
      for (const f of frets()) {
        const m = OPEN[s] + f;
        if (!allowed.has(pc(m))) continue;
        let sc = weight(pc(m));
        if (f === 0) sc += pos === 0 ? 0.5 : 1.3;
        if (notes.includes(m)) sc -= 2.2;
        if (pc(m) === root && s < 3) sc -= 0.3;
        if (sc > pickScore) {
          pickScore = sc;
          pick = m;
        }
      }
      if (pick === null) {
        if (s < 5) score -= 2;
        continue;
      }
      notes[s] = pick;
      score += pickScore;
      if (pick === OPEN[s]) opens++;
      else fretted++;
    }
    const pcsIn = notes.filter((m): m is number => m !== null).map(pc);
    if (third && !pcsIn.includes(pc(root + third))) score -= 4;
    if (fretted > 4) score -= (fretted - 4) * 2.5;
    score += opens * (high ? 0.4 : 0.7) - pos * 0.22;
    if (score > bestScore) {
      // Thumb: the root, then the next string up that holds the fifth (or the third) as the alternate.
      let alt = bassStr + 1;
      for (const s of [bassStr + 2, bassStr + 1]) {
        if (s <= 3 && notes[s] !== null && pc(notes[s]! - root) === 7) alt = s;
      }
      if (alt > 3 || notes[alt] === null) alt = Math.min(3, bassStr + 1);
      const bass2 = bassStr === 0 && notes[1] !== null && alt !== 1 ? 1 : bassStr;
      const fingers = [3, 4, 5].filter((s) => s !== alt && notes[s] !== null);
      bestScore = score;
      best = { notes, bass: bassStr, alt, bass2, fingers, pos };
    }
  }
  if (!best) {
    // Fallback: the chord's own voicing on the top strings, the root on the A string.
    const notes: Array<number | null> = OPEN.map(() => null);
    notes[1] = OPEN[1] + pc(root - OPEN[1]);
    const v = chord.voicing.slice(-3);
    v.forEach((m, i) => (notes[3 + i] = clamp(m, OPEN[3] + i * 4, OPEN[5] + 12)));
    best = { notes, bass: 1, alt: 3, bass2: 1, fingers: [4, 5], pos: 5 };
  }
  if (SHAPES.size > 400) SHAPES.clear();
  SHAPES.set(id, best);
  return best;
}

/* =========================================================================
 * The room: an empty house, half packed
 * ========================================================================= */

const ROOMS = new WeakMap<AudioNode, AudioNode>();

/** Input for `out` that passes the note dry and adds the house's early reflections. */
function room(ctx: Ctx, out: AudioNode, amount: number): AudioNode {
  const known = ROOMS.get(out);
  if (known) return known;
  const input = ctx.createGain();
  input.connect(out);
  const hp = filt(ctx, 'highpass', 180);
  const lp = filt(ctx, 'lowpass', 4300, 0.5);
  input.connect(hp);
  hp.connect(lp);
  // Bare walls, a bare floor, a ceiling: 9 to 48 ms, alternating sides, and one late slap across the room.
  const taps: Array<[number, number, number]> = [
    [0.0093, 0.3, -0.5], [0.0141, 0.26, 0.55], [0.0197, 0.21, -0.25], [0.0263, 0.18, 0.42],
    [0.0347, 0.14, -0.6], [0.0478, 0.11, 0.6], [0.0712, 0.07, -0.1],
  ];
  for (const [t, g, p] of taps) {
    const d = ctx.createDelay(0.1);
    d.delayTime.value = t;
    const gn = ctx.createGain();
    gn.gain.value = g * amount;
    const pan = ctx.createStereoPanner();
    pan.pan.value = p;
    lp.connect(d);
    d.connect(gn);
    gn.connect(pan);
    pan.connect(out);
  }
  ROOMS.set(out, input);
  return input;
}

const HUMS = new WeakMap<AudioNode, AudioNode>();

/** The humming comes from the next room: a soft low-pass in front of the vocals. */
function humOut(ctx: Ctx, out: AudioNode): AudioNode {
  const known = HUMS.get(out);
  if (known) return known;
  const lp = filt(ctx, 'lowpass', 1700, 0.5);
  lp.connect(out);
  HUMS.set(out, lp);
  return lp;
}

/* =========================================================================
 * Guitar voices
 * ========================================================================= */

interface Ring {
  amp: GainNode;
  lp: BiquadFilterNode;
  /** Each source with the time it is set to stop. */
  srcs: Array<{ node: AudioBufferSourceNode; stop: number }>;
  end: number;
  midi: number;
}

/** Brings a source's stop forward (never later than it was set), tolerating one already ended (A2). */
function stopBy(x: { node: AudioBufferSourceNode; stop: number }, at: number): void {
  if (at >= x.stop) return;
  x.stop = at;
  try {
    x.node.stop(at);
  } catch {
    /* already stopped */
  }
}

interface StringOpts {
  /** How long the note rings before it is let go (seconds). */
  ring?: number;
  /** Palm-muted. */
  damp?: boolean;
  /** 0..1 tone (fingers on the string's sweet spot vs near the bridge). */
  bright?: number;
  pan?: number;
  /** Hammer on (or pull off, when lower) to this pitch after `hammerAt` seconds. */
  hammerTo?: number;
  hammerAt?: number;
  /** Slide in from this pitch over `slideDur` seconds. */
  slideFrom?: number;
  slideDur?: number;
  /** Which of the pitch's three strikes (V4-16). */
  variant?: number;
  /** White noise for the fret tap and the finger-damp thump. */
  noise?: AudioBuffer;
}

/**
 * Stand-in for a string whose buffer is still being rendered (only the first moments after play
 * starts): a triangle and its octave under a closing lowpass, no buffers involved.
 */
function playPluckFallback(ctx: Ctx, out: AudioNode, midi: number, t: number, vel: number, ring: number, bass: boolean, pan = 0): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const lp = filt(ctx, 'lowpass', bass ? 900 : 3200, 0.6);
  lp.frequency.setValueAtTime(bass ? 900 : 1600 + vel * 2600, t);
  lp.frequency.setTargetAtTime(bass ? 260 : 700, t + 0.005, bass ? 0.25 : 0.18);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime((bass ? 0.5 : 0.22) * vel, t + 0.003);
  a.gain.setTargetAtTime(0.0001, t + 0.01, Math.max(0.12, ring * 0.35));
  const stop = t + Math.max(0.12, ring * 0.35) * 6;
  for (const [mult, type, g] of [[1, 'triangle', 1], [2, 'sine', bass ? 0.2 : 0.35]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = type;
    o.frequency.value = f * mult;
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og).connect(lp);
    o.start(t);
    o.stop(stop);
  }
  lp.connect(a).connect(v.to(out, pan));
}

/** How long a string takes to stop under a finger: 45-110 ms, the low strings slower (V4-18). */
const dampSec = (midi: number): number => clamp(0.11 - (midi - 40) * 0.0016, 0.045, 0.11);

/** A short burst of band-passed noise: a fret tap (bright) or the soft thump of a damping finger (dark). */
function tick(ctx: Ctx, out: AudioNode, noise: AudioBuffer, t: number, level: number, hz: number, sec: number, pan: number): void {
  const v = new Voice(ctx);
  const src = noiseSrc(v, ctx, noise, t, sec + 0.01);
  const bp = filt(ctx, hz < 500 ? 'lowpass' : 'bandpass', hz, hz < 500 ? 0.7 : 1.3);
  const a = ctx.createGain();
  a.gain.setValueAtTime(level, t);
  // A decay that works at any level (an exponential ramp to 0.0001 would rise from a very soft tick, M5).
  a.gain.setTargetAtTime(0, t, sec / 5);
  src.connect(bp).connect(a).connect(v.to(out, pan));
}

/**
 * One plucked note on one string. The string's previous note is damped as the finger lands (a
 * 45-110 ms decay under a closing low-pass, with a soft thump), not cut. A hammer-on or pull-off
 * crossfades into the new pitch's own strike (a fret tap on a hammer-on), not a jump in speed.
 */
function playString(ctx: Ctx, out: AudioNode, rings: Map<string, Ring>, ringKey: string, midi: number, t: number, vel: number, o: StringOpts = {}): void {
  if (vel <= 0.005) return;
  const variant = o.variant ?? 0;
  const startMidi = o.slideFrom ?? midi;
  const got = guitarBuffer(ctx, startMidi, variant);
  if (!got) {
    playPluckFallback(ctx, out, midi, t, vel, o.damp ? 0.2 : o.ring ?? 2.5, false, o.pan ?? 0);
    return;
  }
  const prev = rings.get(ringKey);
  if (prev && prev.end > t) {
    const d = dampSec(prev.midi);
    prev.amp.gain.cancelScheduledValues(t);
    prev.amp.gain.setTargetAtTime(0, t, d / 3.5);
    prev.lp.frequency.cancelScheduledValues(t);
    prev.lp.frequency.setTargetAtTime(380, t, d / 4);
    for (const x of prev.srcs) stopBy(x, Math.max(t, Math.min(prev.end, t + d * 2.2)));
    const ringing = prev.end - t > 0.3;
    prev.end = t;
    if (o.noise && ringing) tick(ctx, out, o.noise, t - 0.004, 0.0035 * vel, 260, 0.025, o.pan ?? 0);
  }
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = got.buffer;
  const rate = got.rate * jitter(0.0012);
  src.playbackRate.setValueAtTime(rate, t);
  let topRate = rate;
  if (o.slideFrom !== undefined && o.slideFrom !== midi) {
    const to = rate * Math.pow(2, (midi - o.slideFrom) / 12);
    const sd = o.slideDur ?? 0.09;
    src.playbackRate.setValueAtTime(rate, t + 0.025);
    src.playbackRate.linearRampToValueAtTime(to, t + 0.025 + sd);
    topRate = Math.max(rate, to);
  }
  const bright = clamp(o.bright ?? 0.55, 0, 1);
  // Soft plucks are much darker than firm ones.
  const cut = o.damp ? 900 + vel * 900 : (1500 + Math.pow(vel, 1.5) * 7200) * (0.6 + bright * 0.8);
  const lp = filt(ctx, 'lowpass', cut, 0.5);
  const sg = ctx.createGain();
  const amp = ctx.createGain();
  const level = 0.5 * vel * jitter(0.05);
  amp.gain.setValueAtTime(level, t);
  src.connect(sg).connect(lp);
  src.start(t);
  /** Sources and when each stops: the first strike stops just after a hammer-on's crossfade (A2). */
  let srcStop = Infinity;
  let s2: AudioBufferSourceNode | null = null;
  let maxLen = got.buffer.duration / topRate - 0.02;
  let endMidi = midi;
  if (o.hammerTo !== undefined && o.hammerTo !== midi) {
    const ht = t + (o.hammerAt ?? 0.08);
    const pull = o.hammerTo < midi;
    const dest = guitarBuffer(ctx, o.hammerTo, (variant + 1) % variants());
    if (dest) {
      const off = pull ? 0.004 : 0.012; // a pull-off plucks the string; a hammer-on has no flesh in it
      s2 = v.src(ctx.createBufferSource());
      s2.buffer = dest.buffer;
      s2.playbackRate.value = dest.rate * jitter(0.0012);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0, ht);
      g2.gain.linearRampToValueAtTime(pull ? 0.9 : 0.78, ht + 0.007);
      sg.gain.setValueAtTime(1, ht);
      sg.gain.linearRampToValueAtTime(0, ht + 0.01);
      s2.connect(g2).connect(lp);
      s2.start(ht, off);
      srcStop = ht + 0.03;
      maxLen = ht - t + (dest.buffer.duration - off) / s2.playbackRate.value - 0.02;
      if (!pull && o.noise) tick(ctx, out, o.noise, ht, 0.006 * vel, 1900, 0.012, o.pan ?? 0);
    } else {
      src.playbackRate.setValueAtTime(rate * Math.pow(2, (o.hammerTo - startMidi) / 12), ht);
      maxLen = got.buffer.duration / (rate * Math.pow(2, Math.max(0, o.hammerTo - startMidi) / 12)) - 0.02;
    }
    lp.frequency.setValueAtTime(cut, ht);
    lp.frequency.linearRampToValueAtTime(cut * (pull ? 1.12 : 0.9), ht + 0.01);
    endMidi = o.hammerTo;
  }
  const ring = o.damp ? Math.min(o.ring ?? 0.2, 0.22) : o.ring ?? 2.5;
  amp.gain.setTargetAtTime(0.0001, t + ring, o.damp ? 0.035 : 0.22);
  const end = Math.min(t + ring + (o.damp ? 0.2 : 1.2), t + maxLen);
  lp.connect(amp).connect(v.to(out, o.pan ?? 0));
  const srcs: Ring['srcs'] = [{ node: src, stop: Math.min(srcStop, end) }];
  if (s2) srcs.push({ node: s2, stop: end });
  for (const x of srcs) x.node.stop(x.stop);
  rings.set(ringKey, { amp, lp, srcs, end, midi: endMidi });
}

const GBUS = new WeakMap<AudioNode, Map<number, AudioNode>>();

/**
 * The guitar's own body (V4-17): dry strings into a steel-string body (V4-02), a little gentle
 * compression, then the empty house. `variant` 1 is the second guitar, a different instrument.
 */
function guitarBus(ctx: Ctx, out: AudioNode, roomAmount: number, variant = 0): AudioNode {
  let m = GBUS.get(out);
  if (!m) GBUS.set(out, (m = new Map()));
  const known = m.get(variant);
  if (known) return known;
  const input = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 10;
  comp.ratio.value = 2;
  comp.attack.value = 0.012;
  comp.release.value = 0.22;
  const makeup = ctx.createGain();
  makeup.gain.value = 1.12;
  input.connect(convolver(ctx, bodyIR(ctx, 'steel', variant))).connect(comp).connect(makeup).connect(room(ctx, out, roomAmount));
  m.set(variant, input);
  return input;
}

/** Natural harmonic: a pure, glassy note that rings long (the string touched over a fret wire). */
function playHarmonic(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  for (const [mult, g, tau] of [[1, 1, 1.4], [2, 0.12, 0.5], [3, 0.04, 0.25]] as const) {
    const o = v.src(ctx.createOscillator());
    o.frequency.value = f * mult;
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(0.16 * vel * g, t + 0.004);
    a.gain.setTargetAtTime(0.0001, t + 0.01, tau);
    o.connect(a).connect(dest);
    o.start(t);
    o.stop(t + tau * 6);
  }
  const tick = noiseSrc(v, ctx, buffers.white, t, 0.02);
  const bp = filt(ctx, 'bandpass', 3200, 1.2);
  const ta = ctx.createGain();
  ta.gain.setValueAtTime(0.025 * vel, t);
  ta.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
  tick.connect(bp).connect(ta).connect(dest);
}

/** A wound string under a sliding finger: a short, quiet squeak. */
function playSqueak(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, pan: number): void {
  const v = new Voice(ctx);
  const src = noiseSrc(v, ctx, buffers.white, t, 0.16);
  const bp = filt(ctx, 'bandpass', 1300, 7);
  bp.frequency.setValueAtTime(1300, t);
  bp.frequency.exponentialRampToValueAtTime(2900, t + 0.12);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(level, t + 0.03);
  a.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  src.connect(bp).connect(a).connect(v.to(out, pan));
}

/* =========================================================================
 * Bass
 * ========================================================================= */

function playBass(ctx: Ctx, out: AudioNode, rings: Map<string, Ring>, midi: number, t: number, dur: number, vel: number, upright: boolean, slideFrom?: number): void {
  if (vel <= 0.005) return;
  const got = bassBuffer(ctx, midi, upright);
  if (!got) {
    playPluckFallback(ctx, out, midi, t, vel, dur, true);
    return;
  }
  const prev = rings.get('bass');
  if (prev && prev.end > t) {
    prev.amp.gain.cancelScheduledValues(t);
    prev.amp.gain.setTargetAtTime(0, t, 0.02);
    for (const x of prev.srcs) stopBy(x, t + 0.12);
    prev.end = t;
  }
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = got.buffer;
  if (slideFrom !== undefined && slideFrom !== midi) {
    src.playbackRate.setValueAtTime(got.rate * Math.pow(2, clamp(slideFrom - midi, -3, 3) / 12), t);
    src.playbackRate.setTargetAtTime(got.rate, t + 0.02, 0.035);
  } else src.playbackRate.value = got.rate;
  const lp = filt(ctx, 'lowpass', (upright ? 750 : 600) + vel * (upright ? 1000 : 700), 0.55);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(1.2 * vel * jitter(0.05), t);
  amp.gain.setTargetAtTime(0.0001, t + Math.max(0.08, dur), upright ? 0.06 : 0.09);
  const end = Math.min(t + dur + 0.45, t + got.buffer.duration / got.rate - 0.02);
  src.connect(lp).connect(amp).connect(v.to(out));
  src.start(t);
  src.stop(end);
  rings.set('bass', { amp, lp, srcs: [{ node: src, stop: end }], end, midi });
}

/* =========================================================================
 * Guests: cello, reed, glockenspiel; and the humming from the next room
 * ========================================================================= */

const WAVES = new WeakMap<Ctx, Map<string, PeriodicWave>>();

function wave(ctx: Ctx, id: 'bow' | 'reed'): PeriodicWave {
  let m = WAVES.get(ctx);
  if (!m) WAVES.set(ctx, (m = new Map()));
  let w = m.get(id);
  if (w) return w;
  const K = id === 'bow' ? 26 : 18;
  const re = new Float32Array(K + 1);
  const im = new Float32Array(K + 1);
  for (let k = 1; k <= K; k++) {
    const a = id === 'bow'
      ? Math.pow(k, -1.05) * Math.exp(-k / 20) * (1 - 0.18 * Math.sin(k * 1.3))
      : (k <= 5 ? Math.pow(k, -0.55) : Math.pow(5, -0.55) * Math.pow(k / 5, -1.9)) * (k % 2 === 0 ? 0.78 : 1);
    const ph = k * k * 0.37;
    re[k] = a * Math.cos(ph);
    im[k] = a * Math.sin(ph);
  }
  w = ctx.createPeriodicWave(re, im);
  m.set(id, w);
  return w;
}

/** Solo cello: a bowed spectrum through body formants, a slow bow, and vibrato that arrives late. */
function playCello(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, dur: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  const atk = clamp(dur * 0.3, 0.12, 0.32);
  const end = t + dur;
  const body = filt(ctx, 'highpass', 65);
  const f1 = filt(ctx, 'peaking', 260, 1.4, 5);
  const f2 = filt(ctx, 'peaking', 1150, 1.3, 3.5);
  const lp = filt(ctx, 'lowpass', 2600 + vel * 1400, 0.6);
  body.connect(f1).connect(f2).connect(lp);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.linearRampToValueAtTime(0.19 * vel, t + atk);
  amp.gain.setValueAtTime(0.19 * vel, Math.max(t + atk, end - 0.05));
  amp.gain.setTargetAtTime(0.0001, end, 0.12);
  lp.connect(amp).connect(dest);
  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 5.1 * jitter(0.06);
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, t);
  vd.gain.setValueAtTime(0, t + 0.22);
  vd.gain.linearRampToValueAtTime(11, t + 0.6);
  vib.connect(vd);
  for (const cents of [-3, 4]) {
    const o = v.src(ctx.createOscillator());
    o.setPeriodicWave(wave(ctx, 'bow'));
    o.frequency.value = f;
    o.detune.value = cents;
    vd.connect(o.detune);
    const g = ctx.createGain();
    g.gain.value = 0.5;
    o.connect(g).connect(body);
    o.start(t);
    o.stop(end + 0.7);
  }
  vib.start(t);
  vib.stop(end + 0.7);
  // Rosin.
  const hiss = noiseSrc(v, ctx, buffers.pink, t, dur + 0.3);
  const hb = filt(ctx, 'bandpass', 2400, 1.1);
  const ha = ctx.createGain();
  ha.gain.setValueAtTime(0.0001, t);
  ha.gain.linearRampToValueAtTime(0.012 * vel, t + atk * 0.6);
  ha.gain.setTargetAtTime(0.0001, end, 0.1);
  hiss.connect(hb).connect(ha).connect(dest);
}

/** A free-reed melody (harmonica-like): a rich reed spectrum, a scoop into the note, breath, hand tremolo on long notes. */
function playReed(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, dur: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  const end = t + dur;
  const o = v.src(ctx.createOscillator());
  o.setPeriodicWave(wave(ctx, 'reed'));
  o.frequency.setValueAtTime(f * Math.pow(2, -38 / 1200), t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.075);
  const nasal = filt(ctx, 'peaking', 1500, 1.6, 4.5);
  const lp = filt(ctx, 'lowpass', 3000 + vel * 1500, 0.6);
  const hp = filt(ctx, 'highpass', 220);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.linearRampToValueAtTime(0.13 * vel, t + 0.045);
  amp.gain.setValueAtTime(0.13 * vel, Math.max(t + 0.05, end - 0.04));
  amp.gain.setTargetAtTime(0.0001, end, 0.07);
  o.connect(hp).connect(nasal).connect(lp).connect(amp);
  if (dur > 0.6) {
    // Cupped hands, slowly.
    const trem = ctx.createGain();
    trem.gain.value = 1;
    const l = v.src(ctx.createOscillator());
    l.frequency.value = 5.2;
    const ld = ctx.createGain();
    ld.gain.setValueAtTime(0, t);
    ld.gain.setValueAtTime(0, t + 0.3);
    ld.gain.linearRampToValueAtTime(0.16, t + 0.7);
    l.connect(ld).connect(trem.gain);
    l.start(t);
    l.stop(end + 0.4);
    amp.connect(trem).connect(dest);
  } else amp.connect(dest);
  o.start(t);
  o.stop(end + 0.4);
  const air = noiseSrc(v, ctx, buffers.pink, t, dur + 0.2);
  const ab = filt(ctx, 'bandpass', 1800, 1.4);
  const aa = ctx.createGain();
  aa.gain.setValueAtTime(0.0001, t);
  aa.gain.linearRampToValueAtTime(0.014 * vel, t + 0.03);
  aa.gain.setTargetAtTime(0.0001, end, 0.06);
  air.connect(ab).connect(aa).connect(dest);
}

/** Glockenspiel from the kids' room: a free steel bar (partials at 1, 2.76, 5.40) and a light mallet. */
function playGlock(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  for (const [mult, g, tau] of [[1, 1, 0.75], [2.756, 0.22, 0.2], [5.404, 0.06, 0.06]] as const) {
    if (f * mult > 15000) continue;
    const o = v.src(ctx.createOscillator());
    o.frequency.value = f * mult;
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(0.11 * vel * g, t + 0.002);
    a.gain.setTargetAtTime(0.0001, t + 0.004, tau);
    o.connect(a).connect(dest);
    o.start(t);
    o.stop(t + tau * 6);
  }
  const click = noiseSrc(v, ctx, buffers.white, t, 0.01);
  const cb = filt(ctx, 'bandpass', 5200, 1.5);
  const ca = ctx.createGain();
  ca.gain.setValueAtTime(0.02 * vel, t);
  ca.gain.exponentialRampToValueAtTime(0.0001, t + 0.008);
  click.connect(cb).connect(ca).connect(dest);
}

/* =========================================================================
 * Percussion: cajón, a knuckle on a cardboard box, and the shared shaker / brushes / felt kick
 * ========================================================================= */

function playCajon(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, kind: 'bass' | 'slap' | 'ghost', pan: number): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  if (kind === 'bass') {
    const o = v.src(ctx.createOscillator());
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(56, t + 0.05);
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(0.8 * level, t + 0.004);
    a.gain.setTargetAtTime(0.0001, t + 0.02, 0.09);
    o.connect(a).connect(dest);
    o.start(t);
    o.stop(t + 0.6);
    const n = noiseSrc(v, ctx, buffers.white, t, 0.06);
    const nl = filt(ctx, 'lowpass', 420, 0.8);
    const na = ctx.createGain();
    na.gain.setValueAtTime(0.35 * level, t);
    na.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(nl).connect(na).connect(dest);
    return;
  }
  const ghost = kind === 'ghost';
  const n = noiseSrc(v, ctx, buffers.white, t, 0.22);
  const hp = filt(ctx, 'highpass', ghost ? 700 : 950);
  const bp = filt(ctx, 'peaking', 2500, 0.8, 5);
  const lp = filt(ctx, 'lowpass', ghost ? 3200 : 6200, 0.6);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime((ghost ? 0.3 : 0.75) * level, t + 0.002);
  a.gain.setTargetAtTime(0.0001, t + 0.004, ghost ? 0.025 : 0.05);
  n.connect(hp).connect(bp).connect(lp).connect(a).connect(dest);
  // The snare wires behind the front plate.
  const w = noiseSrc(v, ctx, buffers.white, t, 0.22);
  const wb = filt(ctx, 'bandpass', 4300, 1.6);
  const wa = ctx.createGain();
  wa.gain.setValueAtTime(0.0001, t + 0.004);
  wa.gain.linearRampToValueAtTime((ghost ? 0.06 : 0.18) * level, t + 0.012);
  wa.gain.setTargetAtTime(0.0001, t + 0.02, 0.06);
  w.connect(wb).connect(wa).connect(dest);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(230, t);
  o.frequency.exponentialRampToValueAtTime(190, t + 0.04);
  const oa = ctx.createGain();
  oa.gain.setValueAtTime((ghost ? 0.12 : 0.3) * level, t);
  oa.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(oa).connect(dest);
  o.start(t);
  o.stop(t + 0.09);
}

/** A knuckle on a taped cardboard box: dull, papery, with the box's own boom. */
function playBoxKnock(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const n = noiseSrc(v, ctx, buffers.white, t, 0.1);
  const bp = filt(ctx, 'bandpass', 340 * jitter(0.05), 2.2);
  const lp = filt(ctx, 'lowpass', 1500, 0.6);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(1.1 * level, t + 0.002);
  a.gain.setTargetAtTime(0.0001, t + 0.004, 0.03);
  n.connect(bp).connect(lp).connect(a).connect(dest);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(150 * jitter(0.04), t);
  o.frequency.exponentialRampToValueAtTime(118, t + 0.06);
  const oa = ctx.createGain();
  oa.gain.setValueAtTime(0.0001, t);
  oa.gain.linearRampToValueAtTime(0.42 * level, t + 0.003);
  oa.gain.setTargetAtTime(0.0001, t + 0.006, 0.04);
  o.connect(oa).connect(dest);
  o.start(t);
  o.stop(t + 0.25);
}

/** Somewhere in the house, a strip of packing tape comes off the roll. */
function playTape(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, pan: number): void {
  const v = new Voice(ctx);
  const dur = 0.62;
  const n = noiseSrc(v, ctx, buffers.white, t, dur + 0.05);
  const bp = filt(ctx, 'bandpass', 1500, 1.8);
  bp.frequency.setValueAtTime(1200, t);
  bp.frequency.linearRampToValueAtTime(2300, t + dur);
  const crackle = ctx.createGain();
  crackle.gain.value = 0.55;
  const l = v.src(ctx.createOscillator());
  l.frequency.setValueAtTime(48, t);
  l.frequency.linearRampToValueAtTime(76, t + dur);
  const ld = ctx.createGain();
  ld.gain.value = 0.45;
  l.connect(ld).connect(crackle.gain);
  l.start(t);
  l.stop(t + dur + 0.05);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(level, t + 0.08);
  a.gain.setValueAtTime(level, t + dur - 0.1);
  a.gain.linearRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(crackle).connect(a).connect(v.to(out, pan));
}

/* =========================================================================
 * The chapter's line-up and tune
 * ========================================================================= */

type Guest = 'cello' | 'reed' | 'glock' | 'guitar';

interface Lineup {
  second: 'strum' | 'capo';
  guest: Guest;
  kit: 'cajon' | 'brushes';
  upright: boolean;
  /** Where the off-beat eighth falls (0.5 straight; 2/3 in the 6/8 and 12/8 patterns). */
  lilt: number;
  /** Fingerpicking patterns (PATTERNS): the first half of the chapter, and the second. */
  pick: number;
  pickB: number;
  /** And the one for the bar that turns the phrase round. */
  turn: number;
  palm: boolean;
  /** Solo guitar for the whole chapter (V4-20): at most a sparse bass and brushes, late. */
  solo: boolean;
  soloBand: boolean;
  /** Tuning, capo, and the open strings they give (V4-19). */
  tuning: TuningId;
  capo: number;
  open: number[];
  key: number;
  /** The thumb holds the tonic under the IV, the ii and a sus V in the quiet sections. */
  pedal: boolean;
  /** The "box count" knocks and the tape (at most once a chapter), and the kids' glockenspiel. */
  box: boolean;
  kids: boolean;
  tuneLo: number;
  tuneHi: number;
}

interface Band {
  chapter: number;
  lineup: Lineup;
  songs: Songs;
  rings: Map<string, Ring>;
  lastShape: Shape | null;
  /** The last strike played on each string (never the same twice running, V4-16). */
  strikes: Map<string, number>;
}

/**
 * Fingerpicking patterns (V4-19), in eighths from the downbeat: the thumb as [eighth, string
 * (0 root, 1 alternate, 2 the root's partner), velocity], the fingers as [eighth, slot (0 the
 * highest finger string), velocity]. The last two are 6/8 and 12/8: their eighths are the
 * triplets of a beat (0, 0.5 and 1 land on its thirds once the lilt is 2/3).
 */
interface Pattern {
  thumb: Array<[number, 0 | 1 | 2, number]>;
  fingers: Array<[number, number, number]>;
}
const TRAVIS_THUMB: Pattern['thumb'] = [[0, 0, 0.74], [2, 1, 0.56], [4, 2, 0.64], [6, 1, 0.56]];
const PATTERNS: Pattern[] = [
  // Travis picking, the classic.
  { thumb: TRAVIS_THUMB, fingers: [[0, 0, 0.52], [3, 1, 0.46], [5, 0, 0.48], [7, 1, 0.42]] },
  // Travis, an inner string on the and-of-one.
  { thumb: TRAVIS_THUMB, fingers: [[1, 2, 0.42], [3, 1, 0.46], [5, 0, 0.5], [7, 1, 0.42]] },
  // Travis, busy.
  { thumb: TRAVIS_THUMB, fingers: [[0, 0, 0.5], [1, 1, 0.4], [3, 2, 0.42], [4, 0, 0.44], [5, 1, 0.42], [7, 2, 0.38]] },
  // Cotten: pinches on one and three, a finger on the and-of-one, -three and -four.
  { thumb: TRAVIS_THUMB, fingers: [[0, 0, 0.5], [1, 1, 0.4], [4, 0, 0.48], [5, 2, 0.4], [7, 1, 0.42]] },
  // A forward roll over a 3+3+2 thumb.
  { thumb: [[0, 0, 0.74], [3, 1, 0.58], [6, 2, 0.62]], fingers: [[1, 2, 0.42], [2, 1, 0.44], [4, 2, 0.4], [5, 0, 0.5], [7, 1, 0.42]] },
  // A sparse arpeggio.
  { thumb: [[0, 0, 0.72], [4, 1, 0.58]], fingers: [[2, 2, 0.42], [3, 1, 0.44], [6, 0, 0.48]] },
  // A ballad: up the strings and back over a half-time thumb.
  { thumb: [[0, 0, 0.72], [4, 2, 0.6]], fingers: [[1, 2, 0.4], [2, 1, 0.42], [3, 0, 0.48], [5, 2, 0.38], [6, 1, 0.42], [7, 0, 0.4]] },
  // Freight Train drive.
  { thumb: TRAVIS_THUMB, fingers: [[1, 0, 0.46], [3, 1, 0.44], [4, 0, 0.4], [5, 0, 0.48], [7, 2, 0.38]] },
  // 6/8 lullaby: the bass on one and four, the fingers rolling up and back between.
  { thumb: [[0, 0, 0.7], [4, 1, 0.58]], fingers: [[0.5, 2, 0.38], [1, 1, 0.4], [2, 0, 0.48], [2.5, 1, 0.38], [3, 2, 0.36], [4.5, 2, 0.38], [5, 1, 0.4], [6, 0, 0.46], [6.5, 1, 0.38], [7, 2, 0.36]] },
  // 12/8 rolling, a bass on every beat.
  { thumb: [[0, 0, 0.72], [2, 1, 0.56], [4, 2, 0.64], [6, 1, 0.56]], fingers: [[0.5, 1, 0.38], [1, 0, 0.46], [2.5, 1, 0.38], [3, 2, 0.36], [4.5, 1, 0.38], [5, 0, 0.46], [6.5, 1, 0.38], [7, 2, 0.36]] },
];
const TRIPLET_PATTERNS = [8, 9];
const EVEN_PATTERNS = [0, 1, 2, 3, 4, 5, 6, 7];

/** A pattern that is neither of the chapter's two (or, in 6/8 and 12/8, the other of the pair). */
function turnFor(pool: number[], a: number, b: number): number {
  const others = pool.filter((x) => x !== a && x !== b);
  return others.length ? others[(a * 3 + b) % others.length] : pool.find((x) => x !== b) ?? b;
}

function band(s: PackoutStep): Band {
  const mem = s.mem as { packout?: Band };
  const b = mem.packout;
  if (b && b.chapter === s.chapterIndex) return b;
  const r = new SeededRng(`${s.seeds.chords}:packout:lineup:${s.chapterIndex}`);
  const rp = new SeededRng(`${s.seeds.melody}:packout:guest:${s.chapterIndex}`);
  const rd = new SeededRng(`${s.seeds.drums}:packout:kit:${s.chapterIndex}`);
  // One chapter in three is solo guitar (M3): chapter 1 or 2 of each three, fixed per cable code, so
  // the first chapter always has the band and any 3-chapter stretch has exactly one solo.
  const soloSlot = new SeededRng(`${s.seeds.chords}:packout:solo`).int(1, 2);
  const solo = s.chapterIndex % 3 === soloSlot;
  const trip = r.chance(0.2);
  const pool = trip ? TRIPLET_PATTERNS : EVEN_PATTERNS;
  const pick = r.pick(pool);
  const others = pool.filter((x) => x !== pick);
  const pickB = r.chance(0.6) ? r.pick(others) : pick;
  const key = s.progA?.rootKey ?? s.chord.rootPc;
  const tun = chooseTuning(r, key);
  // The guest: another guitar or the cello most of the time, the reed and the glockenspiel rarely (V4-20).
  const gx = rp.next() * 9;
  const guest: Guest = s.chapterIndex === 0 ? (gx < 5 ? 'guitar' : 'cello') : gx < 4 ? 'guitar' : gx < 7 ? 'cello' : gx < 8 ? 'reed' : 'glock';
  const tuneLo = clamp(tun.open[5] - 2, 62, 66);
  const lineup: Lineup = {
    second: r.chance(0.55) ? 'strum' : 'capo',
    guest,
    kit: rd.chance(0.62) ? 'cajon' : 'brushes',
    upright: r.chance(0.55),
    lilt: trip ? 2 / 3 : rd.range(0.5, 0.555),
    pick,
    pickB,
    turn: turnFor(pool, pick, pickB),
    palm: r.chance(0.6),
    solo,
    soloBand: rd.chance(0.5),
    tuning: tun.tuning,
    capo: tun.capo,
    open: tun.open,
    key,
    pedal: r.chance(0.4),
    box: rd.chance(0.5),
    kids: rp.chance(0.3),
    tuneLo,
    tuneHi: tuneLo + 15,
  };
  const songs = songsFor(s, lineup);
  const next: Band = { chapter: s.chapterIndex, lineup, songs, rings: b?.rings ?? new Map(), lastShape: b?.lastShape ?? null, strikes: b?.strikes ?? new Map() };
  mem.packout = next;
  warmChapter(s.ctx, s, lineup, songs);
  return next;
}

/** The next strike for a string: never the one it just played. */
function strikeFor(b: Band, key: string, salt: number): number {
  const last = b.strikes.get(key);
  const n = variants();
  // Three strikes: the next one or the one after; two: they alternate.
  const v = last === undefined ? salt % n : n === 2 ? (last + 1) % 2 : (last + 1 + (salt & 1)) % n;
  b.strikes.set(key, v);
  return v;
}

interface MelNote {
  /** Start, in eighths from the downbeat (fractions are sixteenths). */
  at: number;
  /** Length in eighths. */
  len: number;
  midi: number;
  vel: number;
  /** Played only when the melody intensity is above this. */
  rank: number;
  slide: boolean;
}

/** The notes a tune may use over this chord: its own tones, the ninth, and the sixth (major) or eleventh (minor). */
function chordScale(chord: ChordStep): number[] {
  const r = chord.rootPc;
  const minor = thirdOf(chord) === 3;
  return Array.from(new Set([...chord.pcs, pc(r + 2), pc(r + (minor ? 5 : 9))]));
}

function nearestIn(pcs: number[], near: number, lo: number, hi: number): number {
  let best = clamp(near, lo, hi);
  let bestD = 1e9;
  for (let m = lo; m <= hi; m++) {
    if (!pcs.includes(pc(m))) continue;
    const d = Math.abs(m - near);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/** One note of a written idea: start and length in eighths, and the scale steps up or down from the note before. */
type Idea = Array<[number, number, number]>;

/**
 * Two-bar ideas a tune is made from: a call and its reply. Each has a rhythm worth remembering and a shape
 * (the steps), which the chords then bend as little as they can.
 */
const IDEAS: Array<[Idea, Idea]> = [
  [[[0, 3, 0], [3, 1, 1], [4, 3, 1], [7, 1, -1]], [[0, 3, -1], [3, 1, -1], [4, 4, 1]]],
  [[[1, 1, 0], [2, 1, 1], [3, 3, 1], [6, 2, -1]], [[0, 3, -1], [4, 3, 2]]],
  [[[0, 2, 0], [2, 1, 2], [3, 3, -1], [6, 1, -1], [7, 1, 1]], [[0, 4, 1], [6, 1, -2], [7, 1, 1]]],
  [[[0, 1, 0], [1, 1, 1], [2, 4, 2], [6, 2, -1]], [[0, 3, -1], [3, 4, -1]]],
  [[[2, 1, 0], [3, 1, 1], [4, 4, 2]], [[1, 1, -1], [2, 1, -1], [3, 5, 1]]],
  [[[0, 3, 0], [3, 3, -1], [6, 2, 2]], [[0, 3, 1], [3, 1, -1], [4, 3, -1]]],
  [[[0, 2, 0], [2, 1, -1], [3, 1, 1], [4, 3, 3]], [[0, 2, -1], [2, 2, -1], [4, 3, -1]]],
  [[[0, 6, 0], [6, 1, 1], [7, 1, 1]], [[0, 3, 1], [3, 1, -2], [4, 4, -1]]],
];
/** The fourth bar: the reply turned into a question. */
const HALFWAY: Idea[] = [[[0, 2, 1], [2, 4, -1]], [[0, 3, -1], [3, 3, 1]], [[1, 1, 1], [2, 5, 1]]];
/** The last bar: home, with room after it. */
const HOME: Idea[] = [[[0, 2, -1], [2, 5, -1]], [[0, 6, -1]], [[0, 1, 1], [1, 1, -1], [2, 5, -1]]];
/** How high each bar of the eight sits in the tune's range: two arches, the second one higher, its top in the sixth bar. */
const ARCH = [0.36, 0.44, 0.42, 0.36, 0.6, 0.8, 0.5, 0.26];

/** The notes that sound right over a chord in this key: the key's own, less any that rub against a borrowed chord. */
function keyNotes(chord: ChordStep, key: number): number[] {
  // Over the flat six and the flat seven the scale's own seventh is flat too.
  const flat = [8, 10].includes(pc(chord.rootPc - key));
  const scale = SCALES.major.map((x) => pc(key + (flat && x === 11 ? 10 : x)));
  const borrowed = chord.pcs.filter((x) => !scale.includes(x));
  return Array.from(new Set([...scale.filter((x) => !borrowed.some((y) => pc(x - y) === 1 || pc(y - x) === 1)), ...chord.pcs]));
}

/**
 * The cheapest way through a row of notes: `cands[i]` the pitches note i may take, `node` what each costs by
 * itself, `edge` what a move from one to the next costs (Viterbi).
 */
function bestPath(cands: number[][], node: (i: number, m: number) => number, edge: (i: number, from: number, to: number) => number): number[] {
  let cost = cands[0].map((m) => node(0, m));
  const back: number[][] = [];
  for (let i = 1; i < cands.length; i++) {
    const from: number[] = [];
    const next = cands[i].map((m, k) => {
      let best = Infinity;
      cands[i - 1].forEach((q, h) => {
        const c = cost[h] + edge(i, q, m);
        if (c < best) {
          best = c;
          from[k] = h;
        }
      });
      return best + node(i, m);
    });
    back.push(from);
    cost = next;
  }
  let k = cost.indexOf(Math.min(...cost));
  const out = [cands[cands.length - 1][k]];
  for (let i = cands.length - 1; i > 0; i--) {
    k = back[i - 1][k];
    out.unshift(cands[i - 1][k]);
  }
  return out;
}

/**
 * A tune, written whole over its progression (one per bank and chapter, the same for a cable code every time):
 * an idea and its reply, the idea again ending on a question, a second idea that climbs to the top of the tune,
 * then the first once more and home. The rhythm and the shape of an idea come back as they were; the pitches
 * are the smoothest line through the chords that keeps to that shape.
 */
function writeTune(seed: string, chords: readonly ChordStep[], lo: number, hi: number, key: number): MelNote[][] {
  const r = new SeededRng(seed);
  const n = chords.length;
  const a = r.pick(IDEAS);
  const c = r.pick(IDEAS.filter((x) => x !== a));
  const half = r.pick(HALFWAY);
  const home = r.pick(HOME);
  const bars = chords.map((_, i): Idea => (i === n - 1 ? home : i === 3 ? half : i === 4 || i === 5 ? c[i - 4] : a[i % 2]));
  const row = bars.flatMap((idea, bar) => idea.map(([at, len, step], k) => ({ bar, at, len, step, end: k === idea.length - 1 })));
  const rub = row.map(() => r.int(0, 1e6)); // a little chance in every choice, so no two codes sing the same line
  const cands = row.map((x) => {
    const ok = keyNotes(chords[x.bar], key);
    return Array.from({ length: hi - lo + 1 }, (_, k) => lo + k).filter((m) => ok.includes(pc(m)));
  });
  const node = (i: number, m: number): number => {
    const x = row[i];
    const ch = chords[x.bar];
    const inChord = ch.pcs.includes(pc(m));
    const held = x.len >= 3 || x.at % 4 === 0;
    let cost = Math.abs(m - (lo + (hi - lo) * ARCH[x.bar % 8])) * 0.2 + ((rub[i] + m * 7919) % 97) / 97 * 0.9;
    if (held && !inChord) cost += pc(m - ch.rootPc) === 2 ? 1 : 4.5;
    if (held && ch.pcs.some((y) => pc(m - y) === 1)) cost += 4; // a semitone over a chord tone, held
    if (held && pc(m - ch.rootPc) === thirdOf(ch)) cost -= 0.5;
    if (m > hi - 3 && x.bar !== 5) cost += 1.6; // the top is kept for the sixth bar
    if (x.end && x.bar === n - 1) cost += pc(m) === pc(key) ? 0 : ch.pcs.includes(pc(key)) ? 30 : inChord ? 0 : 6;
    if (x.end && x.bar === 3) cost += [2, 7, 11].includes(pc(m - key)) ? 0 : 1.6; // a question does not end at home
    return cost;
  };
  const edge = (i: number, from: number, to: number): number => {
    const semis = to - from;
    const steps = Math.round((semis * 7) / 12);
    const wide = Math.abs(semis);
    return Math.abs(steps - row[i].step) * (row[i].at === 0 ? 0.6 : 1.3) + (wide > 7 ? (wide - 7) * 1.5 : 0) + (wide === 6 ? 2 : 0) + (wide === 0 && row[i].step !== 0 ? 0.8 : 0);
  };
  const line = bestPath(cands, node, edge);
  const out: MelNote[][] = chords.map(() => []);
  row.forEach((x, i) => {
    const strong = x.at % 4 === 0 || x.len >= 3;
    const up = i > 0 ? line[i] - line[i - 1] : 0;
    out[x.bar].push({
      at: x.at, len: x.len, midi: line[i],
      // Higher is a little louder, as a hand plays it.
      vel: (strong ? 0.78 : 0.64) * (0.93 + 0.16 * ((line[i] - lo) / (hi - lo))) * r.range(0.96, 1.04),
      rank: strong || x.at % 2 === 0 ? 0 : 0.3,
      slide: up >= 2 && up <= 4 && strong && r.chance(0.35),
    });
  });
  // Pickups into the third and the seventh bar, and out of the last back to the top, once the band is up.
  for (const bar of [3, n - 1]) {
    const last = out[bar][out[bar].length - 1];
    const next = out[(bar + 1) % n][0];
    if (!last || !next || last.at + last.len > 7 || next.at > 0) continue;
    const ok = keyNotes(chords[bar], key);
    const m = nearestIn(ok, next.midi + (last.midi > next.midi ? 2 : -2), lo, hi);
    out[bar].push({ at: 7, len: 1, midi: m, vel: 0.56, rank: 0.45, slide: false });
  }
  return out;
}

/** A cello note: when it starts and how long it is held, in eighths. */
interface LongNote {
  at: number;
  len: number;
  midi: number;
}

/**
 * The cello's own line under a tune: one or two long notes a bar, moving by step where it can and against the
 * tune where it cannot, on the thirds and sevenths that say which chord this is, and never on the tune's own note.
 */
function writeUnder(seed: string, chords: readonly ChordStep[], tune: MelNote[][]): LongNote[][] {
  const r = new SeededRng(seed);
  const n = chords.length;
  // Two notes where the tune holds still, one where it is busy; the last bar is one long one.
  const row = chords.flatMap((_, bar) => (bar < n - 1 && r.chance(tune[bar].length <= 3 ? 0.7 : 0.3) ? [{ bar, at: 0, len: 4 }, { bar, at: 4, len: 4 }] : [{ bar, at: 0, len: 8 }]));
  const over = row.map((x) => {
    const before = tune[x.bar].filter((t) => t.at <= x.at + 1);
    return (before[before.length - 1] ?? tune[x.bar][0]).midi;
  });
  const cands = row.map((x) => Array.from({ length: 20 }, (_, k) => 48 + k).filter((m) => chords[x.bar].pcs.includes(pc(m))));
  const line = bestPath(cands, (i, m) => {
    const iv = pc(m - chords[row[i].bar].rootPc);
    let cost = Math.abs(m - (54 + 5 * ARCH[row[i].bar % 8])) * 0.12;
    if (pc(m) === pc(over[i])) cost += 1.8;
    if (over[i] - m < 4) cost += 3;
    if (iv === thirdOf(chords[row[i].bar]) || iv === 10 || iv === 11) cost -= 0.6;
    else if (iv === 0) cost += 0.5; // the thumb and the bass have the root
    return cost;
  }, (i, from, to) => {
    const d = Math.abs(to - from);
    const same = Math.sign(to - from) === Math.sign(over[i] - over[i - 1]) && d > 0;
    return (d === 0 ? 1.1 : d <= 2 ? 0 : d <= 5 ? 0.5 * (d - 2) : 0.6 * d) + (same ? 0.4 : 0);
  });
  const out: LongNote[][] = chords.map(() => []);
  row.forEach((x, i) => {
    const prev = out[x.bar][out[x.bar].length - 1];
    if (prev && prev.midi === line[i]) prev.len += x.len;
    else out[x.bar].push({ at: x.at, len: x.len, midi: line[i] });
  });
  return out;
}

/** The chapter's tunes and the cello's lines under them, one of each per bank. */
interface Songs {
  tune: { A: MelNote[][]; B: MelNote[][] };
  under: { A: LongNote[][]; B: LongNote[][] };
}

function songsFor(s: PackoutStep, L: { tuneLo: number; tuneHi: number; key: number }): Songs {
  const write = (bank: 'A' | 'B'): { tune: MelNote[][]; under: LongNote[][] } => {
    const chords = (bank === 'A' ? s.progA : s.progB)?.chords ?? Array.from({ length: 8 }, () => s.chord);
    const tune = writeTune(`${s.seeds.melody}:packout:song:${s.chapterIndex}:${bank}`, chords, L.tuneLo, L.tuneHi, L.key);
    return { tune, under: writeUnder(`${s.seeds.melody}:packout:under:${s.chapterIndex}:${bank}`, chords, tune) };
  };
  const a = write('A'), b = write('B');
  return { tune: { A: a.tune, B: b.tune }, under: { A: a.under, B: b.under } };
}

/**
 * The thumb's walk from one chord's root to the next: the two scale notes under (or over) the new root, on
 * the low strings. Null when the roots are the same or a step apart, or the hand cannot reach.
 */
function bassRun(open: readonly number[], key: number, from: number, to: number): Array<{ str: number; midi: number }> | null {
  if (Math.abs(to - from) < 3 || Math.abs(to - from) > 9) return null;
  const scale = SCALES.major.map((x) => pc(key + x));
  const dir = to > from ? -1 : 1;
  const out: Array<{ str: number; midi: number }> = [];
  for (let m = to + dir; out.length < 2 && Math.abs(m - to) < 5; m += dir) {
    if (!scale.includes(pc(m))) continue;
    const str = [2, 1, 0].find((x) => m - open[x] >= 0 && m - open[x] <= 4);
    if (str === undefined) return null;
    out.unshift({ str, midi: m });
  }
  return out.length === 2 ? out : null;
}

/* =========================================================================
 * Drum lanes (16ths): X accent, x normal, o soft, - ghost
 * ========================================================================= */

const VEL: Record<string, number> = { X: 1, x: 0.78, o: 0.55, '-': 0.3 };

interface Kit {
  b: string;
  s: string;
  g: string;
  q: string;
}

const CAJON: Kit[] = [
  { b: 'X.......o.......', s: '................', g: '................', q: '..o...o...o...o.' },
  { b: 'X.........x.....', s: '....X.......X...', g: '................', q: '..x...x...x...x.' },
  { b: 'X.........x.....', s: '....X.......X...', g: '..-....-..-...-.', q: 'o-x-o-x-o-x-o-x-' },
  { b: 'X.....x...x.....', s: '....X.......X..-', g: '.--.-.-..-.--.-.', q: '-oxo-oxo-oxo-oxo' },
];
const KNOCKS = 'X...x...x...x...';
const KNOCKS_LAST = 'X...x...x.......';

/* =========================================================================
 * The bar
 * ========================================================================= */

/** A note for the guitar this bar, collected first and scheduled in the order it sounds. */
interface Pluck {
  e: number;
  t: number;
  str: number;
  key: string;
  midi: number;
  vel: number;
  o: StringOpts;
  out: AudioNode;
  kind: 'thumb' | 'finger' | 'mel';
}

/** The highest of the top strings that can play a tune note near the hand's position (null: none can). */
function melodyString(open: readonly number[], shape: Shape, m: number): number | null {
  const strs = shape.alt === 3 || shape.bass2 === 3 ? [5, 4] : [5, 4, 3];
  let best: number | null = null;
  let bestScore = -1e9;
  for (const str of strs) {
    const f = m - open[str];
    if (f < 0 || f > 15) continue;
    const sc = str * 1.2 - Math.abs(f - shape.pos) * 0.35 + (f === 0 ? 0.8 : 0) - (f > 12 ? 1.5 : 0);
    if (sc > bestScore) {
      bestScore = sc;
      best = str;
    }
  }
  return best;
}

/** The station's hook (StyleSpec.combo). Plans and schedules a whole bar on its downbeat. */
export function packoutStep(s: PackoutStep): void {
  if (s.step !== 0) return;
  const b = band(s);
  const L = b.lineup;
  const { ctx, mix, buffers, I } = s;
  const beat = s.six * 4;
  const t0 = Math.max(s.time, 0.004);
  /** Eighths from the downbeat to seconds; off-beat eighths lilt a little. */
  const at = (e: number): number => {
    const bt = Math.floor(e / 2);
    const r = e - bt * 2;
    const frac = r < 1 ? r * L.lilt : L.lilt + (r - 1) * (1 - L.lilt);
    return t0 + beat * (bt + frac);
  };
  const human = (ms: number): number => Math.max(0, (Math.random() - 0.3) * ms * 0.001);
  const barSec = beat * 4;

  const sec = s.section;
  const intro = sec === 'intro';
  const outro = sec === 'outro';
  const bd = sec === 'breakdown';
  const build = sec === 'build' || sec === 'build2';
  const peak = sec === 'peak' || sec === 'peak2';
  const groove = sec === 'grooveA' || sec === 'grooveB';
  const bankB = sec === 'breakdown' || sec === 'grooveB' || sec === 'build2';
  const laterHalf = bankB || sec === 'peak2';
  const lastBar = s.barInSection === s.sectionBars - 1;
  const bars = Math.max(1, s.phraseBars);
  // The guitar alone: the first half of the intro (four bars at most) and the second half of the outro.
  const alone = (intro && s.barInSection < Math.min(4, Math.ceil(s.sectionBars / 2))) || (outro && s.barInSection >= Math.floor(s.sectionBars / 2));
  const outroFirst = outro && !alone;
  const auto = s.cfg.drumPattern === 'auto';
  // Handover Note: in the sprint's last quarter-minute the second guitar leaves and the bass holds roots.
  const thin = (s.handover ?? 1) < 0.5;
  // A solo chapter (V4-20): a sparse bass and brushes may join late in the peaks, nothing else.
  const soloLate = L.solo && L.soloBand && peak && s.barInSection >= 4;
  const r = new SeededRng(`${s.seeds.chords}:packout:bar:${s.chapterIndex}:${s.absBar}`);
  const rm = new SeededRng(`${s.seeds.melody}:packout:bar:${s.chapterIndex}:${s.absBar}`);
  const rd = new SeededRng(`${s.seeds.drums}:packout:bar:${s.chapterIndex}:${s.absBar}`);

  const drumsOut = room(ctx, mix.drums, 0.85);
  const bassOut = room(ctx, mix.bass, 0.3);
  const gOut = guitarBus(ctx, mix.chords, 0.75);
  const g2Out = guitarBus(ctx, mix.chords, 0.75, 1);
  const melodyOut = room(ctx, mix.melody, 0.7);
  const gMelOut = guitarBus(ctx, mix.melody, 0.7);
  const vocalsOut = room(ctx, humOut(ctx, mix.vocals), 0.6);
  const fxOut = room(ctx, mix.fx, 0.9);

  const open = L.open;
  const shape = shapeFor(s.chord, open);
  const notes = shape.notes;
  // A close-miked guitar: the strings sit close together, a little left of centre (V4-17).
  const gPan = (str: number): number => -0.08 + (str - 2.5) * 0.02;
  // The phrase breathes: a little louder through its middle (V4-18).
  const swell = 0.95 + 0.08 * Math.sin((Math.PI * ((s.barInPhrase % bars) + 0.5)) / bars);
  // The chapter's last bar slows to a stop: the beats spread out and the bar ends on a held chord.
  const rit = outro && lastBar ? 0.14 : 0;
  // With nobody to keep time for, the guitar leans back at the end of each half phrase.
  const lean = !rit && (alone || bd) && s.barInPhrase % 4 === 3 ? 0.028 : 0;
  const tt = (e: number): number => {
    const x = at(e) - t0;
    return t0 + x * (1 + ((rit + lean * (x / barSec)) * x) / barSec);
  };
  // One player (V4-18): the thumb steady, the fingers a touch behind it, the tune placed with care.
  const jit = (kind: Pluck['kind']): number => (kind === 'thumb' ? (Math.random() - 0.5) * 0.003 : kind === 'finger' ? Math.random() * 0.007 : 0.001 + Math.random() * 0.004);
  const plucks: Pluck[] = [];

  // A pedal (V4-19): the thumb keeps the tonic under the IV, the ii and a sus V while it is quiet.
  let walked = false; // the thumb walked into the next chord: the bass player leaves that to it
  const degree = pc(s.chord.rootPc - L.key);
  const pedalOn = L.pedal && (intro || groove || outro || alone) && (degree === 5 || degree === 2 || (degree === 7 && s.chord.quality === 'sus4'));
  const pedal = pedalOn ? pedalFor(open, L.key) : null;

  /* ---------------- The guitar ---------------- */
  // Alone, or barely moving in the breakdown, the guitar is played closer, so the quiet parts stay within the focus range.
  const gv = (0.5 + 0.5 * I.chords) * (bd ? 1.22 : alone || outroFirst ? 1.24 : 0.85) * swell;
  // Who has the tune is settled further down; where the guitar sings, the fingers under it play softer.
  const sings = I.melody > 0.02 && !alone;
  if (I.chords > 0.02) {
    const palm = L.palm && (groove || peak || build) && !alone;
    const thumbRing = palm ? 0.16 : alone || bd ? beat * 3.5 : beat * 1.6;
    const thumb = (e: number, str: number, vel: number): void => {
      let st = str;
      let m = notes[str];
      if (pedal && (str === shape.bass || str === shape.bass2) && pedal.str !== shape.alt) {
        st = pedal.str;
        m = pedal.midi;
      }
      if (m === null) return;
      plucks.push({ e, t: 0, str: st, key: `g${st}`, midi: m, vel: vel * gv, o: { damp: palm, ring: rit ? beat * 4 : thumbRing, bright: 0.42, pan: gPan(st) }, out: gOut, kind: 'thumb' });
    };
    /** A finger on one of the treble strings (slot 0 = the highest); `hammer` semitones below, then hammered on. */
    const finger = (e: number, slot: number, vel: number, hammer = 0): void => {
      const f = shape.fingers;
      if (!f.length) return;
      const str = f[clamp(f.length - 1 - slot, 0, f.length - 1)];
      const m = notes[str];
      if (m === null) return;
      plucks.push({
        e, t: 0, str, key: `g${str}`, midi: m - hammer, vel: vel * gv * (sings ? 0.86 : 1), out: gOut, kind: 'finger',
        o: { ring: beat * 2.5, bright: 0.58, pan: gPan(str), hammerTo: hammer ? m : undefined, hammerAt: beat * 0.22 },
      });
    };
    // Fret squeak when the hand moves up or down the neck.
    if (b.lastShape && Math.abs(b.lastShape.pos - shape.pos) >= 2 && r.chance(0.45) && !intro) {
      playSqueak(ctx, gOut, buffers, t0 - 0.07, 0.012 * gv, gPan(1));
    }
    b.lastShape = shape;

    /** The chord opened slowly from the bass up, at the top of a half phrase. */
    const roll = (vel: number): void => [2, 1, 0].forEach((slot, k) => {
      if (slot < shape.fingers.length) finger(0.09 + k * 0.1, slot, vel * (0.86 + 0.07 * k));
    });
    const opening = s.barInPhrase % 4 === 0;
    if (bd) {
      if (opening) roll(0.4);
      // The breakdown: the guitar barely moves. A low string rings, a harmonic or two, a single inner note.
      thumb(0, shape.bass, s.barInPhrase % 2 === 0 ? 0.62 : 0.5);
      if (r.chance(0.6)) finger(3, 1, 0.42);
      if (s.barInPhrase % 2 === 1) harmonics(4, 0.7);
      else if (r.chance(0.5)) finger(7, 0, 0.36);
    } else if (alone || outroFirst) {
      // One guitar, unhurried: thumb on one and three, a pinch, fingers on the and-of-two and the and-of-four.
      thumb(0, shape.bass, 0.74);
      thumb(4, s.barInPhrase % 2 ? shape.bass2 : shape.alt, 0.58);
      if (opening) roll(0.5);
      else finger(0, 0, 0.5);
      finger(3, 1, 0.46);
      const lastSlot = r.chance(0.5) ? 0 : 2;
      if (r.chance(0.35)) finger(5, 2, 0.34);
      finger(7, lastSlot, 0.42);
    } else {
      // The fourth bar turns round on another pattern, so the hand does not run on like a machine.
      const main = laterHalf ? L.pickB : L.pick;
      const pat = PATTERNS[s.barInPhrase % 8 === 3 ? L.turn : main];
      const seq = [shape.bass, shape.alt, shape.bass2];
      // Into some changes of chord the thumb walks: two scale notes up or down to the new root.
      const nextShape = shapeFor(s.nextChord, open);
      const fromRoot = notes[shape.bass], toRoot = nextShape.notes[nextShape.bass];
      const run = !pedal && !lastBar && L.lilt < 0.6 && fromRoot !== null && toRoot !== null ? bassRun(open, L.key, fromRoot, toRoot) : null;
      walked = !!run && r.chance(s.barInPhrase % 2 ? 0.6 : 0.25);
      for (const [e, w, vel] of pat.thumb) if (!walked || e < 6) thumb(e, seq[w], vel);
      if (walked) run!.forEach((n, k) => plucks.push({ e: 6 + k, t: 0, str: n.str, key: `g${n.str}`, midi: n.midi, vel: (0.56 + 0.06 * k) * gv, o: { damp: palm, ring: beat * 0.55, bright: 0.45, pan: gPan(n.str) }, out: gOut, kind: 'thumb' }));
      // One hammer-on a bar at most: the ninth onto the third.
      const third = thirdOf(s.chord);
      const hammerAt = (groove || peak) && third && r.chance(peak ? 0.55 : 0.35) ? r.pick(pat.fingers.map(([e]) => e)) : -1;
      // Sixteenth pickups when the band is in full flow.
      let pickupLate = false;
      let pickupEarly = false;
      if ((build || peak) && I.chords > 0.6 && !L.solo) {
        pickupLate = r.chance(0.6);
        pickupEarly = build && s.barInSection >= s.sectionBars / 2 && r.chance(0.6);
      }
      if (pickupLate) finger(6.5, 1, 0.34);
      if (pickupEarly) finger(2.5, 2, 0.3);
      for (const [e, slot, vel] of pat.fingers) {
        if (e === hammerAt) {
          const f = shape.fingers;
          const str = f[clamp(f.length - 1 - slot, 0, f.length - 1)];
          const m = str !== undefined ? notes[str] : null;
          if (m !== null && m !== undefined && pc(m - s.chord.rootPc) === third) {
            finger(e, slot, vel, third === 4 ? 2 : 1);
            continue;
          }
        }
        finger(e, slot, vel);
      }
    }

    // Natural harmonics at a section's end (and the very last bar), let ring into the next.
    if (lastBar && !bd && !build && contrastOk()) harmonics(6, 0.85);
  }

  function contrastOk(): boolean {
    return s.cfg.journey > 0.12 || outro;
  }

  function harmonics(e: number, vel: number): void {
    const target = lastBar ? s.nextChord : s.chord;
    const cand: number[] = [];
    for (const o of open) {
      for (const h of [12, 19, 24]) if (target.pcs.includes(pc(o + h)) && o + h >= 57 && o + h <= 88) cand.push(o + h);
    }
    const picks = Array.from(new Set(cand)).sort((x, y) => x - y).slice(-4);
    const chosen = picks.filter((_, i) => i % 2 === (r.chance(0.5) ? 0 : 1) || picks.length <= 2).slice(0, 3);
    chosen.forEach((m, i) => playHarmonic(ctx, gOut, buffers, m, tt(e) + i * 0.035, vel * gv, gPan(3 + i)));
  }

  /* ---------------- The tune: who plays it this bar ---------------- */
  const bank = bankB ? 'B' : 'A';
  const tuneOf = (): MelNote[] => b.songs.tune[bank][s.barInPhrase % b.songs.tune[bank].length];
  const guest: Guest = L.solo ? 'guitar' : L.guest;
  const mv = 0.62 + 0.38 * I.melody;
  let gtrTune = 0;
  let guestPart: 'none' | 'line' | 'longs' | 'glock' | 'under' = 'none';
  if (I.melody > 0.02) {
    // The breakdown: the guitar alone sings the tune, softly, over its ringing low string.
    if (bd) gtrTune = 0.74;
    else if (intro) gtrTune = alone ? 0 : 0.68;
    else if (outro) gtrTune = alone ? 0 : 0.64;
    else if (build) {
      const late = s.barInSection >= Math.floor(s.sectionBars / 2) || s.sectionBars <= 4;
      if (guest === 'reed' && late) guestPart = 'longs';
      else gtrTune = 0.61;
      if (guest === 'cello' && late) guestPart = 'under'; // the cello comes in under the tune, and stays for the peak
    } else if (peak) {
      if (guest === 'guitar') gtrTune = 0.63;
      else if (guest === 'glock') {
        gtrTune = 0.6;
        guestPart = 'glock';
      } else {
        guestPart = guest === 'cello' ? 'under' : 'line';
        if (guest === 'cello') gtrTune = 0.64; // the guitar keeps singing; the cello moves underneath
      }
    } else gtrTune = 0.62;
  }
  const kept = I.melody > 0.02 ? tuneOf().filter((n) => n.rank <= clamp(I.melody * 1.15, 0, 1)) : [];

  /* ---------------- The tune inside the fingerpicking (V4-19) ---------------- */
  // The top two or three strings carry the tune, as part of the same hand; the fingers make room for it.
  // The tune follows the Melody slider alone (A3): with Chords at 0 the hand still plays it.
  if (gtrTune > 0 && kept.length) {
    const mel: Pluck[] = [];
    const skip = new Set<number>();
    kept.forEach((n, idx) => {
      if (skip.has(idx)) return;
      let m = n.midi;
      let str = melodyString(open, shape, m);
      if (str === null && m + 12 <= L.tuneHi + 5) str = melodyString(open, shape, (m += 12));
      if (str === null) return;
      const fret = m - open[str];
      const slide = n.slide && fret >= 2;
      const o: StringOpts = {
        ring: Math.max(beat * 0.6, (n.len / 2) * beat * 1.1) * (fret === 0 ? 1.4 : 1), bright: 0.62, pan: gPan(str),
        slideFrom: slide ? m - 2 : undefined, slideDur: beat * 0.16,
      };
      // A gentle hammer-on or pull-off into the next note when it is close on the same string.
      const nx = kept[idx + 1];
      if (nx && !slide && nx.at - n.at <= 1) {
        const d = nx.midi - n.midi;
        if (Math.abs(d) >= 1 && Math.abs(d) <= 2 && nx.midi - open[str] >= 0 && rm.chance(d < 0 ? 0.4 : 0.3)) {
          o.hammerTo = m + d;
          o.hammerAt = tt(nx.at) - tt(n.at);
          o.ring = Math.max(o.ring ?? 0, (nx.at - n.at + nx.len) / 2 * beat);
          skip.add(idx + 1);
        }
      }
      mel.push({ e: n.at, t: 0, str, key: `g${str}`, midi: m, vel: n.vel * gtrTune * mv, o, out: gMelOut, kind: 'mel' });
    });
    // While a tune note sounds, no accompanying finger plays on its string or above it.
    const spans = mel.map((p, k) => ({ p, from: p.e, to: mel[k + 1]?.e ?? 8, top: p.o.hammerTo ?? p.midi }));
    for (let k = plucks.length - 1; k >= 0; k--) {
      const f = plucks[k];
      if (f.kind !== 'finger') continue;
      const over = spans.find((sp) => f.e >= sp.from - 0.01 && f.e < sp.to);
      if (over && (over.p.str === f.str || f.midi >= Math.min(over.p.midi, over.top))) plucks.splice(k, 1);
    }
    plucks.push(...mel);
  }

  // Schedule the guitar in the order it sounds: a new note on a string damps the one before it.
  for (const pl of plucks) pl.t = tt(pl.e) + jit(pl.kind);
  for (const pl of plucks) {
    // On a pinch the thumb lands a hair ahead of the fingers.
    if (pl.kind === 'thumb' && plucks.some((q) => q.kind !== 'thumb' && Math.abs(q.e - pl.e) < 0.01)) pl.t -= 0.003;
    pl.t = Math.max(t0, pl.t);
  }
  plucks.sort((x, y) => x.t - y.t);
  for (const pl of plucks) {
    if (rit && pl.t - t0 > beat * 3.3) continue;
    pl.o.variant = strikeFor(b, pl.key, s.absBar * 13 + Math.round(pl.e * 2));
    pl.o.noise = buffers.white;
    playString(ctx, pl.out, b.rings, pl.key, pl.midi, pl.t, pl.vel, pl.o);
  }

  /* ---------------- The second guitar ---------------- */
  const secondIn = !L.solo && !thin && I.chords > 0.35 && (peak || build || (sec === 'grooveB' && s.barInSection >= s.phraseBars));
  if (secondIn) {
    const sv = 0.27 * (0.4 + 0.6 * I.chords);
    const play = (str: number, m: number, t: number, vel: number, o: StringOpts): void => {
      const key = `s${str}`;
      playString(ctx, g2Out, b.rings, key, m, t, vel, { ...o, variant: strikeFor(b, key, s.absBar * 7 + str) });
    };
    if (L.second === 'strum') {
      // A soft strum on the top four strings: down, down-up, up-down-up.
      const strum = (e: number, down: boolean, vel: number): void => {
        const strs = down ? [2, 3, 4, 5] : [5, 4, 3];
        strs.forEach((str, i) => {
          const m = notes[str];
          if (m === null) return;
          play(str, m, at(e) + i * (down ? 0.011 : 0.008) + human(5), vel * (1 - i * 0.07), { ring: beat * 1.2, bright: down ? 0.35 : 0.5, pan: 0.3 + (str - 3) * 0.02 });
        });
      };
      const pattern: Array<[number, boolean, number]> = build && s.barInSection < s.sectionBars / 2
        ? [[0, true, 1], [4, true, 0.8]]
        : [[0, true, 1], [2, true, 0.75], [3, false, 0.6], [5, false, 0.62], [6, true, 0.8], [7, false, 0.55]];
      for (const [e, down, vel] of pattern) strum(e, down, sv * vel);
    } else {
      // Capo'd high up the neck: a ringing eighth-note arpeggio.
      const hs = shapeFor(s.chord, open, true);
      const strs = [2, 3, 4, 5].filter((x) => hs.notes[x] !== null);
      if (strs.length) {
        const order = [0, 1, 2, 3, 2, 1, 2, 3];
        order.forEach((o, e) => {
          const str = strs[o % strs.length];
          play(str, hs.notes[str]!, at(e) + human(6), sv * (e % 2 ? 0.66 : 0.82), { ring: beat * 2, bright: 0.68, pan: 0.32 + (str - 3) * 0.02 });
        });
      }
    }
  }

  // The last peak, when the guitar has the tune: the second guitar joins it on the strong notes, a third to a sixth below.
  if (sec === 'peak2' && gtrTune > 0 && guest === 'guitar' && !L.solo && !thin && I.melody > 0.35) {
    for (const n of kept) {
      if (n.len < 2) continue;
      const own = s.chord.pcs.filter((x) => pc(x) !== pc(n.midi));
      const m = own.length ? nearestIn(own, n.midi - 5, n.midi - 9, n.midi - 3) : 0;
      if (!m || !own.includes(pc(m)) || m < GUITAR_LO) continue;
      playString(ctx, guitarBus(ctx, mix.melody, 0.7, 1), b.rings, 'h', m, at(n.at) + 0.006 + human(5), n.vel * 0.34 * mv, { ring: Math.max(beat * 0.7, (n.len / 2) * beat), bright: 0.5, pan: 0.26, variant: strikeFor(b, 'h', s.absBar + n.at), noise: buffers.white });
    }
  }

  /* ---------------- The bass ---------------- */
  const bassIn = L.solo ? soloLate : !intro && !bd && !(outro && alone);
  if (I.bass > 0.04 && bassIn) {
    const bv = 0.55 + 0.45 * I.bass;
    const low = (m: number): number => {
      let n = m;
      while (n > 45) n -= 12;
      return n;
    };
    const root = low(pedal ? L.key + 48 : s.chord.rootMidi);
    const fifth = root + 7 > 50 ? root - 5 : root + 7;
    const nextRoot = low(s.nextChord.rootMidi);
    const lastB = b.rings.get('bass');
    if (L.solo) {
      // Late in a solo chapter: one soft root a bar, left to ring.
      playBass(ctx, bassOut, b.rings, root, at(0) + human(4), beat * 3.2, bv * 0.6, L.upright);
    } else if (build && !thin && s.barInSection >= s.sectionBars - 2) {
      // The lift: a pedal of eighths on the root.
      for (let e = 0; e < 8; e++) playBass(ctx, bassOut, b.rings, root, at(e) + human(4), beat * 0.42, bv * (e % 2 ? 0.55 : 0.72), L.upright);
    } else if (outro || thin || pedal) {
      playBass(ctx, bassOut, b.rings, root, at(0), beat * 3.5, bv * 0.7, L.upright);
    } else {
      playBass(ctx, bassOut, b.rings, root, at(0) + human(4), beat * 1.6, bv * 0.82, L.upright, lastB && r.chance(0.3) ? root - 2 : undefined);
      if (peak && r.chance(0.5)) playBass(ctx, bassOut, b.rings, root, at(3) + human(4), beat * 0.4, bv * 0.5, L.upright);
      playBass(ctx, bassOut, b.rings, fifth, at(4) + human(4), beat * 1.3, bv * 0.7, L.upright);
      if (!walked && nextRoot !== root && r.chance(peak ? 0.7 : 0.45)) {
        const approach = nextRoot > root ? nextRoot - (r.chance(0.5) ? 1 : 2) : nextRoot + (r.chance(0.5) ? 1 : 2);
        playBass(ctx, bassOut, b.rings, approach, at(7) + human(4), beat * 0.45, bv * 0.55, L.upright);
      } else if (peak && !walked) playBass(ctx, bassOut, b.rings, root + 12 <= 52 ? root + 12 : fifth, at(6) + human(4), beat * 0.9, bv * 0.5, L.upright);
    }
  }

  /* ---------------- Percussion ---------------- */
  if (auto && s.tier > 0) {
    const dyn = 0.55 + 0.45 * I.drums;
    if (L.solo) {
      // Late in a solo chapter: brushes, barely there, on two and four.
      if (soloLate) {
        playBrushSnare(ctx, drumsOut, at(2) + human(7), 0.42 * dyn, 0.08);
        playBrushSnare(ctx, drumsOut, at(6) + human(7), 0.4 * dyn, 0.08);
      }
    } else if (bd) {
      // The box count, in half the chapters and softly: a knuckle on a cardboard box, one to four.
      if (L.box) {
        const lane = lastBar ? KNOCKS_LAST : KNOCKS;
        for (let st = 0; st < 16; st++) {
          const v = VEL[lane[st]] ?? 0;
          if (v > 0) playBoxKnock(ctx, drumsOut, buffers, at(st / 2) + human(8), v * dyn * 0.5, -0.18 + (st / 16) * 0.1);
        }
      }
      if (s.barInSection >= s.sectionBars / 2) {
        for (const st of [2, 6, 10, 14]) playGanzaShaker(ctx, drumsOut, at(st / 2) + human(6), (L.box ? 0.45 : 0.32) * dyn, 0.3);
      }
    } else if (!intro && !(outro && alone)) {
      const tier = outro ? 1 : build && s.barInSection < s.sectionBars / 2 ? Math.min(s.tier, 2) : s.tier;
      const k = CAJON[clamp(tier, 1, 4) - 1];
      const fill = build && lastBar;
      for (let st = 0; st < 16; st++) {
        const tq = at(st / 2);
        if (fill && st >= 12) {
          // Into the peak: a flam and a held breath.
          if (st === 12 || st === 13) playCajon(ctx, drumsOut, buffers, tq + human(5), (st === 12 ? 0.6 : 0.85) * dyn, 'slap', 0.05);
          continue;
        }
        const bv = VEL[k.b[st]] ?? 0;
        const sv = VEL[k.s[st]] ?? 0;
        const gvv = VEL[k.g[st]] ?? 0;
        const qv = VEL[k.q[st]] ?? 0;
        if (L.kit === 'cajon') {
          if (bv) playCajon(ctx, drumsOut, buffers, tq + human(5), bv * dyn, 'bass', 0);
          if (sv) playCajon(ctx, drumsOut, buffers, tq + human(7), sv * dyn, 'slap', 0.06);
          if (gvv) playCajon(ctx, drumsOut, buffers, tq + human(9), gvv * dyn * 1.6, 'ghost', 0.1);
        } else {
          if (bv) playFeltKick(ctx, drumsOut, tq + human(5), bv * dyn * 0.8, false);
          if (sv) playBrushSnare(ctx, drumsOut, tq + human(7), sv * dyn * 0.9, 0.08);
          if (gvv) playBrushSnare(ctx, drumsOut, tq + human(9), gvv * dyn * 0.6, 0.12);
        }
        if (qv && !(build && s.barInSection < 1)) playGanzaShaker(ctx, drumsOut, tq + human(8), qv * dyn * 0.62, 0.32);
      }
      // Build: the cajón walks up in eighths through the second half.
      if (build && !lastBar && s.barInSection >= s.sectionBars / 2) {
        for (let e = 1; e < 8; e += 2) playCajon(ctx, drumsOut, buffers, at(e) + human(6), 0.3 * dyn, 'ghost', 0.12);
      }
    }
  }

  /* ---------------- The guests ---------------- */
  if (I.melody > 0.02) {
    if (bd) {
      // The kids' room, in some chapters: a glockenspiel note or two, high and far apart.
      if (L.kids && !L.solo) {
        const count = rm.int(1, 2);
        const spots = [1, 3, 5, 6, 7].sort(() => rm.next() - 0.5).slice(0, count).sort((x, y) => x - y);
        for (const e of spots) {
          const m = nearestIn(s.chord.pcs, rm.int(84, 95), 82, 96);
          playGlock(ctx, melodyOut, buffers, m, at(e) + human(10), 0.5 * mv, rm.range(0.15, 0.45));
        }
      }
    } else if (guestPart === 'under') {
      const bars8 = b.songs.under[bank];
      const swellTo = build ? 0.52 + 0.2 * (s.barInSection / s.sectionBars) : 0.74;
      for (const n of bars8[s.barInPhrase % bars8.length]) {
        playCello(ctx, melodyOut, buffers, n.midi, at(n.at) + 0.01, (n.len / 2) * beat * 0.99, swellTo * mv * swell, 0.18);
      }
    } else if (guestPart === 'longs') {
      // The reed in a lift only holds long, quiet notes: the first of each half bar, held to the next.
      const longs = kept.filter((n) => n.at === 0 || n.at === 4);
      longs.forEach((n, i) => {
        const dur = (((longs[i + 1]?.at ?? 8) - n.at) / 2) * beat * 0.97;
        playReed(ctx, melodyOut, buffers, n.midi, at(n.at) + 0.008, dur, n.vel * 0.62 * mv, 0.16);
      });
    } else if (guestPart === 'line' || guestPart === 'glock') {
      kept.forEach((n, i) => {
        const nextAt = kept[i + 1]?.at ?? 8;
        const len = Math.max(n.len, Math.min(nextAt - n.at, n.len + 1));
        const dur = (len / 2) * beat * 0.98;
        if (guestPart === 'glock') playGlock(ctx, melodyOut, buffers, n.midi + 12 + (n.midi < 72 ? 12 : 0), at(n.at), n.vel * 0.42 * mv, 0.24);
        else playReed(ctx, melodyOut, buffers, n.midi, at(n.at) + 0.008, dur, n.vel * 0.72 * mv, 0.16);
      });
    }
  }

  /* ---------------- Humming in the next room ---------------- */
  const humIn = L.solo ? peak : !intro && (bd || groove || peak || outroFirst || build);
  if (I.vocals > 0.08 && humIn) {
    const hv = 0.3 + 0.5 * I.vocals;
    const tune = tuneOf();
    const longest = tune.reduce((x, y) => (y.len > x.len ? y : x), tune[0]);
    if (longest && (s.barInPhrase % 2 === 0 || bd || rm.chance(0.5))) {
      let m = longest.midi - 12;
      while (m < 55) m += 12;
      while (m > 67) m -= 12;
      const dur = Math.min(barSec * 0.9, (Math.max(longest.len, 3) / 2) * beat);
      playVocalChop(ctx, vocalsOut, s.bank, buffers, m, at(longest.at) + 0.03, dur, hv, { from: 'oo', to: 'oo', scoop: 0.25, pan: -0.2 });
    }
  }

  /* ---------------- The house ---------------- */
  if (bd && L.box && !L.solo && s.barInSection === 0 && s.cfg.journey > 0.15 && rd.chance(0.5)) {
    playTape(ctx, fxOut, buffers, t0 + beat * 0.5, 0.035, rd.chance(0.5) ? 0.55 : -0.55);
  }
}
