import type { Intensities, SectionType } from '../arrangement';
import type { Mix } from '../effects';
import { playVocalChop, StationVoice as Voice, type NoiseBuffers, type SampleBank } from '../instruments';
import { SeededRng } from '../prng';
import { grandHard, grandReady, grandWant, playGrand, prewarmGrandIdle, type GrandKey, type GrandNote } from '../grandPiano';
import { runNow, runSliced, slicesChanged, type SliceJob } from '../slices';
import { clubRoomIR, convolver } from '../roomIR';
import { midiToFreq, type ChordStep, type Progression } from '../theory';
import type { DipLoFiConfig } from '../../state';
import { isBlues, jazzInfo, type JazzChordInfo } from './jazzChart';

/**
 * Café Jazz: a small band in the corner of a reception room, early evening (procedural, no samples).
 *
 * The station plays every part itself (StyleSpec.combo): the stock drum grid, bass lanes, chord
 * layers and motifs stay silent. Each bar is planned on its downbeat and scheduled at real
 * swing-eighth positions, because jazz swings the eighth note against a triplet, which the app's
 * straight 16-step grid cannot express.
 *
 * A chapter is one tune in the form a combo plays it (arrangement.ts, jazzSections): the head in,
 * the lead's solo, the second soloist, the fours, the head out. About 5 to 6 minutes for a 32-bar
 * tune, 4 for a blues, a little over 5 for a ballad.
 *
 *  - Drums are brushes, and the brushes are not always playing. When they play: a quiet circular
 *    swish on a coated snare head (one circle every two beats, swelling into 2 and 4, alternating
 *    direction), a brush pat on 2 and 4 with the ride rhythm tapped lightly around it, a feathered
 *    bass drum and a soft hi-hat foot. When they rest (intros, the quiet chorus, a piano, guitar or
 *    vibraphone solo, most of a ballad, the last phrase of the tune) the walking bass and the hi-hat
 *    foot on 2 and 4 keep the time. The drummer comes in with a soft sweep into a phrase's downbeat
 *    and leaves at a phrase end (brushesWanted). The drummer trades fours with brushes and mallets.
 *  - Cymbals are rare: a few bars of soft ride at the very top of the set, and a mallet swell into
 *    the last chord. Nothing else.
 *  - Bass: a walking upright with a woody finger pluck and body, slides into some notes, and a
 *    two-feel for the quiet sections and the ballads.
 *  - The line-up rotates per chapter (and per cable code): a breathy tenor saxophone, a muted
 *    trumpet, a clarinet, a flute, an archtop guitar (melody in octaves), the piano, or the
 *    vibraphone takes the tune; the piano or the archtop guitar comps (rootless voicings, or the
 *    guitar's four-to-the-bar shells); a second soloist follows the lead. Four voices at most,
 *    five when the Voices slider adds a wordless "oo".
 *  - Some chapters are ballads: about three quarters of the tempo, the bass in two, slow sweeps.
 *  - Everything sits in a small warm room (a few early reflections) before the shared reverb.
 *  - The room answers, but only when the listener's background is the Café murmur: a dozen pairs
 *    of hands applaud a solo now and then and the end of every tune, and a glass or a cup is heard
 *    once in a while. It goes out with the background (not through a music layer), as loud as the
 *    murmur slider says, and is gone when that slider is at zero or another background is chosen.
 *
 * Tones are additive or noise-excited and rendered once per audio context: a stiff-string piano
 * with detuned unisons and a two-stage decay, a plucked upright with body modes, a flatwound archtop,
 * winds from shaped harmonic spectra with breath, scoops and delayed vibrato. No raw oscillator
 * waveform is heard directly.
 */

/** What the sequencer hands the station's combo hook on every 16th (only the downbeat is used). */
export interface ComboStep {
  ctx: BaseAudioContext;
  mix: Mix;
  buffers: NoiseBuffers;
  bank: SampleBank;
  cfg: DipLoFiConfig;
  /** Start of this 16th (the downbeat when step is 0). */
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
  /** Which bank the section plays ('B' is the tune in its second key). */
  chartBank: 'A' | 'B';
  progA: Progression;
  progB: Progression;
  seeds: { chords: string; drums: string; melody: string };
  /** Where the room's own sounds go: the background path, beside the music's master chain (the effects layer if absent). */
  ambience?: AudioNode;
  /** Handover Note: 1 untouched, falling to 0 in the last half-minute of a sprint. Below 0.5 the band thins out. */
  handover?: number;
  /** The section after this one in the chapter (undefined in its last section: the next tune opens with its intro). */
  nextSection?: SectionType;
  /**
   * Per-sequencer memory (the audit renders several sequencers at once, so no module state).
   * An audit may put an array at `mem.jazzLog`: every bar then adds a line (section, bar, brushes
   * playing or resting), and every bar of ride or cymbal swell, every round of applause and every glass adds one.
   */
  mem: Record<string, unknown>;
}

/* =========================================================================
 * Small helpers
 * ========================================================================= */

const pc = (m: number): number => ((m % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/**
 * Swung eighth for the drummer: where the "and" falls inside the beat (V4-12). Wide at ballad
 * tempo (about 0.70 at 65-85 BPM), easing through a triplet near 100 BPM to about 0.60 from
 * 130 BPM up, as measured ride-cymbal swing does; the short note is never shorter than 95 ms.
 */
export function swingFraction(bpm: number): number {
  const f = bpm <= 70 ? 0.71 : bpm >= 150 ? 0.59 : 0.71 - ((bpm - 70) / 80) * 0.12;
  const beat = 60 / Math.max(30, bpm);
  return clamp(Math.min(f, 1 - 0.095 / beat), 0.55, 0.72);
}

/** The soloist swings a little straighter than the drummer (a third of the way back toward even eighths). */
export const soloSwing = (sw: number): number => sw - (sw - 0.5) * 0.33;

/** Ballads: chapter 0 never, then about one chapter in three, never two in a row. */
function balladChapter(seed: string, chapter: number): boolean {
  let prev = false;
  for (let c = 1; c <= chapter; c++) {
    const now: boolean = !prev && new SeededRng(`${seed}:jazz:ballad:${c}`).chance(0.32);
    if (c === chapter) return now;
    prev = now;
  }
  return false;
}

/**
 * Tempo factor for a chapter (StyleSpec.chapterTempo): a ballad plays at 60-78 BPM whatever the
 * slider says (V4-13), and always at most 85 % of the slider's tempo.
 */
export function jazzChapterTempo(seeds: { chords: string }, chapter: number, bpm = 100): number {
  if (!balladChapter(seeds.chords, chapter)) return 1;
  const target = new SeededRng(`${seeds.chords}:jazz:ballad:tempo:${chapter}`).range(60, 78);
  return Math.min(0.85, target / Math.max(40, bpm));
}

/** Fallback reading for a chord that did not come from the jazz book. */
function infoOf(chord: ChordStep): JazzChordInfo {
  const known = jazzInfo(chord);
  if (known) return known;
  const tones = chord.pcs.slice(0, 4);
  return { quality: chord.minor ? 'm7' : '7', tones, targets: chord.pcs, scale: Array.from(new Set([...chord.pcs, (chord.rootPc + 2) % 12, (chord.rootPc + 9) % 12])) };
}

/** Nearest MIDI note at or around `near` whose pitch class is in `pcs`, inside [lo, hi]. */
function nearestIn(pcs: number[], near: number, lo: number, hi: number, exclude?: number): number {
  let best = near;
  let bestD = 1e9;
  for (let m = lo; m <= hi; m++) {
    if (!pcs.includes(pc(m)) || m === exclude) continue;
    const d = Math.abs(m - near);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/** All MIDI notes in [lo, hi] whose pitch class is in `pcs`. */
function ladder(pcs: number[], lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(pc(m))) out.push(m);
  return out;
}

/** Small random spread around 1, for touch. */
const jitter = (amount: number): number => 1 + (Math.random() - 0.5) * 2 * amount;

/* =========================================================================
 * Offline rendering helpers (one cache per audio context)
 * ========================================================================= */

/** A long sound made in steps of a few milliseconds, so the background job can pause between them. */
type Steps = Generator<void, AudioBuffer, void>;

/** A buffer somebody will ask for: its cache key and how to make it (in one go, or step by step). */
interface Want { key: string; make?: () => AudioBuffer; steps?: () => Steps }

const makeNow = (w: Want): AudioBuffer => (w.steps ? runNow(w.steps()) : w.make!());

interface JazzCache {
  bufs: Map<string, AudioBuffer>;
  /** Buffers still to make in the background (live contexts), most wanted first. */
  queue: Want[];
  working: boolean;
  /** The music is waiting for these: made back to back instead of in idle moments, until `rushUntil`. */
  rush: string[];
  rushUntil: number;
  /** How many buffers a note had to make on the spot (see `jazzStats`). */
  onTheSpot: number;
}

const CACHES = new WeakMap<BaseAudioContext, JazzCache>();

function cacheOf(ctx: BaseAudioContext): JazzCache {
  let c = CACHES.get(ctx);
  if (!c) CACHES.set(ctx, (c = { bufs: new Map(), queue: [], working: false, rush: [], rushUntil: 0, onTheSpot: 0 }));
  return c;
}

const isLive = (ctx: BaseAudioContext): boolean => typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;

/**
 * Set while the band only says what it would play (`noted`): the voices make no sound and no audio
 * nodes, a buffer that is not made yet is written down instead of made, and so is every piano key.
 */
let noting: { wants: Want[]; grand: GrandKey[]; blank: AudioBuffer } | null = null;

/** Runs `plan` with the voices silent and returns the buffers and piano keys it asked for that are not made yet. */
function noted(ctx: BaseAudioContext, plan: () => void): { wants: Want[]; grand: GrandKey[] } {
  const list = { wants: [] as Want[], grand: [] as GrandKey[], blank: ctx.createBuffer(1, 1, ctx.sampleRate) };
  noting = list;
  try {
    plan();
  } finally {
    noting = null;
  }
  return list;
}

/**
 * A sound made once per audio context. It is made on the spot if nobody made it ahead of need:
 * a note never waits and is never dropped. On a live context the station asks ahead (`warm`,
 * `jazzOpening`), so that this seldom happens while music plays.
 */
function cached(ctx: BaseAudioContext, key: string, make: () => AudioBuffer): AudioBuffer {
  return cachedWant(ctx, { key, make });
}

/** `cached` for the long sounds (the brush loop, the ride): the same arithmetic, written as steps. */
function cachedSteps(ctx: BaseAudioContext, key: string, steps: () => Steps): AudioBuffer {
  return cachedWant(ctx, { key, steps });
}

function cachedWant(ctx: BaseAudioContext, w: Want): AudioBuffer {
  const c = cacheOf(ctx);
  let b = c.bufs.get(w.key);
  if (b) return b;
  if (noting) {
    noting.wants.push(w);
    return noting.blank;
  }
  b = makeNow(w);
  c.onTheSpot++;
  c.bufs.set(w.key, b);
  return b;
}

/** Counters for tests and the console: buffers made, how many of them at note time, how many still queued. */
export function jazzStats(ctx: BaseAudioContext): { made: number; atNoteTime: number; queued: number } {
  const c = cacheOf(ctx);
  return { made: c.bufs.size, atNoteTime: c.onTheSpot, queued: c.queue.length };
}

/** The background job of one context: makes the queued buffers one at a time, a few milliseconds per step. */
function* bufferWorker(c: JazzCache): SliceJob {
  try {
    for (;;) {
      const w = c.queue.shift();
      if (!w) break;
      if (c.bufs.has(w.key)) continue;
      if (w.steps) {
        const steps = w.steps();
        for (;;) {
          const r = steps.next();
          if (r.done) {
            // (A note that could not wait may have made this sound itself meanwhile: that one is kept.)
            if (!c.bufs.has(w.key)) c.bufs.set(w.key, r.value);
            break;
          }
          yield;
          if (c.bufs.has(w.key)) break;
        }
      } else c.bufs.set(w.key, w.make!());
      yield;
    }
  } finally {
    c.working = false;
  }
}

const rushing = (c: JazzCache): boolean => {
  if (!c.rush.length) return false;
  if (performance.now() > c.rushUntil || c.rush.every((k) => c.bufs.has(k))) {
    c.rush = [];
    return false;
  }
  return true;
};

/**
 * Queues buffers to be made in the background of a live context (see slices.ts): in idle moments,
 * or back to back for at most `rushMs` when the music is waiting for them. Each is one step of the
 * job, so the thread is never held longer than one buffer takes.
 */
function enqueue(ctx: BaseAudioContext, wants: Want[], rushMs = 0): void {
  const c = cacheOf(ctx);
  const fresh: Want[] = [];
  const seen = new Set<string>();
  for (const w of wants) {
    if (seen.has(w.key) || c.bufs.has(w.key)) continue;
    seen.add(w.key);
    fresh.push(w);
  }
  if (rushMs > 0) {
    c.queue = [...fresh, ...c.queue.filter((w) => !seen.has(w.key))];
    c.rush = fresh.map((w) => w.key);
    c.rushUntil = performance.now() + rushMs;
  } else {
    const queued = new Set(c.queue.map((w) => w.key));
    for (const w of fresh) if (!queued.has(w.key)) c.queue.push(w);
  }
  if (!c.working && c.queue.length) {
    c.working = true;
    runSliced(bufferWorker(c), { urgent: () => (rushing(c) ? 2 : 0) });
  } else slicesChanged();
}

/** Drops the buffers still waiting to be made (another station is on now). What is made stays. */
export function jazzForget(ctx: BaseAudioContext): void {
  const c = CACHES.get(ctx);
  if (!c) return;
  c.queue.length = 0;
  c.rush = [];
}

/** Deterministic white noise in [-1, 1), so a cached tone renders the same every time. */
function noiseGen(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

/** Adds an exponentially decaying sine (a resonator rotated sample by sample, no Math.sin per sample). */
function addMode(out: Float32Array, sr: number, freq: number, amp: number, tau: number, phase = 0, from = 0): void {
  if (freq >= sr * 0.45 || freq <= 0 || amp === 0) return;
  const w = (2 * Math.PI * freq) / sr;
  const r = Math.exp(-1 / (tau * sr));
  const cr = Math.cos(w) * r;
  const sn = Math.sin(w) * r;
  // A random starting phase keeps dozens of modes from all peaking together on the first sample.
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

/** A second-order (RBJ) filter run over a buffer in place. */
function filterInPlace(x: Float32Array, sr: number, type: 'lp' | 'hp' | 'bp' | 'peak', f: number, q: number, gainDb = 0): void {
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
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    x[i] = y0;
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

/** Raised-cosine fade-in over the first `sec` seconds and a linear fade-out over the last `tail`. */
function edges(out: Float32Array, sr: number, sec: number, tail = 0.05): void {
  const a = Math.max(1, Math.floor(sr * sec));
  for (let i = 0; i < Math.min(a, out.length); i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  const z = Math.floor(sr * tail);
  for (let i = Math.max(0, out.length - z); i < out.length; i++) out[i] *= (out.length - i) / z;
}

/* =========================================================================
 * The room: a few early reflections per layer, so the band shares one small space
 * ========================================================================= */

const ROOMS = new WeakMap<AudioNode, AudioNode>();

/**
 * Input for `out` that passes the note through dry and adds the small club (V4-15): one convolver
 * per layer with the procedural club impulse (roomIR.ts: smooth early reflections and a short,
 * band-limited diffuse tail), so the band sounds like one room instead of a comb of fixed echoes.
 */
function room(ctx: BaseAudioContext, out: AudioNode, amount: number): AudioNode {
  if (noting) return out;
  let input = ROOMS.get(out);
  if (input) return input;
  const inGain = ctx.createGain();
  inGain.connect(out);
  const conv = convolver(ctx, clubRoomIR(ctx));
  const wet = ctx.createGain();
  wet.gain.value = amount;
  inGain.connect(conv);
  conv.connect(wet);
  wet.connect(out);
  ROOMS.set(out, inGain);
  input = inGain;
  return input;
}

/* =========================================================================
 * Brushes, drums and cymbals
 * ========================================================================= */

/**
 * Wire brush on a coated snare head: hundreds of wires scraping a rough surface. A dense crackle of
 * tiny scrapes (not smooth hiss), band-limited to the head's "shh", with a faint snare-wire sizzle
 * and the head itself murmuring underneath. It is a background texture: kept dark, and no single
 * scrape is allowed to jump out of it.
 */
function swishBuffer(ctx: BaseAudioContext): AudioBuffer {
  // Six seconds of it: made in steps (a `yield` is a place where the background job may pause).
  return cachedSteps(ctx, 'swish', function* () {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 6);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rnd = noiseGen(7741);
    let slow = 0;
    let scr = 0;
    const chunk = Math.floor(sr / 2);
    for (let i = 0; i < len; i++) {
      const w = rnd();
      // Bristle density wanders slowly (the brush is never pressed evenly).
      slow += 0.0009 * (rnd() - slow);
      const dens = 0.55 + 2.2 * Math.abs(slow);
      // Scrapes: sparse impulses of random size, each ringing for a fraction of a millisecond.
      if (Math.random() < 0.09 * dens) scr += (rnd() * 0.5 + (rnd() > 0 ? 0.5 : -0.5)) * 1.1;
      scr *= 0.82;
      out[i] = w * 0.35 * dens + scr;
      if (i % chunk === chunk - 1) yield;
    }
    const wires = new Float32Array(out);
    yield;
    filterInPlace(out, sr, 'hp', 520, 0.6);
    yield;
    filterInPlace(out, sr, 'hp', 650, 0.7);
    yield;
    filterInPlace(out, sr, 'lp', 3700, 0.6);
    yield;
    filterInPlace(out, sr, 'lp', 4800, 0.7);
    yield;
    filterInPlace(out, sr, 'peak', 2000, 0.9, 3.5);
    yield;
    // Snare wires answer the head with a faint, buzzy sizzle; the head murmurs in its low modes.
    const head = new Float32Array(wires);
    filterInPlace(wires, sr, 'bp', 3000, 2.2);
    yield;
    filterInPlace(wires, sr, 'bp', 3000, 2.2);
    yield;
    filterInPlace(head, sr, 'bp', 205, 4);
    yield;
    const level = (): number => {
      let sum = 0;
      for (let i = 0; i < len; i++) sum += out[i] * out[i];
      return Math.sqrt(sum / len);
    };
    for (let i = 0; i < len; i++) out[i] += wires[i] * 0.4 + head[i] * 0.35;
    scale(out, 0.22 / level());
    yield;
    // The loudest scrapes are rounded off (about three times the average level), then the level is set again.
    for (let i = 0; i < len; i++) out[i] = 0.62 * Math.tanh(out[i] / 0.62);
    yield;
    scale(out, 0.22 / level());
    edges(out, sr, 0.02, 0.05);
    return buffer;
  });
}

/** Brush slapped onto the head ("pat"): a grainy burst, the head's thud and the wires behind it. */
function patBuffer(ctx: BaseAudioContext, variant: number): AudioBuffer {
  return cached(ctx, `pat:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.4);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rnd = noiseGen(311 + variant * 977);
    const burst = new Float32Array(len);
    const wires = new Float32Array(len);
    let scr = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // Wires land over a few milliseconds, not all at once.
      const env = Math.min(1, t / 0.003) * (0.75 * Math.exp(-t / 0.022) + 0.25 * Math.exp(-t / 0.085));
      if (Math.random() < 0.25) scr += rnd() * 1.2;
      scr *= 0.7;
      burst[i] = (rnd() * 0.6 + scr) * env;
      wires[i] = rnd() * Math.min(1, t / 0.004) * Math.exp(-t / 0.07);
    }
    filterInPlace(burst, sr, 'hp', 380, 0.6);
    filterInPlace(burst, sr, 'lp', 4600, 0.6);
    filterInPlace(burst, sr, 'peak', 1900, 1, 3);
    filterInPlace(wires, sr, 'bp', 3200 + variant * 180, 1.4);
    for (let i = 0; i < len; i++) out[i] = burst[i] + wires[i] * 0.45;
    // The head: a few soft, damped modes of a coated 14-inch snare.
    const tune = 1 + variant * 0.025;
    addMode(out, sr, 182 * tune, 0.28, 0.07, 0.4);
    addMode(out, sr, 292 * tune, 0.16, 0.05, 1.3);
    addMode(out, sr, 405 * tune, 0.08, 0.035, 2.2);
    edges(out, sr, 0.0012, 0.08);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

/** An 18-inch bass drum with a felt beater: a round low "doom" and the beater's soft thud. */
function kickBuffer(ctx: BaseAudioContext): AudioBuffer {
  return cached(ctx, 'kick', () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.7);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // The head is struck slightly sharp and settles.
      const f = 57 * (1 + 0.18 * Math.exp(-t / 0.025));
      ph += (2 * Math.PI * f) / sr;
      out[i] = Math.sin(ph) * Math.exp(-t / 0.22);
    }
    addMode(out, sr, 96, 0.3, 0.1, 0.5);
    addMode(out, sr, 141, 0.15, 0.07, 1.1);
    const rnd = noiseGen(55);
    const felt = new Float32Array(Math.floor(sr * 0.03));
    for (let i = 0; i < felt.length; i++) felt[i] = rnd() * Math.exp(-i / (sr * 0.006));
    filterInPlace(felt, sr, 'lp', 700, 0.7);
    for (let i = 0; i < felt.length; i++) out[i] += felt[i] * 1.6;
    edges(out, sr, 0.003, 0.1);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

/** Hi-hat closed with the foot: two thin cymbals meeting, a soft "chick". */
function hatBuffer(ctx: BaseAudioContext): AudioBuffer {
  return cached(ctx, 'hatfoot', () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.16);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rng = new SeededRng('jazz:hatfoot');
    for (let k = 0; k < 24; k++) addMode(out, sr, 1900 * Math.pow(3.6, rng.next()), (rng.chance(0.5) ? 1 : -1) * 0.05, 0.018 + rng.next() * 0.03, rng.next() * 6.28);
    const rnd = noiseGen(919);
    const chick = new Float32Array(len);
    for (let i = 0; i < len; i++) chick[i] = rnd() * Math.min(1, i / (sr * 0.004)) * Math.exp(-i / (sr * 0.02));
    filterInPlace(chick, sr, 'bp', 1300, 0.9);
    for (let i = 0; i < len; i++) out[i] += chick[i] * 1.2;
    filterInPlace(out, sr, 'lp', 6200, 0.6);
    edges(out, sr, 0.002, 0.04);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

/** A small tom played with a brush (or a soft mallet in the drummer's fours). */
function tomBuffer(ctx: BaseAudioContext, high: boolean): AudioBuffer {
  return cached(ctx, `tom:${high}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.7);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const f = high ? 168 : 118;
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * f * (1 + 0.08 * Math.exp(-t / 0.04))) / sr;
      out[i] = Math.sin(ph) * Math.exp(-t / (high ? 0.2 : 0.26));
    }
    addMode(out, sr, f * 1.59, 0.25, 0.09, 0.7);
    addMode(out, sr, f * 2.14, 0.12, 0.06, 1.9);
    const rnd = noiseGen(high ? 31 : 37);
    const hit = new Float32Array(Math.floor(sr * 0.05));
    for (let i = 0; i < hit.length; i++) hit[i] = rnd() * Math.exp(-i / (sr * 0.01));
    filterInPlace(hit, sr, 'bp', 1400, 0.8);
    for (let i = 0; i < hit.length; i++) out[i] += hit[i] * 0.5;
    edges(out, sr, 0.002, 0.1);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

/** Ride cymbal touched with a brush or a soft mallet: inharmonic modes in the upper mids, no stick ping, a slow wash. */
function rideBuffer(ctx: BaseAudioContext): AudioBuffer {
  // A hundred and forty modes: made in steps (a `yield` is a place where the background job may pause).
  return cachedSteps(ctx, 'ride', function* () {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.6);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rng = new SeededRng('jazz:ride:brushed');
    for (let k = 0; k < 140; k++) {
      const f = 380 * Math.pow(7000 / 380, rng.next());
      const centre = Math.log(f / 2400);
      const amp = Math.exp(-(centre * centre) / 1.0) * (0.4 + rng.next() * 0.6) * (rng.chance(0.5) ? 1 : -1);
      const tau = clamp(1.4 * Math.pow(1000 / f, 0.5), 0.2, 1.6) * (0.7 + rng.next() * 0.6);
      addMode(out, sr, f, amp * 0.06, tau, rng.next() * 6.283);
      if (k % 10 === 9) yield;
    }
    filterInPlace(out, sr, 'lp', 5200, 0.6);
    edges(out, sr, 0.012, 0.3);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

function play(ctx: BaseAudioContext, v: Voice, buf: AudioBuffer, time: number, rate = 1): AudioBufferSourceNode {
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = rate;
  src.start(time);
  src.stop(time + buf.duration / rate);
  return src;
}

/** One-shot drum sound from a cached buffer. */
function hit(ctx: BaseAudioContext, out: AudioNode, buf: AudioBuffer, time: number, level: number, pan = 0, rate = 1, bright = 0): void {
  if (level <= 0.004 || noting) return;
  const v = new Voice(ctx);
  const src = play(ctx, v, buf, time, rate * jitter(0.012));
  const amp = ctx.createGain();
  amp.gain.value = level;
  if (bright > 0) {
    // Harder strokes open up a little; soft ones stay dark.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200 + bright * 3600;
    lp.Q.value = 0.5;
    src.connect(lp).connect(amp);
  } else src.connect(amp);
  amp.connect(v.to(out, pan));
}

/**
 * The left hand's circles for one bar: legato swish with a slow swell into 2 and 4 and a lighter
 * scrape on the swung "and", sweeping across the head and back. `swirlBeats` is how many beats one
 * circle takes (2 at medium tempo, 4 in a ballad).
 */
function brushSwish(
  ctx: BaseAudioContext, out: AudioNode, t0: number, beat: number, at: (b: number) => number, level: number,
  swirlBeats: number, flip: boolean, leaving = false
): void {
  if (level <= 0.004) return;
  const buf = swishBuffer(ctx);
  if (noting) return;
  const v = new Voice(ctx);
  const dur = beat * 4 + 0.12;
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = jitter(0.02);
  src.start(t0, Math.random() * (buf.duration - dur - 0.1));
  src.stop(t0 + dur);
  // Key points in beats: quietest just after the beat, a small lift at the swung "and", strongest
  // into the next pat. A ballad circle takes a whole bar and pushes only into 2 and 4 softly.
  const pts: Array<[number, number]> = [];
  if (swirlBeats >= 4) {
    for (const c of [0, 2]) pts.push([c, 0.4], [c + 0.9, 0.95], [c + 1.25, 0.55], [c + 1.6, 0.68]);
    pts.push([4, 0.4]);
  } else {
    for (let c = 0; c < 4; c += 2) {
      const lift = 0.94 + Math.random() * 0.12;
      pts.push([c, 0.3], [c + 0.5, 0.52], [c + 0.93, lift], [c + 1.16, 0.4], [c + 1.5, 0.56], [c + 1.85, 0.38]);
    }
    pts.push([4, 0.3]);
  }
  const keys = pts.map(([b, val]) => [at(b) - t0, val] as [number, number]);
  // The stroke (V4-13): out across the head from each circle's start, turning back on the swung skip
  // note (the "and" of 2 and 4), then returning into the next tap. The outward stroke is the brighter.
  const turns: Array<[number, number, number]> = [];
  // A ballad circles once a bar (M5): out from the downbeat, turning on the swung "and" of 2, back into the next bar.
  if (swirlBeats >= 4) turns.push([at(0) - t0, at(1.5) - t0, at(4) - t0]);
  else for (let c = 0; c < 4; c += 2) turns.push([at(c) - t0, at(c + 1.5) - t0, at(c + 2) - t0]);
  const rate = 150;
  const n = Math.max(4, Math.ceil(dur * rate));
  const env = new Float32Array(n);
  const tone = new Float32Array(n);
  const pan = new Float32Array(n);
  let k = 0;
  const side = flip ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
    const [ta, va] = keys[k];
    const [tb, vb] = keys[k + 1];
    const x = clamp((t - ta) / Math.max(1e-3, tb - ta), 0, 1);
    let e = va + (vb - va) * (0.5 - 0.5 * Math.cos(Math.PI * x));
    // Bar edges: brief crossfade with the neighbouring bars' circles.
    e *= Math.min(1, t / 0.05) * Math.min(1, Math.max(0, dur - t) / 0.1);
    // The last bar before the brushes rest: the circles get lighter until the hand lifts.
    if (leaving) e *= 1 - 0.8 * Math.pow(clamp(t / (beat * 4), 0, 1), 1.3);
    env[i] = Math.max(0.0001, e * level);
    const tr = turns.find(([, , end]) => t < end) ?? turns[turns.length - 1];
    const [start, turn, end] = tr;
    let pos: number;
    let outward: boolean;
    if (t < turn) {
      const y = clamp((t - start) / Math.max(1e-3, turn - start), 0, 1);
      pos = -1 + 2 * (0.5 - 0.5 * Math.cos(Math.PI * y));
      outward = true;
    } else {
      const y = clamp((t - turn) / Math.max(1e-3, end - turn), 0, 1);
      pos = 1 - 2 * (0.5 - 0.5 * Math.cos(Math.PI * y));
      outward = false;
    }
    pan[i] = side * 0.22 * pos;
    tone[i] = (outward ? 2100 : 1700) + (outward ? 1500 : 1100) * e;
  }
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.6;
  lp.frequency.setValueCurveAtTime(tone, t0, dur);
  const amp = ctx.createGain();
  amp.gain.setValueCurveAtTime(env, t0, dur);
  const p = ctx.createStereoPanner();
  p.pan.setValueCurveAtTime(pan, t0, dur);
  src.connect(lp).connect(amp).connect(p).connect(v.to(out));
}

/** A single long sweep (end of a phrase, a fill, the brushes coming in). `crest` is where in the sweep it is strongest. */
function sweepOnce(ctx: BaseAudioContext, out: AudioNode, time: number, dur: number, level: number, pan: number, crest = 0.6): void {
  if (level <= 0.004) return;
  const buf = swishBuffer(ctx);
  if (noting) return;
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.start(time, Math.random() * (buf.duration - dur - 0.2));
  src.stop(time + dur + 0.05);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * crest);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2000, time);
  lp.frequency.linearRampToValueAtTime(3400, time + dur * crest);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
}

/** One light stroke on the ride with a brush: the wash is cut short so strokes do not pile up. */
function rideTap(ctx: BaseAudioContext, out: AudioNode, time: number, level: number, pan: number, open = false): void {
  if (level <= 0.004) return;
  const ride = rideBuffer(ctx);
  if (noting) return;
  const v = new Voice(ctx);
  const src = play(ctx, v, ride, time, jitter(0.01));
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(level, time);
  amp.gain.setTargetAtTime(level * 0.22, time + 0.03, 0.22);
  amp.gain.setTargetAtTime(0.0001, time + 0.75, 0.3);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // The solo ride is opened up to a soft 6.8 kHz roll-off (its strokes are short and quiet); the brushed taps stay dark.
  lp.frequency.value = open ? 6800 : 3800;
  lp.Q.value = 0.5;
  src.connect(lp).connect(amp).connect(v.to(out, pan));
}

/**
 * Soft mallets on a cymbal: a roll that grows over `rise` seconds and crests at `crest` with one
 * light stroke that is left to ring. Dark and quiet; it is heard as a swell, not as a crash.
 */
function cymbalSwell(ctx: BaseAudioContext, out: AudioNode, crest: number, rise: number, level: number, pan: number): void {
  if (level <= 0.004) return;
  const buf = rideBuffer(ctx);
  if (noting) return;
  const strokes = Math.max(4, Math.round(rise / 0.085));
  const sink = new Voice(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.setValueAtTime(2200, Math.max(0, crest - rise));
  lp.frequency.linearRampToValueAtTime(4200, crest);
  lp.connect(sink.to(out, pan));
  for (let k = 0; k <= strokes; k++) {
    const x = k / strokes;
    const t = crest - rise * (1 - x) + (k < strokes ? (Math.random() - 0.5) * 0.012 : 0);
    const src = play(ctx, sink, buf, Math.max(0, t), jitter(0.015));
    const amp = ctx.createGain();
    // The roll's strokes are short and overlap; the last one rings out.
    const lv = level * (k === strokes ? 1 : 0.1 + 0.5 * Math.pow(x, 1.7));
    amp.gain.setValueAtTime(lv, Math.max(0, t));
    if (k < strokes) amp.gain.setTargetAtTime(0.0001, t + 0.12, 0.16);
    src.connect(amp).connect(lp);
  }
}

/* =========================================================================
 * Upright bass
 * ========================================================================= */

/** A gut-and-steel upright plucked with the side of the finger: round fundamental, woody body, soft thump. */
function bassBuffer(ctx: BaseAudioContext, midi: number): AudioBuffer {
  return cached(ctx, `bass:${midi}`, () => {
    const sr = ctx.sampleRate;
    const f0 = midiToFreq(midi);
    const len = Math.floor(sr * 2.2);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const tau0 = 0.95 * Math.pow(55 / f0, 0.2);
    const pluckAt = 0.23;
    for (let k = 1; k <= 14 && k * f0 < 2400; k++) {
      const amp = (Math.abs(Math.sin(Math.PI * k * pluckAt)) / Math.pow(k, 1.0)) * (k === 1 ? 1.1 : 1);
      const fk = k * f0 * Math.sqrt(1 + 0.0002 * k * k);
      const tau = tau0 / (1 + 0.7 * (k - 1));
      addMode(out, sr, fk, amp * 0.8, tau, k === 1 ? 0 : k * 2.39);
      // The first moment of the pluck is brighter than the note it leaves behind.
      if (k >= 2) addMode(out, sr, fk, amp * 0.35, tau * 0.14, k * 1.3);
    }
    // The body: the plate and air resonances of the instrument, knocked by every pluck.
    for (const [bf, ba, bt] of [[98, 0.1, 0.13], [142, 0.08, 0.1], [215, 0.06, 0.07], [300, 0.04, 0.05], [420, 0.025, 0.04]] as const) {
      addMode(out, sr, bf, ba, bt, bf * 0.01);
    }
    // The finger: a dull thump and a whisper of skin on the string.
    const rnd = noiseGen(midi * 131);
    const thump = new Float32Array(Math.floor(sr * 0.04));
    for (let i = 0; i < thump.length; i++) thump[i] = rnd() * Math.sin((Math.PI * i) / thump.length) * (1 - i / thump.length);
    const skin = new Float32Array(thump);
    filterInPlace(thump, sr, 'lp', 260, 0.7);
    filterInPlace(skin, sr, 'bp', 1100, 0.8);
    for (let i = 0; i < thump.length; i++) out[i] += thump[i] * 2.4 + skin[i] * 0.05;
    edges(out, sr, 0.0025, 0.1);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.3)));
    return buffer;
  });
}

function playBass(ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, slide = 0): void {
  const buf = bassBuffer(ctx, midi);
  if (noting) return;
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  // The string is stretched by the pluck and settles a few cents down; a slide comes from below.
  if (slide > 0) {
    src.playbackRate.setValueAtTime(Math.pow(2, -slide / 1200), time);
    src.playbackRate.setTargetAtTime(1, time + 0.012, 0.03);
  } else {
    src.playbackRate.setValueAtTime(1.006, time);
    src.playbackRate.setTargetAtTime(1, time, 0.02);
  }
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 750 + vel * 1000;
  lp.Q.value = 0.55;
  const amp = ctx.createGain();
  const lvl = 0.62 * vel * jitter(0.06);
  amp.gain.setValueAtTime(lvl, time);
  // The finger stays on the string until the next note, then lifts off.
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.05);
  src.connect(lp).connect(amp).connect(v.to(out));
  src.start(time);
  src.stop(time + Math.min(dur + 0.35, buf.duration - 0.01));
}

/* =========================================================================
 * Piano: the shared acoustic grand (src/audio/grandPiano.ts)
 * ========================================================================= */

/** How bright the band's piano is voiced (playGrand's `bright`). */
const KEYS_BRIGHT = 0.42;

/** One piano key. `dur` is how long the key is held; `pedal` lifts the dampers (ballads). */
function playKeys(ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, pedal = false, gain = 1): GrandNote | null {
  if (noting) {
    // The hammer layer follows the touch, and the touch varies a little from one playing to the
    // next: close to the border between the layers, both are written down.
    const vel01 = clamp(vel, 0.04, 1);
    const layers = new Set([grandHard(vel01 * 0.86, KEYS_BRIGHT), grandHard(vel01, KEYS_BRIGHT), grandHard(Math.min(1, vel01 * 1.16), KEYS_BRIGHT)]);
    for (const hard of layers) noting.grand.push({ midi, hard, pedal });
    return null;
  }
  return playGrand(ctx, out, midi, time, dur, vel, { pan, pedal, bright: KEYS_BRIGHT, gain });
}

/* =========================================================================
 * Archtop guitar: flatwound strings, a carved top, played with a pick
 * ========================================================================= */

function guitarBuffer(ctx: BaseAudioContext, midi: number): AudioBuffer {
  return cached(ctx, `gtr:${midi}`, () => {
    const sr = ctx.sampleRate;
    const f0 = midiToFreq(midi);
    const len = Math.floor(sr * clamp(2.2 * Math.pow(196 / f0, 0.3), 1.2, 2.6));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    // Picked well up the neck (warm), flatwound strings: the overtones fall away almost at once.
    const pickAt = 0.27;
    const tau0 = clamp(1.6 * Math.pow(196 / f0, 0.35), 0.7, 2.2);
    for (let k = 1; k <= 18 && k * f0 < 4200; k++) {
      const fk = k * f0 * Math.sqrt(1 + 0.00006 * k * k);
      const amp = (0.15 + Math.abs(Math.sin(Math.PI * k * pickAt))) / Math.pow(k, 1.05);
      const tau = tau0 / (1 + 0.85 * Math.pow(k - 1, 1.2));
      addMode(out, sr, fk, amp, tau, k * 2.7);
    }
    // The carved top and the box: a woody low "honk" knocked by every pick stroke.
    for (const [bf, ba, bt] of [[108, 0.08, 0.08], [205, 0.07, 0.06], [395, 0.05, 0.05], [740, 0.04, 0.03]] as const) addMode(out, sr, bf, ba, bt, bf * 0.02);
    // The pick leaving the string: a soft tick, rounded off.
    const rnd = noiseGen(midi * 23);
    const tick = new Float32Array(Math.floor(sr * 0.008));
    for (let i = 0; i < tick.length; i++) tick[i] = rnd() * Math.exp(-i / (sr * 0.0015));
    filterInPlace(tick, sr, 'bp', 1800, 0.9);
    for (let i = 0; i < tick.length; i++) out[i] += tick[i] * 0.18;
    // A floating neck pickup into a warm amplifier: no top end to speak of, a little mid bloom.
    filterInPlace(out, sr, 'lp', 3800, 0.6);
    filterInPlace(out, sr, 'peak', 700, 0.8, 2.5);
    edges(out, sr, 0.0015, 0.15);
    scale(out, 0.9 / peakOf(out, Math.floor(sr * 0.2)));
    return buf;
  });
}

function playGuitar(ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, octave = false, gain = 1): void {
  if (noting) {
    for (const m of octave ? [midi, midi - 12] : [midi]) guitarBuffer(ctx, m);
    return;
  }
  const v = new Voice(ctx);
  const lvl = 0.5 * (0.25 + 0.75 * clamp(vel, 0, 1)) * gain;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800 + vel * 2600;
  lp.Q.value = 0.5;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(lvl, time);
  amp.gain.setTargetAtTime(0.0001, time + Math.max(0.05, dur), 0.035);
  for (const m of octave ? [midi, midi - 12] : [midi]) {
    const buf = guitarBuffer(ctx, m);
    const src = v.src(ctx.createBufferSource());
    src.buffer = buf;
    src.connect(lp);
    // In octaves the thumb takes the low note a hair before the finger.
    const t = m === midi ? time : time - 0.004;
    src.start(Math.max(0, t));
    src.stop(Math.min(time + dur + 0.3, t + buf.duration));
  }
  lp.connect(amp).connect(v.to(out, pan));
}

/* =========================================================================
 * Vibraphone
 * ========================================================================= */

/**
 * Vibraphone bar: the fundamental (swelling for a few ms as the resonator tube speaks), the bar's
 * second mode tuned to four times it, and a faint third mode near ten times; a soft cord-mallet tap.
 */
function vibeBuffer(ctx: BaseAudioContext, midi: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cached(ctx, `vibe:${base}`, () => {
    const sr = ctx.sampleRate;
    const f = midiToFreq(base);
    const tau1 = clamp(2.6 * Math.pow(262 / f, 0.4), 1.2, 3.6);
    const len = Math.floor(sr * Math.min(5, tau1 * 1.7));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    addMode(out, sr, f, 1, tau1);
    addMode(out, sr, f, -0.4, 0.018);
    addMode(out, sr, f * 3.99, 0.1, clamp(0.5 * Math.pow(262 / f, 0.3), 0.15, 0.7));
    addMode(out, sr, f * 9.92, 0.015, 0.05);
    const rnd = noiseGen(base);
    const tap = new Float32Array(Math.floor(sr * 0.008));
    for (let i = 0; i < tap.length; i++) tap[i] = rnd() * Math.sin((Math.PI * i) / tap.length);
    filterInPlace(tap, sr, 'lp', 1800, 0.6);
    for (let i = 0; i < tap.length; i++) out[i] += tap[i] * 0.4;
    edges(out, sr, 0.0008, 0.2);
    scale(out, 0.9 / peakOf(out));
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/** Motor speed (Hz) and depth for a chapter; the vibraphone's discs all turn on one shaft. */
interface Motor { rate: number; depth: number; }

function playVibe(
  ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number,
  motor: Motor, ring = 0.12, gain = 1
): void {
  const { buffer, rate } = vibeBuffer(ctx, midi);
  if (noting) return;
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200 + vel * 2600;
  lp.Q.value = 0.5;
  const amp = ctx.createGain();
  // The damper pad comes down `ring` seconds after the next note is due, so lines stay legato.
  const end = Math.min(time + dur + ring, time + buffer.duration / rate - 0.02);
  amp.gain.setValueAtTime(0.34 * vel * gain, time);
  amp.gain.setTargetAtTime(0.0001, end, 0.06);
  const trem = ctx.createGain();
  const len = Math.max(0.05, end + 0.3 - time);
  const n = Math.max(2, Math.ceil(len * 60));
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = time + (i / (n - 1)) * len;
    curve[i] = 1 - motor.depth * (0.5 + 0.5 * Math.sin(2 * Math.PI * motor.rate * t));
  }
  trem.gain.setValueCurveAtTime(curve, time, len);
  src.connect(lp).connect(amp).connect(trem).connect(v.to(out, pan));
  src.start(time);
  src.stop(time + len);
}

/* =========================================================================
 * Winds: tenor saxophone, muted trumpet, clarinet, flute
 * ========================================================================= */

type Wind = 'tenor' | 'trumpet' | 'clarinet' | 'flute';

interface WindSpec {
  /** Breath noise: band centre (Hz), Q, level while sustaining, extra puff at an attack. */
  breathHz: number; breathQ: number; breath: number; puff: number;
  /** Attack time at the start of a breath and for a tongued note (s). */
  attack: number; tongue: number;
  /** Brightness: low-pass cutoff at rest and how far loudness opens it (Hz). */
  dark: number; open: number;
  /** Scoop into a phrase (cents below), vibrato depth (cents) and rate (Hz). */
  scoop: number; vib: number; vibRate: number;
  /** Level trim, so every horn sits alike at the same velocity. */
  gain: number;
}

const WIND: Record<Wind, WindSpec> = {
  // A breathy subtone tenor: dark, lots of air, scoops, a slow wide vibrato on long notes.
  tenor: { breathHz: 1700, breathQ: 0.55, breath: 0.16, puff: 0.32, attack: 0.05, tongue: 0.022, dark: 750, open: 2000, scoop: 55, vib: 16, vibRate: 5.0, gain: 0.27 },
  // Harmon mute without the stem: close, focused, almost no vibrato.
  trumpet: { breathHz: 2600, breathQ: 0.9, breath: 0.05, puff: 0.14, attack: 0.03, tongue: 0.014, dark: 1400, open: 1900, scoop: 30, vib: 7, vibRate: 5.6, gain: 0.225 },
  // Low and middle register clarinet: woody, hollow, straight tone.
  clarinet: { breathHz: 1500, breathQ: 0.7, breath: 0.06, puff: 0.14, attack: 0.035, tongue: 0.02, dark: 1000, open: 1900, scoop: 0, vib: 3, vibRate: 5.2, gain: 0.43 },
  // Concert flute in its low and middle register: breathy, a gentle vibrato on everything held.
  flute: { breathHz: 2400, breathQ: 0.6, breath: 0.2, puff: 0.3, attack: 0.05, tongue: 0.025, dark: 1500, open: 2200, scoop: 0, vib: 12, vibRate: 5.3, gain: 0.45 },
};

const bell = (f: number, fc: number, oct: number, g: number): number => 1 + (g - 1) * Math.exp(-Math.pow(Math.log2(f / fc) / oct, 2));
const lowShelf = (f: number, fc: number, n: number): number => 1 / (1 + Math.pow(f / fc, n));
const highPass = (f: number, fc: number, n: number): number => Math.pow(f / fc, n) / (1 + Math.pow(f / fc, n));

/** Harmonic amplitude of each instrument: the reed or lips (source) shaped by the bore, bell or mute. */
function windPartial(inst: Wind, k: number, f0: number): number {
  const f = k * f0;
  switch (inst) {
    case 'tenor':
      return Math.pow(k, -0.6) * (k === 1 ? 1.2 : 1) * bell(f, 520, 0.8, 2.1) * bell(f, 1500, 0.6, 1.5) * bell(f, 2600, 0.5, 1.2) * lowShelf(f, 2300, 3);
    case 'trumpet':
      return Math.pow(k, -0.4) * (0.3 + 0.7 * highPass(f, 900, 2)) * bell(f, 1650, 0.5, 2.0) * lowShelf(f, 3000, 4);
    case 'clarinet': {
      const odd = k % 2 === 1;
      const evenLvl = f < 1600 ? 0.1 : 0.5;
      return (odd ? Math.pow(k, -0.85) : evenLvl * Math.pow(k, -0.9)) * bell(f, 1400, 0.6, 1.35) * lowShelf(f, 2500, 3);
    }
    case 'flute':
      return (k === 1 ? 1 : 0.5 * Math.pow(k, -1.6)) * lowShelf(f, 2800, 3) * (k === 2 ? 1.3 : 1);
  }
}

const WAVES = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();

/** The instrument's spectrum at one pitch, baked into a wave (formants stay put across the range). */
function windWave(ctx: BaseAudioContext, inst: Wind, midi: number): PeriodicWave {
  let m = WAVES.get(ctx);
  if (!m) {
    m = new Map();
    WAVES.set(ctx, m);
  }
  const key = `${inst}:${midi}`;
  let w = m.get(key);
  if (!w) {
    const f0 = midiToFreq(midi);
    const K = Math.max(2, Math.min(48, Math.floor(7000 / f0)));
    const real = new Float32Array(K + 1);
    const imag = new Float32Array(K + 1);
    let power = 0;
    for (let k = 1; k <= K; k++) {
      const a = windPartial(inst, k, f0);
      // Fixed, spread phases: a reed's waveform is not a pulse train.
      const ph = k * k * 0.73;
      real[k] = a * Math.cos(ph);
      imag[k] = a * Math.sin(ph);
      power += (a * a) / 2;
    }
    const norm = 0.5 / Math.sqrt(power);
    for (let k = 1; k <= K; k++) {
      real[k] *= norm;
      imag[k] *= norm;
    }
    w = ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    m.set(key, w);
  }
  return w;
}

interface WindNote { t: number; end: number; midi: number; vel: number; tongued: boolean; }

/**
 * One breath of a wind player: a group of notes, slurred or tongued, from one source. The pitch
 * moves under one continuous tone (no re-attack on a slur), the breath noise puffs on each attack,
 * loudness opens the tone, long notes take a delayed vibrato, and the first note scoops in.
 */
function playWindGroup(
  ctx: BaseAudioContext, out: AudioNode, breath: AudioBuffer, inst: Wind, notes: WindNote[], pan: number, ballad: boolean,
  cont = false
): void {
  if (!notes.length || noting) return;
  const spec = WIND[inst];
  const v = new Voice(ctx);
  const start = notes[0].t;
  const last = notes[notes.length - 1];
  const release = ballad ? 0.16 : 0.09;
  const end = last.end + release;
  const sorted = notes.map((n) => n.midi).sort((a, b) => a - b);
  const osc = v.src(ctx.createOscillator());
  osc.setPeriodicWave(windWave(ctx, inst, sorted[Math.floor(sorted.length / 2)]));
  osc.frequency.setValueAtTime(midiToFreq(notes[0].midi), start);
  notes.forEach((n, i) => {
    if (i === 0) return;
    const f = midiToFreq(n.midi);
    // A slur glides over a few milliseconds; the tongue masks a clean change.
    if (n.tongued) osc.frequency.setValueAtTime(f, n.t);
    else osc.frequency.setTargetAtTime(f, n.t - 0.012, 0.01);
  });

  const rate = 200;
  const len = end - start + 0.02;
  const N = Math.max(4, Math.ceil(len * rate));
  const amp = new Float32Array(N);
  const air = new Float32Array(N);
  const cut = new Float32Array(N);
  const det = new Float32Array(N);
  const drift = Math.random() * 6.28;
  // Turbulence in the air column: a little random flutter in loudness and pitch (smoothed noise).
  let sh = 0;
  let jt = 0;
  let k = 0;
  for (let i = 0; i < N; i++) {
    const t = start + i / rate;
    while (k < notes.length - 1 && t >= notes[k + 1].t) k++;
    const n = notes[k];
    const since = t - n.t;
    const fromStart = t - start;
    const lvl = n.vel;
    // Attack: a breath starts softer and slower than a tongued note inside a line.
    // (A line carried over the bar line is re-tongued, not a new breath.)
    const att = k === 0 ? (cont ? spec.tongue : spec.attack) : n.tongued ? spec.tongue : 0;
    let e: number;
    if (att > 0) {
      const dip = k === 0 ? 0 : 0.35;
      const x = clamp(since / att, 0, 1);
      e = lvl * (dip + (1 - dip) * (0.5 - 0.5 * Math.cos(Math.PI * x)));
      if (k > 0 && since < 0) e = lvl;
    } else e = lvl;
    // Long notes: a gentle swell then easing off, the way a player shapes a held note.
    const held = n.end - n.t;
    if (held > 0.45 && since > 0) {
      const x = since / held;
      e *= 0.93 + 0.12 * Math.sin(Math.PI * Math.min(1, x * 1.1)) - (x > 0.7 ? (x - 0.7) * 0.35 : 0);
    }
    // Breath support wavers a little.
    sh += 0.35 * (Math.random() * 2 - 1 - sh);
    jt += 0.2 * (Math.random() * 2 - 1 - jt);
    e *= 1 + 0.025 * Math.sin(2 * Math.PI * 3.1 * fromStart + drift) + 0.015 * Math.sin(2 * Math.PI * 7.3 * fromStart) + 0.05 * sh;
    // Release: the air stops.
    if (t > last.end) e *= Math.exp(-(t - last.end) / (release * 0.35));
    if (fromStart < 0.004) e *= fromStart / 0.004;
    amp[i] = Math.max(0, e) * spec.gain;
    const puff = att > 0 ? spec.puff * Math.exp(-Math.max(0, since) / 0.035) * (k === 0 && !cont ? 1 : 0.6) : 0;
    air[i] = Math.max(0, (spec.breath + puff) * Math.max(e, 0.05) * spec.gain);
    // Loudness opens the tone; the first few ms of an attack are darker still.
    cut[i] = spec.dark + spec.open * Math.min(1.2, e) * (att > 0 ? clamp(0.55 + since / 0.06, 0.55, 1) : 1);
    // Pitch: a scoop into the breath's first note, a delayed vibrato on long notes, a slow drift.
    let c = 2.5 * Math.sin(2 * Math.PI * 0.7 * fromStart + drift) + 4 * jt;
    if (k === 0 && !cont && spec.scoop > 0) c -= spec.scoop * Math.exp(-Math.max(0, since) / 0.045);
    if (held > 0.4 && since > 0.2) {
      const ramp = clamp((since - 0.2) / 0.35, 0, 1);
      c += spec.vib * (ballad ? 1.15 : 1) * ramp * Math.sin(2 * Math.PI * spec.vibRate * (since - 0.2));
    }
    det[i] = c;
  }
  osc.detune.setValueCurveAtTime(det, start, len);
  const toneGain = ctx.createGain();
  toneGain.gain.setValueCurveAtTime(amp, start, len);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.setValueCurveAtTime(cut, start, len);
  osc.connect(toneGain).connect(lp);

  const noise = v.src(ctx.createBufferSource());
  noise.buffer = breath;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = inst === 'flute' ? clamp(midiToFreq(notes[0].midi) * 3, 1800, 3600) : spec.breathHz;
  bp.Q.value = spec.breathQ;
  const airGain = ctx.createGain();
  airGain.gain.setValueCurveAtTime(air, start, len);
  noise.connect(bp).connect(airGain).connect(lp);
  lp.connect(v.to(out, pan));
  osc.start(start);
  osc.stop(start + len);
  noise.start(start, Math.random() * Math.max(0, breath.duration - len - 0.1));
  noise.stop(start + len);
}

/* =========================================================================
 * The band's memory and line-ups
 * ========================================================================= */

type Lead = Wind | 'guitar' | 'piano' | 'vibes';

interface LineUp {
  /** States the tune and takes the main solos. */
  lead: Lead;
  /** Comps behind everyone. */
  comp: 'piano' | 'guitar';
  /** Takes the quiet chorus (breakdown) and the second groove. */
  second: Lead;
  /** Suits a ballad. */
  ballad: boolean;
}

const LINEUPS: LineUp[] = [
  // Struck and plucked leads carry the station (V4-11): piano, vibraphone and archtop guitar.
  { lead: 'piano', comp: 'guitar', second: 'guitar', ballad: true },
  { lead: 'piano', comp: 'piano', second: 'vibes', ballad: false },
  { lead: 'vibes', comp: 'guitar', second: 'guitar', ballad: true },
  { lead: 'vibes', comp: 'piano', second: 'guitar', ballad: true },
  { lead: 'guitar', comp: 'piano', second: 'vibes', ballad: false },
  // Horns, a change of colour now and then.
  { lead: 'tenor', comp: 'piano', second: 'piano', ballad: true },
  { lead: 'tenor', comp: 'guitar', second: 'guitar', ballad: false },
  { lead: 'trumpet', comp: 'piano', second: 'piano', ballad: true },
  { lead: 'trumpet', comp: 'guitar', second: 'tenor', ballad: false },
  { lead: 'clarinet', comp: 'guitar', second: 'guitar', ballad: true },
  { lead: 'clarinet', comp: 'piano', second: 'piano', ballad: false },
  { lead: 'flute', comp: 'piano', second: 'vibes', ballad: true },
  { lead: 'guitar', comp: 'piano', second: 'piano', ballad: true },
  { lead: 'vibes', comp: 'piano', second: 'piano', ballad: false },
  { lead: 'piano', comp: 'piano', second: 'piano', ballad: true },
];

/** Range (MIDI) for improvised lines, and the octave the head is played in. */
const RANGE: Record<Lead, { lo: number; hi: number; head: number }> = {
  tenor: { lo: 50, hi: 74, head: -12 },
  trumpet: { lo: 60, hi: 81, head: 0 },
  clarinet: { lo: 57, hi: 82, head: 0 },
  flute: { lo: 65, hi: 88, head: 0 },
  guitar: { lo: 57, hi: 79, head: 0 },
  piano: { lo: 62, hi: 84, head: 0 },
  vibes: { lo: 60, hi: 86, head: 0 },
};

/** Loudness trims so every lead sits at the same level in the melody layer. */
const LEAD_GAIN: Record<Lead, number> = { tenor: 1, trumpet: 1, clarinet: 1, flute: 1, guitar: 1.14, piano: 2.5, vibes: 1.5 };

interface LineState {
  last: number;
  dir: number;
  phraseLeft: number;
  /** Length of the current phrase in beats (for its dynamic arc). */
  phraseLen?: number;
  restLeft: number;
  next: number | null;
  lastMotif?: LineNote[];
  motifEchoed?: boolean;
}

interface HeadNote { at: number; dur: number; midi: number; vel: number; }

interface Band {
  chapter: number;
  ballad: boolean;
  lineup: LineUp;
  lastLead: Lead | null;
  motor: Motor;
  bassLast: number;
  lead: LineState;
  second: LineState;
  pianoTied: boolean;
  lastComp: number;
  /** Ballad comping is pedalled: the notes the pedal is holding, and the chord they belong to. */
  pedalNotes: GrandNote[];
  pedalChord: string;
  accentNext: boolean;
  swirlFlip: boolean;
  /** The brushes are playing this phrase (false: they rest, and the hi-hat foot keeps time with the bass). */
  brushOn: boolean;
  /** Decided in the last bar of a phrase for the next one, so the drummer can sweep in or lift off in time. */
  brushPlan: { bar: number; section: SectionType; on: boolean } | null;
  /** The hands still clapping (a round of applause is scheduled a sixteenth at a time). */
  clappers: Clapper[];
  /** When the last glass was heard (s); NaN before the first bar. */
  lastClink: number;
  /** Glasses decided on a downbeat and handed to the room a sixteenth ahead, like the claps. */
  clinks: Clink[];
  /** When the last wind phrase stopped (s), so a line can carry over the bar line. */
  windEnd: number;
  heads: Map<string, HeadNote[][]>;
}

/** The line-up a chapter plays with: a new one each chapter, or at least a new voice on the tune; ballads pick from the gentler ones. */
/**
 * The chapter's band. The comping instrument is the chords' choice (so Lock Chords keeps the piano or
 * the guitar, BUG-AUD-05); the lead and the second soloist the melody's, among the line-ups with it.
 */
const TRIO_LEADS: readonly Lead[] = ['piano', 'vibes', 'guitar'];

function lineupFor(melodySeed: string, chordsSeed: string, chapter: number, ballad: boolean, lastLead: Lead | null, forced: Lead | undefined): LineUp {
  const r = new SeededRng(`${melodySeed}:jazz:lineup:${chapter}`);
  const comp: Lead = new SeededRng(`${chordsSeed}:jazz:comp:${chapter}`).chance(0.6) ? 'piano' : 'guitar';
  // About three chapters in four belong to the piano, the vibraphone or the guitar; a horn leads
  // the rest (on a ballad only the muted trumpet or the breathy tenor).
  const horn = r.chance(0.23);
  const family = (l: LineUp): boolean => (horn ? !TRIO_LEADS.includes(l.lead) && (!ballad || l.lead === 'trumpet' || l.lead === 'tenor') : TRIO_LEADS.includes(l.lead));
  let pool = LINEUPS.filter((l) => (!ballad || l.ballad) && l.lead !== lastLead && family(l));
  if (!pool.length) pool = LINEUPS.filter((l) => (!ballad || l.ballad) && l.lead !== lastLead);
  if (forced) pool = LINEUPS.filter((l) => l.lead === forced);
  const withComp = pool.filter((l) => l.comp === comp);
  return r.pick(withComp.length ? withComp : pool.length ? pool : LINEUPS);
}

/** A few piano keys spread over the band's range: with these rendered, every note has a key within reach to stand in for its own (grandPiano.ts). */
const PIANO_REACH = [64, 72, 56, 80, 48, 86];

/**
 * Asks for the sounds a line-up plays, ahead of need: made in idle moments on a live context (an
 * offline render makes each on first use, and this does nothing). The piano's comping and solo
 * range goes first (only when the line-up has a piano), then the guitar and the vibraphone from the
 * middle of their range outwards (they may state the tune from the second bar), then the kit and
 * the bass, which wait out the opening phrase.
 */
function warm(ctx: BaseAudioContext, lineup: LineUp): void {
  if (!isLive(ctx)) return;
  const insts = [lineup.lead, lineup.comp, lineup.second];
  if (insts.includes('piano')) {
    prewarmGrandIdle(ctx, PIANO_REACH, { hard: [false] });
    const keys: number[] = [];
    for (let m = 48; m <= 86; m += 2) keys.push(m);
    prewarmGrandIdle(ctx, keys);
  }
  const { wants } = noted(ctx, () => {
    if (insts.includes('guitar')) {
      // Comping shells and voicings sit low; the tune (in octaves) and the solos reach higher.
      const lo = lineup.comp === 'guitar' ? 40 : 53;
      for (let d = 0; d <= 22; d++) for (const m of d ? [62 + d, 62 - d] : [62]) if (m >= lo) guitarBuffer(ctx, m);
    }
    if (insts.includes('vibes')) for (let m = 60; m <= 86; m += 2) vibeBuffer(ctx, m);
    hatBuffer(ctx);
    kickBuffer(ctx);
    for (let v = 0; v < 4; v++) patBuffer(ctx, v);
    for (let m = BASS_LO; m <= BASS_HI; m++) bassBuffer(ctx, m);
    swishBuffer(ctx);
    tomBuffer(ctx, true);
    tomBuffer(ctx, false);
    rideBuffer(ctx);
  });
  enqueue(ctx, wants);
}

/** How long the first bar of a piece may wait for its sounds (ms); the sequencer's own wait is the same. */
const OPENING_RUSH_MS = 1500;

/**
 * Before a piece starts on a live context: the band runs through its first bars without a sound
 * (`bars`, in order, on a memory of its own), and exactly the buffers and piano keys those bars
 * play are made straight away, a few milliseconds at a time and in the order they are needed,
 * instead of inside each bar's scheduling pass (which froze the page for a moment at the first
 * bar). Returns a function that says whether the first bar's are all there, for the sequencer to
 * wait on; null when there is nothing to wait for. The later bars' sounds are not waited for:
 * they have until their bar comes.
 */
export function jazzOpening(bars: ComboStep[]): (() => boolean) | null {
  if (!bars.length || !isLive(bars[0].ctx)) return null;
  const { ctx } = bars[0];
  const mem: Record<string, unknown> = { forceLead: bars[0].mem.forceLead };
  const run = (list: ComboStep[]): { wants: Want[]; grand: GrandKey[] } =>
    noted(ctx, () => {
      for (const s of list) jazzStep({ ...s, step: 0, I: { ...s.I, vocals: 0 }, mem });
    });
  const first = run(bars.slice(0, 1));
  const next = run(bars.slice(1));
  const keys = Array.from(new Set(first.wants.map((w) => w.key)));
  enqueue(ctx, [...first.wants, ...next.wants], OPENING_RUSH_MS);
  const grand = [...first.grand, ...next.grand];
  if (grand.length) grandWant(ctx, grand, { rush: grand.length, rushMs: OPENING_RUSH_MS });
  // (The rest of what the line-up plays is asked for when the first bar is planned for real, and made in idle moments.)
  const c = cacheOf(ctx);
  const ready = (): boolean => keys.every((k) => c.bufs.has(k)) && grandReady(ctx, first.grand);
  return ready() ? null : ready;
}

function band(s: ComboStep): Band {
  let b = s.mem.jazz as Band | undefined;
  if (!b) {
    b = {
      chapter: -1, ballad: false, lineup: LINEUPS[0], lastLead: null, motor: { rate: 4.6, depth: 0.3 }, bassLast: 38,
      lead: { last: 70, dir: 1, phraseLeft: 0, restLeft: 2, next: null },
      second: { last: 70, dir: 1, phraseLeft: 0, restLeft: 2, next: null },
      pianoTied: false, lastComp: -1, pedalNotes: [], pedalChord: '', accentNext: false, swirlFlip: false, brushOn: false, brushPlan: null, clappers: [], lastClink: NaN, clinks: [], windEnd: -1, heads: new Map(),
    };
    s.mem.jazz = b;
  }
  if (b.chapter !== s.chapterIndex) {
    b.chapter = s.chapterIndex;
    // A ballad is whatever the sequencer slowed down (StyleSpec.chapterTempo), so the band and the clock agree.
    b.ballad = s.six * 16 > (240 / s.cfg.bpm) * 1.12;
    // (`forceLead` lets an audit pin one lead instrument.)
    b.lineup = lineupFor(s.seeds.melody, s.seeds.chords, s.chapterIndex, b.ballad, b.lastLead, s.mem.forceLead as Lead | undefined);
    b.lastLead = b.lineup.lead;
    if (!noting) warm(s.ctx, b.lineup);
    const m = new SeededRng(`${s.seeds.melody}:jazz:motor:${s.chapterIndex}`);
    b.motor = { rate: m.range(3.6, 5.2), depth: m.range(0.18, 0.3) };
    b.heads.clear();
    const rl = RANGE[b.lineup.lead];
    b.lead = { last: Math.round((rl.lo + rl.hi) / 2), dir: 1, phraseLeft: 0, restLeft: 2, next: null };
    const r2 = RANGE[b.lineup.second];
    b.second = { last: Math.round((r2.lo + r2.hi) / 2), dir: 1, phraseLeft: 0, restLeft: 2, next: null };
  }
  return b;
}

/** The line-up of the current chapter (for an audit or the UI). */
export function jazzLineup(mem: Record<string, unknown>): { lead: string; comp: string; second: string; ballad: boolean } | null {
  const b = mem.jazz as Band | undefined;
  return b ? { lead: b.lineup.lead, comp: b.lineup.comp, second: b.lineup.second, ballad: b.ballad } : null;
}

/* =========================================================================
 * The head: one composed melody per tune, fitted to the changes
 * ========================================================================= */

/** Two-bar rhythm cells for heads: [eighth slot 0..15, length in eighths]. */
const HEAD_CELLS: Array<Array<[number, number]>> = [
  [[0, 3], [3, 2], [6, 1], [7, 6]],
  [[2, 1], [3, 2], [5, 2], [7, 5]],
  [[0, 2], [2, 2], [4, 1], [5, 3], [10, 4]],
  [[1, 1], [2, 1], [3, 2], [6, 2], [9, 5]],
  [[0, 3], [3, 3], [6, 3], [9, 3], [12, 4]],
  [[3, 1], [4, 1], [5, 1], [6, 1], [7, 6]],
  [[0, 4], [4, 1], [5, 1], [6, 2], [8, 6]],
  [[1, 2], [3, 1], [4, 2], [6, 1], [7, 5]],
  // Eighth-note heads: a run that lands, a breath, and a pickup.
  [[0, 1], [1, 1], [2, 1], [3, 1], [4, 2], [7, 1], [8, 4], [13, 1], [14, 2]],
  [[1, 1], [2, 1], [3, 1], [4, 1], [5, 2], [8, 1], [9, 1], [10, 3], [14, 2]],
  [[0, 2], [3, 1], [4, 1], [5, 1], [6, 1], [7, 3], [11, 1], [12, 4]],
  [[2, 1], [3, 1], [4, 1], [5, 1], [6, 2], [9, 1], [10, 1], [11, 5]],
];
/** Ballad heads: long notes, a few pickups, room to breathe. */
const BALLAD_CELLS: Array<Array<[number, number]>> = [
  [[0, 6], [6, 1], [7, 1], [8, 8]],
  [[0, 3], [3, 1], [4, 4], [10, 2], [12, 4]],
  [[1, 1], [2, 6], [8, 2], [10, 6]],
  [[0, 4], [4, 2], [6, 2], [8, 7]],
  [[0, 2], [2, 2], [4, 8], [14, 2]],
];
/** Cadence cells: a long note to close a section. */
const CADENCE_CELLS: Array<Array<[number, number]>> = [
  [[0, 2], [2, 2], [4, 10]],
  [[1, 1], [2, 1], [3, 12]],
  [[0, 6], [6, 9]],
  [[0, 1], [1, 1], [2, 1], [3, 11]],
];

interface Phrase { cell: Array<[number, number]>; steps: number[]; anchor: number; }

/** The same rhythm with some of its steps turned the other way: a variation that is still the motif. */
function varyPhrase(rng: SeededRng, p: Phrase, anchor: number): Phrase {
  return { cell: p.cell, steps: p.steps.map((d, i) => (i === 0 ? 0 : rng.chance(0.35) ? -d : d)), anchor };
}

function makePhrase(rng: SeededRng, cells: Array<Array<[number, number]>>, anchor: number): Phrase {
  const cell = rng.pick(cells);
  const steps = cell.map((_, i) => (i === 0 ? 0 : rng.chance(0.2) ? rng.pick([-3, 3, 2, -2]) : rng.pick([-1, -1, 1, 1, 0, 2, -2])));
  return { cell, steps, anchor };
}

const HEAD_LO = 65;
const HEAD_HI = 84;

/** Fits a two-bar phrase to the changes starting at `bar` of the chart, appending to `out`. */
function fitPhrase(p: Phrase, chords: ChordStep[], bar: number, out: HeadNote[][], transpose = 0): void {
  let cur = p.anchor + transpose;
  p.cell.forEach(([slot, len], i) => {
    const b = bar + Math.floor(slot / 8);
    if (b >= out.length) return;
    const beat = Math.floor((slot % 8) / 2);
    const chord = chords[b];
    const info = infoOf(beat >= 2 && chord.half ? chord.half : chord);
    if (i > 0) {
      const lad = ladder(info.scale, HEAD_LO - 4, HEAD_HI + 4);
      let idx = lad.indexOf(nearestIn(info.scale, cur, HEAD_LO - 4, HEAD_HI + 4));
      idx = clamp(idx + p.steps[i], 0, lad.length - 1);
      cur = lad[idx];
    }
    const strong = slot % 2 === 0 || len >= 3;
    // A bar's downbeat lands on a guide tone (the third or the seventh), so the tune spells the changes.
    const guide = [info.tones[1], info.tones[3] ?? info.tones[2]].filter((x): x is number => x !== undefined);
    if (slot % 8 === 0 && guide.length) cur = nearestIn(guide, cur, HEAD_LO, HEAD_HI);
    else if (strong) cur = nearestIn(info.targets, cur, HEAD_LO, HEAD_HI);
    cur = clamp(cur, HEAD_LO, HEAD_HI);
    // Accents on the off-beat eighths, a little lift on the long notes: never two notes quite alike.
    const vel = (slot % 2 === 1 ? 0.8 : 0.72) + (len >= 4 ? 0.04 : 0) + ((i * 7) % 5) * 0.012;
    out[b].push({ at: (slot % 8) / 2, dur: len / 2, midi: cur, vel });
  });
}

/** The head for bank A (bank B plays it transposed). */
function composeHead(prog: Progression, seed: string, chapter: number, ballad: boolean): HeadNote[][] {
  const rng = new SeededRng(`${seed}:jazz:head:${chapter}`);
  const chords = prog.chords;
  const out: HeadNote[][] = chords.map(() => []);
  const anchor = rng.int(70, 77);
  const cells = ballad ? BALLAD_CELLS : HEAD_CELLS;
  if (isBlues(prog)) {
    // A riff stated three ways: over I, again over IV, then an answer over the ii-V and a closing figure.
    const riff = makePhrase(rng, cells, anchor);
    const answer = makePhrase(rng, cells, anchor + rng.int(-2, 3));
    fitPhrase(riff, chords, 0, out);
    if (rng.chance(0.5)) fitPhrase(riff, chords, 2, out);
    fitPhrase(riff, chords, 4, out);
    fitPhrase(answer, chords, 8, out);
    fitPhrase(makePhrase(rng, CADENCE_CELLS, anchor - 2), chords, 10, out);
    // The blues breathes like the AABA tunes: rests, a phrase arc, ghosted passing notes (A8).
    return shapeHead(out);
  }
  // AABA (V4-14): one two-bar motif makes the A: stated, sequenced, varied (the same rhythm), and a
  // cadence. The second A repeats the first note for note with a new cadence that leads to the
  // bridge; the bridge has a rhythm of its own; the last A is the first again.
  const a1 = makePhrase(rng, cells, anchor);
  const a2 = { ...a1, anchor: anchor + rng.pick([2, 3, -2]) };
  const a3 = varyPhrase(rng, a1, anchor + 1);
  const cad = makePhrase(rng, CADENCE_CELLS, anchor - 1);
  const cad2 = makePhrase(rng, CADENCE_CELLS.filter((c) => c !== cad.cell), anchor + 1);
  const bridgeCells = cells.filter((c) => c !== a1.cell);
  const bridge = makePhrase(rng, bridgeCells.length ? bridgeCells : cells, anchor + rng.pick([-3, 4]));
  const bridgeCad = makePhrase(rng, CADENCE_CELLS, anchor + 2);
  for (const [start, end] of [[0, cad], [8, cad2], [24, cad]] as const) {
    fitPhrase(a1, chords, start, out);
    fitPhrase(a2, chords, start + 2, out);
    fitPhrase(a3, chords, start + 4, out);
    fitPhrase(end, chords, start + 6, out);
  }
  fitPhrase(bridge, chords, 16, out);
  fitPhrase({ ...bridge, anchor: bridge.anchor + 2 }, chords, 18, out);
  fitPhrase(varyPhrase(rng, bridge, bridge.anchor - 1), chords, 20, out);
  fitPhrase(bridgeCad, chords, 22, out);
  return shapeHead(out);
}

/**
 * Breath and dynamics for a head (V4-14), two bars at a time: the notes sound for at most three
 * quarters of the time (the longest are shortened), the phrase swells toward its highest note and
 * eases off at its end, and short off-beat passing notes are ghosted.
 */
function shapeHead(out: HeadNote[][]): HeadNote[][] {
  for (let g = 0; g < out.length; g += 2) {
    const notes = [...(out[g] ?? []).map((n) => ({ n, abs: n.at })), ...(out[g + 1] ?? []).map((n) => ({ n, abs: 4 + n.at }))].sort((x, y) => x.abs - y.abs);
    if (!notes.length) continue;
    const span = (out[g + 1] ? 8 : 4);
    const sound = (): number => notes.reduce((a, x, i) => a + Math.min(x.n.dur, (notes[i + 1]?.abs ?? span) - x.abs), 0);
    let excess = sound() - span * 0.75;
    for (const x of [...notes].sort((p, q) => q.n.dur - p.n.dur)) {
      if (excess <= 0) break;
      const cut = Math.min(excess, Math.max(0, x.n.dur - 0.5) * 0.5);
      x.n.dur -= cut;
      excess -= cut;
    }
    let peak = 0;
    notes.forEach((x, i) => { if (x.n.midi > notes[peak].n.midi) peak = i; });
    notes.forEach((x, i) => {
      const dist = Math.abs(i - peak) / Math.max(1, notes.length - 1);
      x.n.vel *= 0.9 + 0.14 * (1 - dist);
      if (i === notes.length - 1) x.n.vel *= 0.9;
      if (Math.abs((x.n.at % 1) - 0.5) < 0.01 && x.n.dur <= 0.5) x.n.vel *= 0.82;
    });
  }
  return out;
}

function headFor(s: ComboStep, b: Band): HeadNote[][] {
  const key = `${s.chartBank}`;
  let head = b.heads.get(key);
  if (!head) {
    const base = composeHead(s.progA, s.seeds.melody, s.chapterIndex, b.ballad);
    if (s.chartBank === 'A') head = base;
    else {
      let shift = pc(s.progB.rootKey - s.progA.rootKey);
      if (shift > 6) shift -= 12;
      head = base.map((bar, i) => bar.map((n) => {
        const chord = s.progB.chords[i];
        const info = infoOf(n.at >= 2 && chord.half ? chord.half : chord);
        let m = n.midi + shift;
        if (m > HEAD_HI + 2) m -= 12;
        if (m < HEAD_LO - 2) m += 12;
        // Transposition keeps the tune; this only guards the range fold.
        if (!info.scale.includes(pc(m)) && !info.targets.includes(pc(m))) m = nearestIn(info.targets, m, HEAD_LO - 2, HEAD_HI + 2);
        return { ...n, midi: m };
      }));
    }
    b.heads.set(key, head);
  }
  return head;
}

/* =========================================================================
 * Improvised lines: chord tones on the beat, approach notes on the swung "and",
 * an enclosure triplet now and then, phrases separated by breaths
 * ========================================================================= */

interface LineNote { at: number; dur: number; midi: number; vel: number; }

function improviseBar(
  rng: SeededRng, st: LineState, chordAt: (beat: number) => JazzChordInfo, intensity: number, lo: number, hi: number
): LineNote[] {
  // Positions are in beats; a half beat is the swung "and" once scheduled.
  const notes: LineNote[] = [];
  const I = clamp(intensity, 0, 1);
  st.last = clamp(st.last, lo, hi);

  // Motivic recall: ~30% of the time after playing a 2-5 note phrase, answer or sequence that same
  // rhythmic contour over the new chord (transposed cleanly onto the new chord's guide tones).
  if (st.lastMotif && st.lastMotif.length >= 2 && st.lastMotif.length <= 5 && !st.motifEchoed && st.restLeft === 0 && rng.chance(0.32)) {
    // The answer starts within reach of where the line stopped (no leap of more than a sixth over the bar line).
    const motif = st.lastMotif;
    const shifts = [-3, -2, 2, 3, 4].filter((d) => Math.abs(clamp(motif[0].midi + d, lo, hi) - st.last) <= 8);
    const shift = rng.pick(shifts.length ? shifts : [-3, -2, 2, 3, 4]);
    let prev = -1;
    const echoed: LineNote[] = motif.map((m, idx) => {
      const info = chordAt(m.at);
      const want = clamp(m.midi + shift, lo, hi);
      const pool = idx === 0 || idx === motif.length - 1 ? info.targets : info.scale;
      // Two different notes of the motif stay two different notes.
      const midi = nearestIn(pool, want, lo, hi, idx > 0 && motif[idx - 1].midi !== m.midi ? prev : undefined);
      prev = midi;
      return { at: m.at, dur: m.dur, midi, vel: clamp(m.vel * (0.94 + idx * 0.03), 0.25, 1) };
    });
    st.last = echoed[echoed.length - 1].midi;
    st.motifEchoed = true;
    st.restLeft = rng.int(1, 3);
    st.phraseLeft = 0;
    return echoed;
  }

  const pickTarget = (info: JazzChordInfo, from: number): number => {
    if (from >= hi - 3) st.dir = -1;
    else if (from <= lo + 3) st.dir = 1;
    else if (rng.chance(0.16)) st.dir = -st.dir;
    const cands = ladder(info.targets, lo, hi).filter((m) => m !== from && (m - from) * st.dir > 0 && Math.abs(m - from) <= 5);
    if (cands.length) return rng.chance(0.7) ? cands.reduce((a, m) => (Math.abs(m - from) < Math.abs(a - from) ? m : a)) : rng.pick(cands);
    st.dir = -st.dir;
    return nearestIn(info.targets, from + st.dir * 2, lo, hi, from);
  };
  for (let beat = 0; beat < 4; beat++) {
    const info = chordAt(beat);
    if (st.restLeft > 0) {
      st.restLeft--;
      // A pickup on the swung "and" leading into the phrase.
      if (st.restLeft === 0 && rng.chance(0.45)) {
        const target = pickTarget(chordAt(beat + 1), st.last);
        st.next = target;
        const pick = rng.chance(0.5) ? target - 1 : target + (info.scale.includes(pc(target + 2)) ? 2 : 1);
        notes.push({ at: beat + 0.5, dur: 0.5, midi: clamp(pick, lo, hi), vel: 0.62 });
        st.last = pick;
      }
      continue;
    }
    if (st.phraseLeft <= 0) {
      st.phraseLeft = rng.int(Math.round(3 + 3 * I), Math.round(6 + 8 * I));
      st.phraseLen = st.phraseLeft;
      st.next = null;
    }
    // The phrase's arc (V4-14): it swells toward its middle and eases off at its end.
    const prog = 1 - st.phraseLeft / Math.max(1, st.phraseLen ?? st.phraseLeft);
    const arcVel = 0.9 + 0.16 * Math.sin(Math.PI * clamp(prog, 0, 1));
    const target = st.next !== null && info.scale.concat(info.targets).includes(pc(st.next)) ? st.next : pickTarget(info, st.last);
    st.next = null;
    const lastBeat = st.phraseLeft === 1;
    const arc = (target - (lo + hi) / 2) / 24;
    const base = (0.6 + 0.22 * I + arc * 0.15) * (0.94 + rng.next() * 0.12) * arcVel;
    if (lastBeat) {
      // End of a breath: a long chord tone, or a short accented "bop" on the "and".
      if (rng.chance(0.35)) notes.push({ at: beat + 0.5, dur: 0.4, midi: target, vel: base + 0.12 });
      else notes.push({ at: beat, dur: rng.pick([1, 1.5, 2, 2.5]), midi: target, vel: base * 0.92 });
      st.last = target;
      st.phraseLeft = 0;
      st.restLeft = rng.int(Math.round(1 + (1 - I) * 2), Math.round(3 + (1 - I) * 5));
      continue;
    }
    st.phraseLeft--;
    const nextInfo = chordAt(beat + 1);
    const next = pickTarget(nextInfo, target);
    const r = rng.next();
    const pTrip = 0.03 + 0.1 * I;
    const pPair = 0.25 + 0.5 * I;
    if (r < pTrip) {
      // Enclosure: the target, then the scale note above the next target and the half step below it.
      const above = nearestIn(nextInfo.scale, next + 2, next + 1, next + 2);
      notes.push({ at: beat, dur: 0.34, midi: target, vel: base });
      notes.push({ at: beat + 1 / 3, dur: 0.34, midi: clamp(above, lo, hi), vel: base - 0.08 });
      notes.push({ at: beat + 2 / 3, dur: 0.34, midi: clamp(next - 1, lo, hi), vel: base - 0.04 });
      st.next = next;
      st.last = next - 1;
    } else if (r < pTrip + pPair) {
      // Two swung eighths: the target, then an approach to the next one.
      let app: number;
      const between = ladder(info.scale, Math.min(target, next) + 1, Math.max(target, next) - 1);
      const q = rng.next();
      if (between.length && q < 0.45) app = between[Math.floor(between.length / 2)];
      else if (q < 0.75) app = next + (next > target ? -1 : 1);
      else app = nearestIn(info.scale, next + (next > target ? 2 : -2), lo, hi, next);
      if (app === target) app = next - 1;
      // Passing notes on the "and" are often ghosted, the way a horn or a right hand lets them fall.
      const ghost = rng.chance(0.3);
      notes.push({ at: beat, dur: 0.62, midi: target, vel: base });
      notes.push({ at: beat + 0.5, dur: 0.45, midi: clamp(app, lo, hi), vel: (base + 0.05) * (ghost ? 0.62 : 1) });
      st.next = next;
      st.last = app;
    } else if (rng.chance(0.15)) {
      // Syncopation: lay off the beat, hit the "and".
      notes.push({ at: beat + 0.5, dur: 0.5, midi: target, vel: base + 0.06 });
      st.last = target;
    } else {
      notes.push({ at: beat, dur: 0.9, midi: target, vel: base });
      st.last = target;
    }
  }
  if (notes.length >= 2 && notes.length <= 5) {
    st.lastMotif = notes;
    st.motifEchoed = false;
  }
  return notes;
}

/* =========================================================================
 * Walking bass
 * ========================================================================= */

const BASS_LO = 31;
const BASS_HI = 50;

/** One bar of quarter notes (or a two-feel), as [beat, midi, length in beats, velocity, slide cents]. */
type BassNote = [number, number, number, number, number];

function bassBar(
  rng: SeededRng, b: Band, chord: ChordStep, next: ChordStep, walking: boolean, extraSkip: boolean
): BassNote[] {
  const notes: BassNote[] = [];
  const c1 = chord;
  const c2 = chord.half;
  const near = (pcs: number[], from: number, dir = 0, same = false): number => {
    let best = from;
    let bestD = 1e9;
    for (let m = BASS_LO; m <= BASS_HI; m++) {
      if (!pcs.includes(pc(m))) continue;
      if (m === from && !same) continue;
      const d = Math.abs(m - from) + (dir !== 0 && (m - from) * dir < 0 ? 5 : 0);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  };
  const rootNear = (c: ChordStep, from: number): number => {
    // Prefer the lower octave around the middle of the instrument.
    const m = near([c.rootPc], from, 0, true);
    return m > 45 && m - 12 >= BASS_LO ? m - 12 : m;
  };
  const approach = (targetRoot: number, from: number): number => {
    const opts = [targetRoot - 1, targetRoot + 1, targetRoot + 7 > BASS_HI ? targetRoot - 5 : targetRoot + 7, targetRoot - 2];
    const weights = [3, 2.5, 2, 1];
    const ok = opts.map((m, i) => (m >= BASS_LO && m <= BASS_HI && m !== from ? weights[i] / (1 + Math.abs(m - from) / 6) : 0));
    return rng.weighted(opts, ok.some((w) => w > 0) ? ok : [1, 0, 0, 0]);
  };
  // A slide into a note from a half step below, now and then (more on the roots after a leap).
  const slideInto = (to: number, from: number): number => (Math.abs(to - from) >= 5 && rng.chance(0.22) ? 100 : rng.chance(0.05) ? 60 : 0);
  const i1 = infoOf(c1);
  let last = b.bassLast;
  const r1 = rootNear(c1, last);
  if (!walking) {
    // Two-feel: root on one, the fifth (or the next chord) on three, a swung pickup now and then.
    const third = c2 ? rootNear(c2, r1) : near([i1.tones[2] ?? i1.tones[0]], r1);
    notes.push([0, r1, 1.9, 0.95, slideInto(r1, last)]);
    notes.push([2, third, rng.chance(0.35) ? 1.4 : 1.9, 0.85, 0]);
    if (notes[1][2] < 1.5) notes.push([3.5, approach(rootNear(next, third), third), 0.4, 0.62, 0]);
    b.bassLast = third;
    return notes;
  }
  notes.push([0, r1, 0.96, 0.95, slideInto(r1, last)]);
  last = r1;
  const nextRoot = rootNear(next, last);
  if (c2) {
    const r2 = rootNear(c2, last);
    const mid = rng.chance(0.55) ? approach(r2, last) : near(i1.tones.slice(1), last, r2 > last ? 1 : -1);
    notes.push([1, mid, 0.96, 0.84, 0]);
    notes.push([2, r2, 0.96, 0.92, 0]);
    notes.push([3, approach(rootNear(next, r2), r2), 0.96, 0.85, 0]);
    b.bassLast = notes[3][1];
  } else {
    // Walk up or down through the chord, then approach the next root.
    const dir = last > 42 ? -1 : last < 36 ? 1 : nextRoot >= last ? 1 : -1;
    const n2 = rng.chance(0.3) ? near(i1.scale, last + dir * 2, dir) : near(i1.tones.slice(1), last, dir);
    const n3 = near(rng.chance(0.65) ? i1.tones : i1.scale, n2, dir);
    const target = rootNear(next, n3);
    let n4 = approach(target, n3);
    if (n4 === n3) n4 = target + 1;
    notes.push([1, n2, 0.96, 0.82, 0]);
    notes.push([2, n3, 0.96, 0.9, slideInto(n3, n2)]);
    notes.push([3, n4, 0.96, 0.85, 0]);
    b.bassLast = n4;
  }
  if (extraSkip && rng.chance(0.3)) {
    // A skip: a ghosted triplet note just before a beat, the way the right hand "drops" the string.
    const beat = rng.pick([1, 3]);
    const target = notes.find((n) => n[0] === beat);
    if (target) notes.push([beat - 1 / 3, target[1], 0.3, 0.42, 0]);
  }
  return notes;
}

/* =========================================================================
 * Comping
 * ========================================================================= */

/** Hits per bar: [eighth slot 0..7, length in beats]; a length of -1 anticipates the next bar's chord. */
type Comp = Array<[number, number]>;
const COMP_SPARSE: Comp[] = [[[0, 1.6]], [[3, 1.2]], [[1, 0.8], [4, 1.2]], [[4, 1.6]], [[0, 1], [7, -1]]];
const COMP_MED: Comp[] = [
  [[0, 0.6], [3, 0.5]], // the Charleston
  [[1, 0.5], [4, 0.8]], // reverse Charleston
  [[2, 0.35], [6, 0.35]],
  [[3, 0.5], [7, -1]],
  [[0, 0.4], [5, 0.5]],
  [[1, 0.4], [3, 0.4], [6, 0.6]],
  [[2, 0.4], [5, 0.4], [7, -1]],
];
const COMP_BUSY: Comp[] = [
  [[0, 0.35], [3, 0.35], [5, 0.35], [7, -1]],
  [[1, 0.3], [3, 0.3], [6, 0.5]],
  [[0, 0.3], [2, 0.3], [5, 0.3], [7, -1]],
  [[1, 0.3], [2, 0.3], [4, 0.4], [7, -1]],
];
/** Ballad comping: whole and half-bar chords, sometimes rolled. */
const COMP_BALLAD: Comp[] = [[[0, 3.6]], [[0, 1.8], [4, 1.8]], [[1, 3]], [[0, 2.5], [6, 1]]];

/** A guitarist's shell voicing: root on a low string, the seventh (or sixth) and the third above. */
function guitarShell(chord: ChordStep): number[] {
  const info = infoOf(chord);
  // Root on the fifth or sixth string (G2-F#3), clear of most of the walking bass.
  let root = 43 + pc(chord.rootPc - 7);
  if (root > 54) root -= 12;
  const seventh = info.tones[3] ?? info.tones[2];
  const third = info.tones[1];
  const s = root + pc(seventh - chord.rootPc);
  const t = root + 12 + pc(third - chord.rootPc);
  return [root, s < root + 7 ? s + 12 : s, t];
}

/* =========================================================================
 * Drums: when the brushes play and when they rest
 * ========================================================================= */


const isHorn = (inst: Lead): boolean => inst === 'tenor' || inst === 'trumpet' || inst === 'clarinet' || inst === 'flute';

/**
 * Whether the brushes play the phrase that starts at `barInSection`. A drummer in a room like this
 * lays out a good part of the evening: the bass and a hi-hat foot on 2 and 4 are enough for the
 * intro, the quiet chorus, a piano, guitar or vibraphone solo, and most of a ballad.
 *
 *  - Medium tempo: in for the tune (the head, in and out) and for the horn solos, the peaks and the
 *    fours. Out for the intro and the quiet chorus, behind the second soloist unless it is a horn
 *    (at high Energy they come back for the second half of that solo), behind the first chorus of
 *    a piano solo on a 32-bar tune, and for the last phrase of the tune, which is left to the
 *    bass and the hi-hat before the final chord.
 *  - Low Energy: the first solo choruses stroll too (the brushes come back for the peaks).
 *  - Ballads: the tune itself is played without them (in and out); very soft brushes come in for
 *    the solo choruses on either side of the quiet middle.
 *
 * `sectionBars` is null when the phrase opens the next section, whose length is not known yet.
 */
function brushesWanted(
  section: SectionType, barInSection: number, sectionBars: number | null, phraseLen: number, tuneBars: number,
  ballad: boolean, lineup: LineUp, energy: number
): boolean {
  // Ballads (V4-13): soft brush circles throughout, after the opening phrase and before the last one.
  if (ballad) {
    if (section === 'intro') return barInSection >= phraseLen;
    if (section === 'outro') return sectionBars === null || barInSection < sectionBars - phraseLen;
    return true;
  }
  switch (section) {
    case 'intro':
    case 'breakdown':
      return false;
    case 'build':
      return energy >= 0.25 && !(lineup.lead === 'piano' && tuneBars >= 24);
    case 'build2':
      return energy >= 0.25;
    case 'grooveB':
      if (isHorn(lineup.second)) return true;
      return energy >= 0.8 && sectionBars !== null && barInSection >= sectionBars / 2;
    case 'outro':
      return sectionBars === null || barInSection < sectionBars - phraseLen;
    default:
      return true;
  }
}

/* =========================================================================
 * Drums: triplet cells for the drummer's fours
 * ========================================================================= */

/** Three triplet partials per beat. S brush slap, s ghost tap, W short sweep, H/L toms, K bass drum. No cymbals. */
const SOLO_CELLS = ['S..', 'S.s', 's.S', 'SsS', 'K.S', 'S.H', 'H.L', 'L..', '.sS', 'S.K', 'HHL', 'sss', 'K..', 'W..', 'W.S', 's..'];
const SOLO_BUILD = ['SsS', 'HHL', 'SSS', 'S.L', 'sSS', 'LLK'];

/* =========================================================================
 * The room: polite applause and the odd glass, with the Café murmur
 * ========================================================================= */

/** Below this murmur level the room is silent. */
const CROWD_MIN = 0.03;
/**
 * The room can never be louder than this (linear, about -22 dBFS): the background joins the music
 * after the master limiter, so what it adds has to fit in the room the limiter leaves under the ceiling.
 */
const CROWD_CEILING = 0.08;

/** One pair of hands heard from across a small room: a short burst through the hollow of the palms, and the room ringing after it. */
function clapBuffer(ctx: BaseAudioContext, variant: number): AudioBuffer {
  return cached(ctx, `clap:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.36);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rnd = noiseGen(4201 + variant * 733);
    // Cupped hands are lower and rounder, flat hands higher and drier.
    const cup = (variant % 5) / 4;
    const tau = 0.007 + 0.005 * cup;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      out[i] = rnd() * Math.min(1, t / 0.0015) * (Math.exp(-t / tau) + 0.34 * Math.exp(-t / 0.05) + 0.1 * Math.exp(-t / 0.11));
    }
    filterInPlace(out, sr, 'bp', 1950 - 950 * cup + (variant >= 5 ? 170 : 0), 1.1);
    filterInPlace(out, sr, 'hp', 420, 0.7);
    // Heard across the room the crack of a clap is gone: round its top off, so that a dozen hands
    // make a soft patter and not a row of spikes.
    scale(out, 1 / peakOf(out));
    for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * 3.2);
    filterInPlace(out, sr, 'lp', 3400, 0.6);
    edges(out, sr, 0.001, 0.04);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

/** A glass touched against another, or a cup set down on its saucer. Small and far away. */
function clinkBuffer(ctx: BaseAudioContext, kind: 'glass' | 'saucer', variant: number): AudioBuffer {
  return cached(ctx, `clink:${kind}:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * (kind === 'glass' ? 0.6 : 0.3));
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rng = new SeededRng(`jazz:clink:${kind}:${variant}`);
    if (kind === 'glass') {
      // Two thin bowls ring for a moment: a few inharmonic partials each, the second glass a shade sharper and a hair later.
      const f0 = 2250 + variant * 420;
      for (const [f, at, g] of [[f0, 0, 1], [f0 * 1.19, 0.011, 0.6]]) {
        [1, 2.32, 4.25].forEach((ratio, k) => addMode(out, sr, f * ratio, g * [1, 0.4, 0.14][k], [0.11, 0.065, 0.035][k] * (0.85 + rng.next() * 0.3), rng.next() * 6.283, Math.floor(at * sr)));
      }
    } else {
      // Glazed china: duller, damped by the hand; the cup settles a moment after it lands.
      for (const [at, g] of [[0, 1], [0.062 + variant * 0.012, 0.42]]) {
        const from = Math.floor(at * sr);
        [1480, 2390, 3610, 4900].forEach((f, k) => addMode(out, sr, f * (1 + variant * 0.06), g * [1, 0.6, 0.3, 0.1][k], [0.03, 0.022, 0.014, 0.009][k], rng.next() * 6.283, from));
        addMode(out, sr, 430, g * 0.5, 0.012, 0, from);
      }
    }
    filterInPlace(out, sr, 'lp', 6000, 0.6);
    edges(out, sr, 0.0008, 0.05);
    scale(out, 0.9 / peakOf(out));
    return buffer;
  });
}

/** Ten pairs of hands, two glasses, two cups. */
const ROOM_SOUNDS = 14;

function roomSound(ctx: BaseAudioContext, k: number): AudioBuffer {
  return k < 10 ? clapBuffer(ctx, k) : clinkBuffer(ctx, k < 12 ? 'glass' : 'saucer', k % 2);
}

/** One person applauding: when the next clap falls, how fast, until when. */
interface Clapper { next: number; period: number; stop: number; level: number; pan: number; variant: number; rate: number; count: number; }

interface CrowdNodes { input: AudioNode; out: GainNode; level: number; warmed: number; }

/** A glass or saucer due at `when`. */
interface Clink { when: number; saucer: boolean; variant: number; level: number; pan: number; rate: number; }

/**
 * Plays the glasses due before `until`. A glass is decided on the downbeat, up to a bar ahead; held
 * back until then, it goes with the band when the station is changed instead of ringing over the next.
 */
function flushClinks(ctx: BaseAudioContext, nodes: CrowdNodes, b: Band, until: number): void {
  if (!b.clinks.length) return;
  b.clinks = b.clinks.filter((c) => {
    if (c.when >= until) return true;
    hit(ctx, nodes.input, clinkBuffer(ctx, c.saucer ? 'saucer' : 'glass', c.variant), c.when, c.level, c.pan, c.rate);
    return false;
  });
}

const CROWDS = new WeakMap<AudioNode, CrowdNodes>();

/**
 * The room's output: its own early reflections, a gain that follows the murmur slider, and a soft
 * ceiling a long way below the music's, so that nothing the room does can reach the master's limit.
 */
function crowdNodes(ctx: BaseAudioContext, dest: AudioNode): CrowdNodes {
  let c = CROWDS.get(dest);
  if (!c) {
    const out = ctx.createGain();
    out.gain.value = 0;
    const ceiling = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) curve[i] = CROWD_CEILING * Math.tanh((i / 512 - 1) / CROWD_CEILING);
    ceiling.curve = curve;
    out.connect(ceiling).connect(dest);
    c = { input: room(ctx, out, 0.8), out, level: 0, warmed: 0 };
    CROWDS.set(dest, c);
  }
  return c;
}

/**
 * Every sixteenth: the room's level follows the Café murmur slider, and the claps that fall before
 * the next sixteenth are scheduled (so a round of applause stops with the band if the station is
 * changed, and no long buffer is ever built). Returns whether the room is to be heard at all.
 */
function roomStep(s: ComboStep, b: Band): boolean {
  const on = s.cfg.ambienceMode === 'cafe' && s.cfg.rain > CROWD_MIN;
  const dest = s.ambience ?? s.mix.fx;
  if (!on && !CROWDS.has(dest)) return false;
  const nodes = crowdNodes(s.ctx, dest);
  // Less steep than the murmur itself, so applause never jumps out when the slider is pushed up.
  const level = on ? Math.pow(s.cfg.rain, 0.6) : 0;
  if (level !== nodes.level) {
    nodes.level = level;
    // On a live context the slider is followed now, as the murmur bed follows it, not a lookahead later.
    const live = typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && s.ctx instanceof AudioContext;
    nodes.out.gain.setTargetAtTime(level, live ? s.ctx.currentTime : Math.max(0, s.time), 0.05);
  }
  if (!on) {
    b.clappers.length = 0;
    b.clinks.length = 0;
    return false;
  }
  // The room's few short sounds are made one at a time, long before the first applause: in idle
  // moments on a live context, and in an audit on sixteenths where the band plans nothing.
  if (nodes.warmed < ROOM_SOUNDS) {
    const ctx = s.ctx;
    if (isLive(ctx)) {
      const from = nodes.warmed;
      nodes.warmed = ROOM_SOUNDS;
      enqueue(ctx, noted(ctx, () => {
        for (let k = from; k < ROOM_SOUNDS; k++) roomSound(ctx, k);
      }).wants);
    } else if (s.step % 2 === 1) roomSound(ctx, nodes.warmed++);
  }
  const until = s.time + s.six * 1.4;
  for (const c of b.clappers) {
    while (c.next < until && c.next < c.stop) {
      // People ease in over their first claps and tire over their last ones.
      const left = (c.stop - c.next) / c.period;
      const touch = (c.count === 0 ? 0.5 : c.count === 1 ? 0.78 : 1) * (left < 3 ? 0.45 + 0.18 * left : 1);
      hit(s.ctx, nodes.input, clapBuffer(s.ctx, c.variant), Math.max(0, c.next), c.level * touch * jitter(0.14), c.pan, c.rate);
      c.count++;
      c.next += c.period * (1 + (Math.random() - 0.5) * 0.14);
      c.period *= 1.006;
    }
  }
  b.clappers = b.clappers.filter((c) => c.next < c.stop);
  flushClinks(s.ctx, nodes, b, until);
  return true;
}

/**
 * A round of applause: `hands` people join within half a second of `start`, most stop around
 * `bodyEnd`, and two or three carry on for up to `tail` seconds more.
 */
function applaud(b: Band, start: number, bodyEnd: number, tail: number, hands: number, level: number, warm: boolean): void {
  b.clappers.length = 0;
  for (let i = 0; i < hands; i++) {
    const lingers = i < 3;
    const stop = lingers ? bodyEnd + tail * (0.5 + 0.5 * Math.random()) : bodyEnd - 0.35 + 0.5 * Math.random();
    b.clappers.push({
      next: start + (i < 2 ? i * 0.09 : 0.12 + Math.pow(Math.random(), 1.4) * 0.6),
      period: 1 / (3.4 + Math.random() * 1.1),
      stop,
      level: level * (0.5 + 0.5 * Math.random()) * (lingers ? 0.8 : 1),
      pan: (Math.random() * 2 - 1) * 0.8,
      // A warmer round has more cupped hands in it.
      variant: warm && Math.random() < 0.6 ? 2 + Math.floor(Math.random() * 3) + (Math.random() < 0.5 ? 5 : 0) : Math.floor(Math.random() * 10),
      rate: (warm ? 0.93 : 1) * (0.95 + Math.random() * 0.1),
      count: 0,
    });
  }
}

/* =========================================================================
 * The bar
 * ========================================================================= */

/** The station's hook (StyleSpec.combo). Plans and schedules a whole bar on its downbeat. */
export function jazzStep(s: ComboStep): void {
  const b = band(s);
  // (A silent run-through of a first bar leaves the room alone: nothing is clapped or clinked there.)
  const roomOn = noting ? false : roomStep(s, b);
  if (s.step !== 0) return;
  const { ctx, mix, buffers, I } = s;
  const beat = s.six * 4;
  const bpm = 60 / beat;
  const sw = swingFraction(bpm);
  const t0 = Math.max(s.time, 0.004);
  const at = (beats: number): number => {
    const whole = Math.floor(beats + 1e-6);
    const frac = beats - whole;
    // Half-beat positions are the swung "and"; triplet and other positions are taken literally.
    const f = Math.abs(frac - 0.5) < 1e-6 ? sw : frac;
    return t0 + beat * (whole + f);
  };
  const chordAt = (bt: number): ChordStep => (bt >= 4 ? s.nextChord : bt >= 2 && s.chord.half ? s.chord.half : s.chord);
  const infoAt = (bt: number): JazzChordInfo => infoOf(chordAt(bt));

  const { lead: leadInst, comp: compInst, second: secondInst } = b.lineup;
  const ballad = b.ballad;
  const bars = s.phraseBars;
  const blues = bars === 12;
  const barInChorus = s.barInPhrase;
  const choruses = Math.max(1, Math.round(s.sectionBars / bars));
  const chorus = Math.floor(s.barInSection / bars);
  const sec = s.section;
  const quiet = sec === 'intro' || sec === 'breakdown' || sec === 'outro';
  const auto = s.cfg.drumPattern === 'auto';
  const lastBarOfSection = s.barInSection === s.sectionBars - 1;
  const ending = sec === 'outro' && lastBarOfSection;
  const phraseLen = blues ? 4 : 8;
  const phraseEnd = barInChorus % phraseLen === phraseLen - 1;

  // Brushes or rest, one phrase at a time. The choice for the next phrase is made in the last bar
  // of this one, so the drummer can sweep in (or lighten up and lift off) on time, and it never
  // changes inside a phrase, whatever the sliders do.
  const wanted = (section: SectionType, bar: number, len: number | null): boolean =>
    brushesWanted(section, bar, len, phraseLen, bars, ballad, b.lineup, s.cfg.energy);
  if (barInChorus % phraseLen === 0) {
    const plan = b.brushPlan;
    b.brushOn = plan && plan.bar === s.absBar && plan.section === sec ? plan.on : wanted(sec, s.barInSection, s.sectionBars);
  }
  let brushNext = b.brushOn;
  if (phraseEnd) {
    const nextSec = lastBarOfSection ? s.nextSection ?? 'intro' : sec;
    // The next chapter is another tune, perhaps a ballad, but every tune opens without brushes.
    brushNext = lastBarOfSection ? nextSec !== 'intro' && wanted(nextSec, 0, null) : wanted(sec, s.barInSection + 1, s.sectionBars);
    b.brushPlan = { bar: s.absBar + 1, section: nextSec, on: brushNext };
  }
  const brushOn = b.brushOn;
  const jlog = s.mem.jazzLog as Array<Record<string, unknown>> | undefined;

  let role: 'head' | 'solo' | 'trade' | 'second' =
    sec === 'intro' || sec === 'grooveA' || sec === 'outro' ? 'head'
      : sec === 'breakdown' || sec === 'grooveB' ? 'second'
        : sec === 'peak2' ? (choruses >= 2 && chorus === choruses - 1 ? 'head' : 'trade')
          : 'solo';
  // Handover Note: in the sprint's last quarter-minute the band thins out: no fours, the bass in two, sparse comping.
  const thin = (s.handover ?? 1) < 0.5;
  if (role === 'trade' && (!auto || s.tier === 0 || ballad || !brushOn || thin)) role = 'solo';
  // A 32-bar tune is not stated twice by the same voice: the piano plays the first chorus of the
  // head (in two, over its own left hand) and the lead takes the tune when the band starts walking.
  const introHead = sec === 'intro' && !blues && leadInst !== compInst;
  const pianoHead = introHead && compInst === 'piano';
  // The archtop states the tune in octaves instead of comping.
  const guitarHead = introHead && compInst === 'guitar';
  const drumBreak = role === 'trade' && Math.floor(barInChorus / 4) % 2 === 1;
  const soloist: Lead = role === 'second' ? secondInst : leadInst;

  const rng = (part: string): SeededRng => new SeededRng(`${part}:jazz:${s.chapterIndex}:${s.absBar}`);
  const rD = rng(s.seeds.drums);
  const rB = rng(`${s.seeds.chords}:bass`);
  const rC = rng(`${s.seeds.chords}:comp`);
  const rM = rng(s.seeds.melody);
  // Never before the bar's own start, so a note can't land in the past at the very first downbeat.
  const human = (ms: number): number => Math.max(-0.003, (Math.random() - 0.5) * ms * 0.002);
  // The pocket (V4-12): each player's own place against the beat, fixed for a chorus. The ride,
  // brushes and hi-hat a few ms ahead; the bass sitting back on 1 and 3; the soloist relaxed behind
  // the downbeats (more at slow tempos) but with the ride on the off-beats; the comping a little loose.
  const rP = new SeededRng(`${s.seeds.drums}:jazz:pocket:${s.chapterIndex}:${sec}:${chorus}`);
  const pk = {
    ride: -rP.range(0.003, 0.008),
    bass13: rP.range(0.002, 0.007),
    bass24: rP.range(-0.001, 0.002),
    lay: ballad ? rP.range(0.018, 0.032) : bpm < 92 ? rP.range(0.01, 0.02) : rP.range(0.004, 0.012),
    layOff: rP.range(0, 0.004),
    comp: rP.range(-0.004, 0.01),
  };
  /** A drum or cymbal stroke at `beats`, in the drummer's pocket. */
  const dt = (beats: number): number => Math.max(0.001, at(beats) + pk.ride + human(2));
  // The soloist swings a little straighter than the drummer.
  const swSolo = soloSwing(sw);
  const atSolo = (beats: number): number => {
    const whole = Math.floor(beats + 1e-6);
    const frac = beats - whole;
    const f = Math.abs(frac - 0.5) < 1e-6 ? swSolo : frac;
    return t0 + beat * (whole + f);
  };

  const drumsOut = room(ctx, mix.drums, 0.9);
  const bassOut = room(ctx, mix.bass, 0.35);
  const chordsOut = room(ctx, mix.chords, 0.8);
  const melodyOut = room(ctx, mix.melody, 0.7);
  const leadPan = 0.16;
  const compPan = compInst === 'guitar' ? -0.3 : -0.08;

  /** A line (head or solo) on any lead instrument; returns nothing, schedules everything. */
  const playLine = (inst: Lead, notes: LineNote[], level: number, pan: number, head: boolean, out: AudioNode = melodyOut): void => {
    const g = level * LEAD_GAIN[inst];
    const oct = head ? RANGE[inst].head : 0;
    // Soloists sit a little behind the downbeats and swing a little straighter; the bass and brushes stay on top.
    const layAt = (pos: number): number => (Math.abs(pos - Math.round(pos)) < 1e-6 ? pk.lay : pk.layOff);
    const lay = pk.lay;
    if (inst === 'tenor' || inst === 'trumpet' || inst === 'clarinet' || inst === 'flute') {
      const sorted = [...notes].sort((x, y) => x.at - y.at);
      let group: WindNote[] = [];
      const flush = (): void => {
        if (group.length) {
          const cont = Math.abs(group[0].t - b.windEnd) < 0.12;
          playWindGroup(ctx, out, buffers.pink, inst, group, pan, ballad, cont);
          b.windEnd = group[group.length - 1].end;
        }
        group = [];
      };
      const barEnd = at(4) + lay;
      sorted.forEach((n, i) => {
        const t = atSolo(n.at) + layAt(n.at) + human(4);
        const nextAt = sorted[i + 1] ? atSolo(sorted[i + 1].at) + layAt(sorted[i + 1].at) : Infinity;
        let end = t + n.dur * beat * 0.97;
        // A line is legato up to the next note; a long gap is a breath. A note that runs into the bar
        // line is held to it, so the next bar can carry the line on.
        const legato = nextAt - end < 0.09;
        if (legato) end = nextAt;
        else if (nextAt === Infinity && Math.abs(barEnd - end) < 0.09) end = barEnd;
        const offbeat = Math.abs((n.at % 1) - 0.5) < 0.01;
        const prev = group[group.length - 1];
        const tongued = !prev || offbeat || prev.midi === n.midi + oct || Math.random() < 0.25;
        group.push({ t, end: Math.max(t + 0.06, end), midi: n.midi + oct, vel: clamp(n.vel * g * jitter(0.05), 0.08, 1.2), tongued });
        if (!legato) flush();
      });
      flush();
      return;
    }
    for (const n of notes) {
      const t = atSolo(n.at) + layAt(n.at) + human(4);
      const v = clamp(n.vel * jitter(0.04), 0.15, 1);
      if (inst === 'guitar') playGuitar(ctx, out, n.midi + oct, t, n.dur * beat * 0.92, v * level, pan, head, LEAD_GAIN.guitar);
      else if (inst === 'piano') playKeys(ctx, out, n.midi + oct, t, n.dur * beat * 0.92, clamp(v * 0.92 * level, 0.2, 0.95), pan, ballad, LEAD_GAIN.piano);
      else playVibe(ctx, out, n.midi + oct, t, n.dur * beat, clamp(v * level, 0.2, 1), pan, b.motor, n.dur >= 1 ? 0.3 : 0.06, LEAD_GAIN.vibes);
    }
  };

  // The tune is nearly over: the next one may bring a guitar or the vibraphone, whose sounds are made meanwhile.
  if (sec === 'outro' && s.barInSection === 0 && !noting) {
    const nextBallad = balladChapter(s.seeds.chords, s.chapterIndex + 1);
    warm(ctx, lineupFor(s.seeds.melody, s.seeds.chords, s.chapterIndex + 1, nextBallad, b.lineup.lead, s.mem.forceLead as Lead | undefined));
  }

  /* ---------------- The room: applause and the odd glass (only with the Café murmur up) ---------------- */
  if (roomOn) {
    const barEnd = t0 + beat * 4;
    const rR = rng(`${s.seeds.melody}:room`);
    if (ending) {
      // The tune is over: a warm round as the last chord rings, thinning out as the next tune begins
      // (sooner if that one is a ballad, whose opening is left alone).
      const start = t0 + beat * (ballad ? 1.2 : 0.8);
      const tail = balladChapter(s.seeds.chords, s.chapterIndex + 1) ? 0.5 : 0.9;
      const hands = 14 + rR.int(0, 3);
      applaud(b, start, barEnd + 0.25, tail, hands, ballad ? 0.2 : 0.24, true);
      jlog?.push({ ev: 'crowd', kind: 'applauseEnd', t: +start.toFixed(2), end: +(barEnd + 0.25 + tail).toFixed(2), hands, ch: s.chapterIndex, sec, ballad });
    } else if (lastBarOfSection && I.melody > 0.02 && role !== 'head') {
      // A solo has just ended. Not every one is applauded: the lead's big chorus most often, the
      // second soloist and the fours now and then. A ballad's last solo runs into its quiet head, so
      // that one never is.
      // The lead's solo is the build, carried into the peak at higher Journey: applause where it ends.
      const leadSolo = sec === 'peak' || (sec === 'build' && s.nextSection !== 'peak');
      const p = leadSolo ? (ballad ? 0.4 : 0.6) : sec === 'grooveB' ? (ballad ? 0.25 : 0.3) : sec === 'peak2' && !ballad ? 0.32 : 0;
      if (rR.chance(p)) {
        // Begun over the soloist's last notes and all but over a beat into the next chorus.
        const start = Math.max(t0 + beat * 0.5, barEnd - 1.9 - rR.range(0, 0.3));
        const tail = Math.min(beat, 0.75);
        const hands = 10 + rR.int(0, 3) + (leadSolo ? 2 : 0);
        applaud(b, start, barEnd + 0.1, tail, hands, (ballad ? 0.2 : 0.25) * (leadSolo ? 1 : 0.88), false);
        jlog?.push({ ev: 'crowd', kind: 'applause', t: +start.toFixed(2), end: +(barEnd + 0.1 + tail).toFixed(2), hands, ch: s.chapterIndex, sec, ballad });
      }
    }
    // A glass now and then: a few in ten minutes, never close together, and placed off the beat,
    // off the swung off-beat and off the triplets, so that it cannot be taken for the drummer.
    if (Number.isNaN(b.lastClink)) b.lastClink = t0 - rR.range(0, 20);
    if (t0 - b.lastClink > 28 && rR.chance((beat * 4) / 150)) {
      const saucer = rR.chance(0.45);
      const variant = rR.int(0, 1);
      const [lo, hi] = rR.pick([[0.14, 0.26], [0.41, 0.55], [0.75, 0.88]]);
      const when = t0 + beat * (rR.int(0, 3) + rR.range(lo, hi));
      const pan = (rR.chance(0.5) ? -1 : 1) * rR.range(0.45, 0.8);
      // The same draws, in the same order, as when the glass was scheduled here directly.
      const level = (saucer ? 0.11 : 0.12) * rR.range(0.7, 1);
      b.clinks.push({ when, saucer, variant, level, pan, rate: rR.range(0.96, 1.05) });
      flushClinks(ctx, crowdNodes(ctx, s.ambience ?? mix.fx), b, s.time + s.six * 1.4);
      b.lastClink = when;
      jlog?.push({ ev: 'crowd', kind: 'clink', what: saucer ? 'saucer' : 'glass', t: +when.toFixed(2), pan: +pan.toFixed(2), ch: s.chapterIndex, sec });
    }
  }

  /* ---------------- Ending: one held chord ---------------- */
  if (ending) {
    const key = s.progA.rootKey;
    const minorTune = infoOf(s.progA.chords[0]).quality.startsWith('m');
    const shape = minorTune ? [3, 7, 9, 14] : [4, 7, 9, 14];
    let bottom = 48 + ((key + shape[0]) % 12);
    if (bottom < 52) bottom += 12;
    const voicing = shape.map((iv) => bottom + iv - shape[0]);
    if (I.chords > 0.02) {
      if (compInst === 'piano') voicing.forEach((n, i) => playKeys(ctx, chordsOut, n, t0 + 0.01 + i * 0.03, beat * 3.6, 0.42 - i * 0.02, (n - 62) * 0.02, true));
      else voicing.forEach((n, i) => playGuitar(ctx, chordsOut, n - 12, t0 + i * 0.045, beat * 3.6, 0.5, compPan));
    }
    if (I.bass > 0.02) {
      let root = 36 + key;
      if (root > 43) root -= 12;
      playBass(ctx, bassOut, root, t0, beat * 3.8, 0.9);
    }
    if (I.melody > 0.02) {
      const top = voicing[voicing.length - 1] + RANGE[leadInst].head;
      if (leadInst === 'vibes') voicing.map((n) => n + 12).forEach((n, i) => playVibe(ctx, melodyOut, n, t0 + i * beat / 6, beat * 3.6 - i * beat / 6, 0.5 - i * 0.04, (i - 1.5) * 0.15, b.motor, 0.4, LEAD_GAIN.vibes));
      else playLine(leadInst, [{ at: 0, dur: 3.6, midi: clamp(top, RANGE[leadInst].lo, RANGE[leadInst].hi + 4), vel: 0.62 }], 1, leadPan, false);
    }
    // The mallet swell that began in the bar before crests here and rings over the chord.
    if (auto && s.tier > 0) hit(ctx, drumsOut, kickBuffer(ctx), t0, 0.18);
    jlog?.push({ ev: 'bar', t: +t0.toFixed(2), dur: +(beat * 4).toFixed(3), ch: s.chapterIndex, sec, bar: s.barInSection, of: s.sectionBars, tier: s.tier, ballad, kit: auto && s.tier > 0, brush: false, role: 'ending' });
    b.pianoTied = false;
    return;
  }

  /* ---------------- Drums: brushes, or the hi-hat foot alone while they rest ---------------- */
  const introWait = sec === 'intro' && chorus === 0 && barInChorus < (blues ? 4 : 8);
  const kit = auto && s.tier > 0;
  jlog?.push({
    ev: 'bar', t: +t0.toFixed(2), dur: +(beat * 4).toFixed(3), ch: s.chapterIndex, sec, bar: s.barInSection, of: s.sectionBars, tier: s.tier, ballad,
    kit, brush: kit && brushOn, role, soloist, tune: bars,
  });
  if (kit) {
    const out = drumsOut;
    const dyn = (0.82 + I.drums * 0.18) * jitter(0.05);
    const tier = s.tier;
    const leaving = brushOn && !brushNext;
    const fill = brushOn && !leaving && !drumBreak && tier >= 2 && (lastBarOfSection ? !quiet : phraseEnd && rD.chance(0.45));
    const pat = (time: number, level: number, pan = 0.04): void => hit(ctx, out, patBuffer(ctx, rD.int(0, 3)), time, level, pan, 1, Math.min(1, level * 1.6));
    const kick = (time: number, level: number): void => hit(ctx, out, kickBuffer(ctx), time, level, 0, 1);
    const hat = (time: number, level: number): void => hit(ctx, out, hatBuffer(ctx), time, level, -0.25);
    if (!brushOn) {
      // The brushes rest. The hi-hat foot on 2 and 4 keeps the time with the bass (and waits with it
      // while the piano opens the tune alone).
      if (!introWait) for (const bt of [1, 3]) hat(dt(bt), (ballad ? 0.12 : 0.22) * dyn * jitter(0.1));
      if (brushNext) {
        // Coming in: one soft sweep across the head that swells into the downbeat of the next phrase.
        sweepOnce(ctx, out, at(3) - beat * 0.15, beat * 1.3, (ballad ? 0.15 : 0.21) * dyn, -0.1, 0.85);
        b.accentNext = lastBarOfSection && !ballad;
      }
    } else if (drumBreak) {
      // Trading fours: four bars of brushes and mallets alone, built from triplet cells, rising to the band's return.
      const barOf4 = barInChorus % 4;
      brushSwish(ctx, out, t0, beat, at, 0.13 * dyn, 2, b.swirlFlip);
      for (let bt = 0; bt < 4; bt++) {
        const cell = barOf4 === 3 && bt >= 2 ? rD.pick(SOLO_BUILD) : barOf4 === 0 && bt === 0 ? rD.pick(['K.S', 'S..', 'W..']) : rD.pick(SOLO_CELLS);
        const lift = 0.8 + barOf4 * 0.05 + bt * 0.015;
        for (let k = 0; k < 3; k++) {
          const ch = cell[k];
          const tt = dt(bt + k / 3);
          const v = lift * dyn * jitter(0.08);
          if (ch === 'S') pat(tt, 0.62 * v);
          else if (ch === 's') pat(tt, 0.24 * v);
          else if (ch === 'W') sweepOnce(ctx, out, tt, beat * 0.66, 0.3 * v, rD.chance(0.5) ? 0.2 : -0.2);
          else if (ch === 'H') hit(ctx, out, tomBuffer(ctx, true), tt, 0.5 * v, -0.15);
          else if (ch === 'L') hit(ctx, out, tomBuffer(ctx, false), tt, 0.55 * v, 0.25);
          else if (ch === 'K') kick(tt, 0.4 * v);
        }
        if (bt % 2 === 1) hat(dt(bt), 0.3 * dyn);
      }
      b.accentNext = barOf4 === 3;
    } else {
      // Left hand: the circles, well under the taps. Ballads take a whole bar for one circle.
      const swirl = (quiet ? 0.14 : 0.16 + 0.02 * (tier - 2)) * dyn * (ballad ? 0.7 : 1);
      const rideNow = !ballad && role === 'solo' && tier >= 2 && bpm >= 90 && bpm <= 150 && !thin;
      brushSwish(ctx, out, t0, beat, at, swirl * (rideNow ? 0.55 : 1), ballad ? 4 : 2, b.swirlFlip, leaving);
      b.swirlFlip = !b.swirlFlip;
      // The very top of the set: for the last four bars the band plays in the final peak, the right
      // hand moves to the ride cymbal, lightly. A few bars, never a whole section, never in a ballad.
      const lastGroup = bars / 4 - 1;
      const rideGroup = role === 'trade' && lastGroup % 2 === 1 ? lastGroup - 1 : lastGroup;
      const topRide = !ballad && sec === 'peak2' && tier >= 3 && chorus === choruses - 1 && Math.floor(barInChorus / 4) === rideGroup;
      // A medium-tempo solo chorus swings on the ride (V4-13), kept well under the soloist and dark.
      const soloRide = !ballad && !topRide && role === 'solo' && tier >= 2 && bpm >= 90 && bpm <= 150 && !thin;
      if (topRide || soloRide) jlog?.push({ ev: 'cymbal', kind: 'ride', t: +t0.toFixed(2), ch: s.chapterIndex, sec, bar: s.barInSection, solo: soloRide });
      const rideLvl = (barInChorus % 4 === 0 ? 0.1 : 0.13) * dyn;
      // Spang-a-lang: a stroke on every beat, 2 and 4 leaned on, the swung skip note before them.
      const soloLvl = 0.085 * dyn;
      // Right hand: a slap on 2 and 4, the ride rhythm tapped lightly around it.
      const accent = b.accentNext;
      b.accentNext = false;
      const patLvl = (quiet ? 0.26 : ballad ? 0.24 : 0.36 + 0.04 * (tier - 2)) * dyn;
      for (let bt = 0; bt < 4; bt++) {
        if (fill && bt === 3) continue;
        const skip = !ballad && bt % 2 === 1 && tier >= 2 && !(fill && bt >= 2) && rD.chance(0.7);
        if (soloRide) {
          rideTap(ctx, out, dt(bt), soloLvl * (bt % 2 === 1 ? 1 : 0.78) * jitter(0.08), 0.3, true);
          // The skip note: the swung "and" after 2 and after 4, leading into 3 and into the next bar.
          if (bt % 2 === 1) rideTap(ctx, out, dt(bt + 0.5), soloLvl * 0.55 * jitter(0.1), 0.32, true);
          if (bt % 2 === 1) pat(dt(bt), patLvl * 0.42 * jitter(0.08));
        } else if (topRide) {
          rideTap(ctx, out, dt(bt), rideLvl * (bt % 2 === 1 ? 1 : 0.8) * jitter(0.1), 0.28);
          if (skip) rideTap(ctx, out, dt(bt + 0.5), rideLvl * 0.62 * jitter(0.12), 0.3);
          if (bt % 2 === 1) pat(dt(bt), patLvl * 0.6 * jitter(0.08));
        } else {
          if (bt % 2 === 1) pat(dt(bt), patLvl * jitter(0.08));
          else if (!ballad && tier >= 2) pat(dt(bt), patLvl * (accent && bt === 0 ? 0.9 : 0.32) * jitter(0.12), -0.05);
          // The skip note of the ride rhythm, on the swung "and" of 2 and 4.
          if (skip) pat(dt(bt + 0.5), patLvl * 0.28 * jitter(0.15), 0.08);
        }
        // Feathered bass drum: felt more than heard.
        kick(dt(bt), (ballad ? (bt % 2 ? 0 : 0.06) : 0.075) * dyn * jitter(0.15));
        // The hi-hat foot on 2 and 4, under the brush taps (well under them in a ballad).
        if (bt % 2 === 1) hat(dt(bt), (ballad ? 0.11 : quiet ? 0.16 : 0.24) * dyn * jitter(0.1));
      }
      if (accent) kick(at(0), 0.26 * dyn);
      // A soft comment from the snare hand now and then (more in the peaks).
      const drops = leaving ? 0 : tier >= 4 ? 1 + (rD.chance(0.35) ? 1 : 0) : tier >= 3 ? (rD.chance(0.6) ? 1 : 0) : 0;
      for (let k = 0; k < drops; k++) {
        const pos = rD.weighted([1.5, 2.5, 3 + 2 / 3, 0.5, 2 + 2 / 3], [3, 2, 1.5, 1.5, 1]);
        if (fill && pos >= 3) continue;
        pat(dt(pos), patLvl * (0.45 + rD.next() * 0.25), rD.chance(0.5) ? 0.1 : -0.02);
      }
      if (fill) {
        // Into the next phrase: a sweep that swells into a triplet of slaps (or slap-to-toms).
        sweepOnce(ctx, out, at(3), beat * 0.8, 0.26 * dyn, -0.1);
        const toms = rD.chance(0.3);
        const lv = [0.32, 0.4, 0.5];
        for (let k = 0; k < 3; k++) {
          const tt = dt(3 + k / 3);
          if (toms && k > 0) hit(ctx, out, tomBuffer(ctx, k === 1), tt, lv[k] * dyn, k === 1 ? -0.15 : 0.25);
          else pat(tt, lv[k] * dyn);
        }
        b.accentNext = true;
      }
    }
    // The end of the tune: soft mallets swell on a cymbal through the last two beats and crest on
    // the final chord (the brushes have been resting since the phrase began). Softer still in a ballad.
    if (sec === 'outro' && s.barInSection === s.sectionBars - 2) {
      cymbalSwell(ctx, out, at(4), beat * (ballad ? 2.2 : 1.8), (ballad ? 0.1 : 0.14) * dyn, 0.3);
      jlog?.push({ ev: 'cymbal', kind: 'swell', t: +at(4).toFixed(2), ch: s.chapterIndex, sec, bar: s.barInSection + 1 });
    }
  }

  /* ---------------- Bass ---------------- */
  if (I.bass > 0.02 && !drumBreak && !introWait) {
    // Ballads stay in two except at the peaks; medium tunes walk once the band is in.
    const walking = !thin && (ballad ? (sec === 'peak' || sec === 'peak2') && I.bass >= 0.5 : !quiet && I.bass >= 0.25);
    const notes = bassBar(rB, b, s.chord, s.nextChord, walking, s.tier >= 3 && !ballad);
    jlog?.push({ ev: 'bass', t: +t0.toFixed(2), ch: s.chapterIndex, sec, walking, notes: notes.length });
    const vel = 0.8 + I.bass * 0.2;
    for (const [bt, midi, len, v, slide] of notes) {
      playBass(ctx, bassOut, midi, at(bt) + (bt % 2 === 0 ? pk.bass13 : pk.bass24) + human(2), len * beat, v * vel * jitter(0.05), slide);
    }
  } else if (drumBreak) {
    b.bassLast = clamp(b.bassLast, BASS_LO, BASS_HI);
  }

  /* ---------------- The soloist's bar, planned first so the band can listen (V4-14) ---------------- */
  let lineNotes: LineNote[] = [];
  let lineHead = false;
  let soloLine: LineNote[] | null = null;
  if (I.melody > 0.02 && !drumBreak) {
    if (introHead || role === 'head') {
      lineNotes = headFor(s, b)[barInChorus] ?? [];
      lineHead = true;
    } else {
      const st = role === 'second' ? b.second : b.lead;
      const base = role === 'trade' ? Math.min(1, I.melody + 0.15) : I.melody;
      const intensity = ballad ? base * 0.45 : role === 'second' ? base * 0.85 : base;
      soloLine = improviseBar(rM, st, infoAt, intensity, RANGE[soloist].lo, RANGE[soloist].hi);
      lineNotes = soloLine;
    }
  }
  const lineOct = lineHead ? RANGE[introHead ? compInst : leadInst].head : 0;
  const soloLow = lineNotes.length ? Math.min(...lineNotes.map((n) => n.midi + lineOct)) : 127;
  const soloAttacks = lineNotes.map((n) => n.at);
  const soloSounds = (bt: number): boolean => lineNotes.some((n) => bt >= n.at - 0.05 && bt < n.at + n.dur);
  /** Comping voicings stay under the soloist's lowest note (an octave down, or a voice left out). */
  const underSolo = (v: number[]): number[] => {
    if (!lineNotes.length) return v;
    const out: number[] = [];
    for (const n of v) {
      let m = n;
      while (m >= soloLow - 1 && m - 12 >= 48) m -= 12;
      if (m < soloLow - 1 && !out.includes(m)) out.push(m);
    }
    return out.length >= 2 ? out.sort((x, y) => x - y) : v.filter((n) => n < soloLow - 1).length >= 2 ? v.filter((n) => n < soloLow - 1) : v;
  };

  /* ---------------- Comping ---------------- */
  const pianoSolo = (role === 'second' && secondInst === 'piano') || (leadInst === 'piano' && role !== 'second');
  if (I.chords > 0.02 && !drumBreak && !guitarHead) {
    const ic = pianoHead || (pianoSolo && compInst === 'piano') ? Math.min(I.chords, 0.35) : I.chords;
    const behindSolo = role === 'solo' || role === 'trade' || role === 'second';
    if (compInst === 'guitar' && !ballad && !quiet && !thin && s.tier >= 2 && I.chords >= 0.42) {
      // Four to the bar: a short shell on every beat, a little heavier on 2 and 4, the strum just ahead of the bass.
      for (let bt = 0; bt < 4; bt++) {
        const chord = chordAt(bt);
        const shell = underSolo(guitarShell(chord));
        const v = (bt % 2 ? 0.52 : 0.44) * (0.85 + 0.2 * ic) * jitter(0.07) * (behindSolo ? 0.92 : 1);
        const tt = at(bt) - 0.004 + pk.comp * 0.5 + human(3);
        shell.forEach((n, i) => playGuitar(ctx, chordsOut, n, tt + i * 0.009, beat * (bt % 2 ? 0.5 : 0.62), v * (i === 0 ? 0.7 : 1) * jitter(0.06), compPan));
      }
      b.pianoTied = false;
    } else {
      // A busy soloist thins the comping out (V4-14).
      const level = ic < 0.42 || thin ? 0 : ic < 0.72 || rC.chance(0.5) ? 1 : 2;
      const dense = behindSolo ? (lineNotes.length >= 6 ? 2 : lineNotes.length >= 4 ? 1 : 0) : 0;
      const bank = ballad ? COMP_BALLAD : [COMP_SPARSE, COMP_MED, COMP_BUSY][Math.max(0, level - dense)];
      let idx = rC.int(0, bank.length - 1);
      if (idx === b.lastComp && rC.chance(0.7)) idx = (idx + 1) % bank.length;
      b.lastComp = idx;
      let comp: Comp = bank[idx].map(([sl, d]) => [sl, d] as [number, number]);
      if (b.pianoTied) comp = comp.filter(([sl]) => sl > 1);
      // A bar with two chords needs a hit on (or pushing) the second one.
      if (s.chord.half && !comp.some(([sl]) => sl >= 3 && sl <= 6)) comp.push([4, ballad ? 1.8 : 0.6]);
      if (ballad && s.chord.half) comp = comp.map(([sl, d]) => [sl, sl < 4 ? Math.min(d, 1.8) : d] as [number, number]);
      if (behindSolo && lineNotes.length && !ballad) {
        // Stay out of the soloist's way: a hit that lands on one of the soloist's notes goes (unless
        // it is the bar's only hit or the second chord's) ...
        const needed = (sl: number): boolean => !!s.chord.half && sl >= 3 && sl <= 6;
        const clear = comp.filter(([sl]) => needed(sl) || !soloAttacks.some((a) => Math.abs(a - sl / 2) < 0.26));
        if (clear.length) comp = clear;
        // ... and the comping answers in the soloist's rests: one short hit on the "and" of a beat-and-a-half of space.
        for (let bt = 0; bt <= 2.5; bt += 0.5) {
          if (soloSounds(bt) || soloSounds(bt + 0.5) || soloSounds(bt + 1)) continue;
          const sl = Math.round(bt * 2) + 1;
          if (sl <= 7 && !comp.some(([c]) => Math.abs(c - sl) <= 1)) comp.push([sl, 0.5]);
          break;
        }
        comp.sort((x, y) => x[0] - y[0]);
      }
      const tiedOver = comp.some(([, d]) => d < 0);
      const vel0 = (0.36 + 0.2 * ic) * (behindSolo ? 0.9 : 1) * (ballad ? 0.9 : 1);
      for (const [slot, len] of comp) {
        const anticip = len < 0 || (slot === 3 && !!s.chord.half);
        const chord = len < 0 ? s.nextChord : anticip ? (s.chord.half as ChordStep) : chordAt(Math.floor(slot / 2));
        const dur = (len < 0 ? 1.1 : len) * beat;
        const tt = at(slot / 2) + 0.004 + pk.comp + human(4);
        const v = (vel0 + (slot % 2 ? 0.04 : 0)) * jitter(0.08);
        // Out of a ballad, the pedalled notes are let go (they ring out on their own; M4).
        if (!ballad && b.pedalNotes.length) {
          b.pedalNotes = [];
          b.pedalChord = '';
        }
        if (compInst === 'piano') {
          const voicing = underSolo(ic < 0.3 || pianoHead ? chord.voicing.slice(0, 3) : chord.voicing);
          // A pianist's hand: notes 5-18 ms apart (slower in a ballad), the top voice 10-15 % over the inner ones.
          const roll = ballad ? 0.012 + rC.next() * 0.006 : 0.005 + rC.next() * 0.004;
          const up = rC.chance(0.75);
          // Ballads are pedalled: the pedal comes up just after a new chord sounds, so the last one stops clean.
          if (ballad && b.pedalChord !== chord.label) {
            for (const h of b.pedalNotes) h.damp(tt + 0.035);
            b.pedalNotes = [];
            b.pedalChord = chord.label;
          }
          voicing.forEach((n, i) => {
            const order = up ? i : voicing.length - 1 - i;
            const top = i === voicing.length - 1 ? 1.0 : i === 0 ? 0.92 : 0.88;
            const h = playKeys(ctx, chordsOut, n, tt + order * roll * jitter(0.15), dur, clamp(v * top * jitter(0.05), 0.1, 0.9), (n - 60) * 0.025 + compPan, ballad);
            if (ballad && h) b.pedalNotes.push(h);
          });
        } else {
          const voicing = underSolo(chord.voicing.map((n) => (n > 67 ? n - 12 : n)));
          voicing.forEach((n, i) => playGuitar(ctx, chordsOut, n, tt + i * (ballad ? 0.03 : 0.011), dur, v * 1.15 * jitter(0.07), compPan));
        }
      }
      b.pianoTied = tiedOver;
    }
  } else {
    b.pianoTied = false;
  }

  /* ---------------- Lead lines ---------------- */
  if (I.melody > 0.02 && !drumBreak) {
    const lvl = 0.78 + 0.22 * I.melody;
    const soloOn = soloist;
    if (introHead) {
      // The comping instrument states the tune; the lead waits (the vibraphone answers the last A with soft chords).
      const head = (headFor(s, b)[barInChorus] ?? []).map((n) => ({ ...n, vel: n.vel * 0.88 }));
      playLine(compInst, head, lvl, compInst === 'piano' ? 0.1 : compPan, true);
      if (leadInst === 'vibes' && barInChorus >= 24 && barInChorus % 2 === 0) {
        const notes = s.chord.voicing.map((n) => (n < 62 ? n + 12 : n)).sort((x, y) => x - y).slice(-3);
        notes.forEach((n, i) => playVibe(ctx, melodyOut, n, at(0) + 0.012 + i * 0.02, beat * 3.4, 0.28 * lvl, leadPan + (i - 1) * 0.12, b.motor, 0.3, LEAD_GAIN.vibes));
      }
    } else if (role === 'head') {
      const head = headFor(s, b)[barInChorus] ?? [];
      const soft = sec === 'outro' ? 0.88 : sec === 'intro' ? 0.92 : 1;
      playLine(leadInst, head.map((n) => ({ ...n, vel: n.vel * soft })), lvl, leadPan, true);
      if (I.vocals > 0.02) {
        head.forEach((n) => {
          playVocalChop(ctx, mix.vocals, s.bank, buffers, n.midi - 12, at(n.at) + 0.02, Math.max(0.18, n.dur * beat * 0.92), clamp(n.vel * (0.5 + 0.4 * I.vocals), 0.2, 0.9), {
            from: 'oo', to: n.dur >= 1 ? 'oh' : 'oo', stutter: 1, scoop: 0.12, pan: -0.2,
          });
        });
      }
    } else {
      // Solos. In a ballad the line keeps to longer notes; trading fours pushes a little harder.
      const line = soloLine ?? [];
      const pan = role === 'second' && soloOn !== 'piano' ? -0.14 : soloOn === 'piano' ? 0.08 : leadPan;
      playLine(soloOn, line, lvl * (role === 'second' ? 0.95 : 1), pan, false);
      // The vibraphone comps softly when it is not the soloist in its own chapter.
      if (role === 'second' && leadInst === 'vibes' && (barInChorus % 2 === 0 || s.chord.half)) {
        const chord = s.chord.half && barInChorus % 2 === 1 ? s.chord.half : s.chord;
        const start = s.chord.half && barInChorus % 2 === 1 ? 2 : 0;
        const notes = chord.voicing.map((n) => (n < 60 ? n + 12 : n)).sort((x, y) => x - y).slice(-3);
        notes.forEach((n, i) => playVibe(ctx, melodyOut, n, at(start) + 0.012 + i * 0.018, beat * (start ? 1.8 : 3.4), 0.3 * lvl, leadPan + (i - 1) * 0.12, b.motor, 0.3, LEAD_GAIN.vibes));
      }
    }
  } else if (drumBreak) {
    // While the drums play, the soloist breathes and picks up where the line can restart.
    b.lead.phraseLeft = 0;
    b.lead.restLeft = 0;
  }

  /* ---------------- Voices behind the solos ---------------- */
  // The Voices slider sings the head with the lead (above). Everywhere else it holds a soft wordless
  // "oo" on the chord's guide tones, two bars at a time, so a raised slider is heard straight away.
  // No random choices: the band's lines are the same whatever the slider says.
  if (I.vocals > 0.02 && (role !== 'head' || introHead) && !drumBreak && barInChorus % 2 === 0 && !ending) {
    const info = infoAt(0);
    const guide = [info.tones[1], info.tones[3] ?? info.tones[2]].filter((x): x is number => x !== undefined);
    const hold = Math.max(0.6, beat * (s.chord.half ? 3.6 : 7.4));
    guide.forEach((p, i) => {
      let m = 55 + ((p - 55) % 12 + 12) % 12;
      if (m > 67) m -= 12;
      playVocalChop(ctx, mix.vocals, s.bank, buffers, m, at(0) + 0.04 + i * 0.03, hold, clamp(0.22 + 0.3 * I.vocals, 0.2, 0.55), {
        from: 'oo', to: 'oo', stutter: 1, scoop: 0.06, pan: i === 0 ? -0.28 : 0.22,
      });
    });
  }
}

/** The station's instruments one by one, for the audio audit scripts (scripts/). */
export const jazzVoices = { playKeys, playGuitar, playBass, playVibe, playWindGroup, brushSwish, hit, patBuffer, kickBuffer, hatBuffer };
