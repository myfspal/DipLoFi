/**
 * Felt Piano station: a close-miked, felt-muted upright played with the sustain pedal.
 *
 * What the generic piano voice could not do, and this file adds:
 *  - a felt-hammer tone: dark spectrum, three slightly mistuned strings per note, a soft
 *    rounded attack with a woody key-bed thud, and long pedalled tails (up to ~7 s in the bass);
 *  - the sustain pedal: notes ring until the pedal changes at the next chord (legato pedalling),
 *    the pedal change itself is audible (damper swish and a soft mechanical knock), and pedalled
 *    notes feed a little of the open-string halo into the room;
 *  - a left hand that is a pianist's left hand: open voicings (root, fifth, octave, tenth, ninth),
 *    slow ostinato figures that change per chapter, a phrase-long dynamic hairpin;
 *  - rubato: the phrase breathes, settling at its end and leaning on its first downbeat.
 *
 * Buffers are rendered once per three semitones and per audio context, then repitched.
 *
 * "Piano: Grand" (config.pianoVoice) plays the same music on the shared concert grand
 * (src/audio/grandPiano.ts) instead: see the Grand section at the end of this file.
 */
import { bufferBytes, cacheCapBytes, isMobileDevice, renderRate } from '../budget';
import { grandCached, grandForget, grandGridStep, grandPan, grandWant, playGrand, prewarmGrand, type GrandKey } from '../grandPiano';
import { runNow, runSliced, slicesChanged, type SliceJob } from '../slices';
import { voiceGainNow } from '../instruments';
import { midiToFreq } from '../theory';
import type { ChordStep } from '../theory';

type Ctx = BaseAudioContext;

/* -------------------------------------------------------------------------
 * Sample rendering
 * ----------------------------------------------------------------------- */

interface FeltState {
  /** Rendered keys, one per semitone; iteration order is least recently used first. */
  notes: Map<number, AudioBuffer>;
  /** Bytes held in `notes`. */
  bytes: number;
  /** Keys to render in the background (live contexts), most wanted first, and whether the job runs. */
  queue: number[];
  working: boolean;
  pedalNoise?: AudioBuffer;
  click?: AudioBuffer;
  /**
   * Latest time the pedal can still be down: a ceiling for notes that the pedal holds. The real
   * lift happens at the next chord change (`pedalChange`), wherever rubato puts it.
   */
  pedalUp: number;
  /** Notes the pedal is holding: damped when it next changes. */
  held: { start: number; gain: AudioParam; stop: number }[];
  /** Lowest left-hand note of the previous chord, for voice-leading the bass line. */
  lastLow: number;
}

const STATE = new WeakMap<Ctx, FeltState>();

function state(ctx: Ctx): FeltState {
  let s = STATE.get(ctx);
  if (!s) {
    s = { notes: new Map(), bytes: 0, queue: [], working: false, pedalUp: -1, lastLow: -1, held: [] };
    STATE.set(ctx, s);
  }
  return s;
}

/** Deterministic small hash noise, so a given key is always detuned the same way (an upright out of a fresh tuning). */
function keyDetune(midi: number): number {
  const x = Math.sin(midi * 12.9898) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 2;
}

/** Renders one felt key, a partial per step (so a live context can do it between other work). */
function* renderFeltSteps(ctx: Ctx, midi: number): Generator<void, AudioBuffer, void> {
  // A phone keeps 3.2-4 s tails at 24 kHz (at most 384 KB a key), so three octaves and more fit in 15 MB (A9).
  const phone = isMobileDevice();
  const sr = renderRate(ctx, phone ? 24000 : 32000);
  const f0 = midiToFreq(midi) * Math.pow(2, (keyDetune(midi) * 2.5) / 1200);
  const treble = Math.max(0, Math.min(1, (midi - 68) / 24));
  // Pedalled tails: a long aftersound in the bass, a short crisp acoustic decay in the treble.
  const tauAfter = Math.max(0.45, Math.min(5, 3.4 * Math.pow(220 / f0, 0.5 + 0.32 * treble)));
  const seconds = Math.max(1.6, Math.min(phone ? 4 : 7, tauAfter * 1.7 + 0.45));
  const len = Math.floor(sr * seconds);
  const buffer = ctx.createBuffer(1, len, sr);
  const out = buffer.getChannelData(0);
  // Real treble strings are short and stiff: steeper inharmonicity above C5 gives acoustic chime, not sine octaves.
  const B = Math.min(0.008, 0.00035 * Math.pow(2, (midi - 60) / (midi > 72 ? 12 : 24)));
  const fmax = 5200 + treble * 4800;
  const count = Math.max(4, Math.min(16, Math.floor(fmax / f0)));
  // Felt between hammer and string: few partials survive in the sustain, while the prompt attack keeps treble bite.
  const rolloff = 3.2 + Math.max(0, (60 - midi) / 18);
  const promptRolloff = rolloff + treble * 2.4;

  const addPartial = (freq: number, amp: number, tau: number, phase: number): void => {
    if (freq >= sr * 0.45 || amp < 1e-4) return;
    const w = (2 * Math.PI * freq) / sr;
    const r = Math.exp(-1 / (tau * sr));
    const cr = Math.cos(w) * r;
    const sn = Math.sin(w) * r;
    let re = Math.cos(phase) * amp;
    let im = Math.sin(phase) * amp;
    const n = Math.min(len, Math.floor(tau * sr * 7));
    for (let i = 0; i < n; i++) {
      const nre = re * cr - im * sn;
      im = re * sn + im * cr;
      re = nre;
      out[i] += im;
    }
  };

  // Less unison chorus beating in the top octave so short treble strings don't shimmer like a Rhodes.
  const unison = (0.4 + Math.abs(keyDetune(midi + 7)) * 0.8) * (1 - 0.45 * treble);
  for (let k = 1; k <= count; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    const strike = 0.3 + 0.7 * Math.abs(Math.sin((Math.PI * k) / 7.5));
    // The soundboard barely radiates the lowest fundamentals: bottom-octave notes speak through partials 2-5.
    const weakFund = k === 1 ? 0.35 + 0.65 * Math.max(0, Math.min(1, (midi - 24) / 18)) : 1;
    const promptAmp = Math.pow(k, -0.95) * Math.exp(-(k - 1) / promptRolloff) * strike * weakFund;
    const amp = Math.pow(k, -1.05) * Math.exp(-(k - 1) / rolloff) * strike * weakFund;
    const tauK = tauAfter / (1 + 0.45 * (k - 1));
    // Prompt sound (fast decay) plus the aftersound, split over three detuned strings for the slow beating.
    addPartial(fk, promptAmp * (0.45 + 0.1 * treble), tauK * (0.2 - 0.04 * treble), 0);
    if (k <= 6) {
      // Unequal string levels, so the beating swells and sags but never cancels outright.
      addPartial(fk, amp * 0.55 * 0.45, tauK * 0.9, 0);
      addPartial(fk * Math.pow(2, unison / 1200), amp * 0.55 * 0.33, tauK, 0);
      addPartial(fk * Math.pow(2, (-0.6 * unison) / 1200), amp * 0.55 * 0.22, tauK * 1.1, 0);
    } else addPartial(fk, amp * 0.55, tauK, 0);
    yield;
  }

  // Normalise the tone before the mechanics go in, so every pitch peaks alike.
  let peak = 1e-6;
  for (let i = 0; i < Math.min(len, sr * 0.3); i++) peak = Math.max(peak, Math.abs(out[i]));
  const norm = 0.82 / peak;
  for (let i = 0; i < len; i++) out[i] *= norm;

  // Felt hammer contact: rounded in the bass/mid, snappier in the treble where hammers are smaller and firmer.
  const rise = Math.floor(sr * (0.0016 + (1 - treble) * 0.0024 + Math.max(0, (64 - midi) / 64) * 0.004));
  for (let i = 0; i < rise; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / rise);

  // Key bed and hammer action: low woody thud plus a crisp treble hammer-on-wire knock above C5.
  const thud = Math.floor(sr * 0.05);
  const thudHz = 95 + (midi - 36) * 1.1;
  let lp = 0;
  let ka = 0;
  let kb = 0;
  let seed = midi * 7919;
  // Tuned at 32 kHz; the same corner frequencies at any render rate (24 kHz on phones).
  const kaK = 1 - Math.pow(1 - 0.48, 32000 / sr);
  const kbK = 1 - Math.pow(1 - 0.16, 32000 / sr);
  for (let i = 0; i < thud; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const white = (seed / 0x7fffffff) * 2 - 1;
    lp += 0.06 * (white - lp);
    // Band-passed ~1.2-3.8 kHz wooden hammer knock for upper-octave acoustic articulation.
    ka += kaK * (white - ka);
    kb += kbK * (ka - kb);
    const t = i / sr;
    const env = Math.exp(-t / 0.012);
    const kEnv = Math.exp(-t / 0.007) * Math.min(1, i / (sr * 0.0008));
    const knock = (ka - kb) * kEnv * 0.28 * treble;
    out[i] += (0.11 * Math.sin(2 * Math.PI * thudHz * t) + 0.9 * lp) * env * Math.min(1, i / (sr * 0.0015)) + knock;
  }

  const fade = Math.floor(sr * 0.35);
  for (let i = len - fade; i < len; i++) out[i] *= (len - i) / fade;
  return buffer;
}

/** Sustain-pedal change: the dampers brushing back onto the strings and a soft knock from the pedal trapwork. */
function renderPedal(ctx: Ctx): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.32);
  const buffer = ctx.createBuffer(1, len, sr);
  const out = buffer.getChannelData(0);
  let seed = 424242;
  let lp = 0;
  let bp = 0;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const white = (seed / 0x7fffffff) * 2 - 1;
    const t = i / sr;
    lp += 0.25 * (white - lp);
    bp += 0.5 * (lp - bp);
    const swish = (lp - bp) * Math.min(1, t / 0.02) * Math.exp(-t / 0.07);
    const knock = Math.sin(2 * Math.PI * 72 * t) * Math.exp(-t / 0.03) * Math.min(1, t / 0.002);
    // The felt of the dampers brushing the strings: a faint, airy whisper above the swish.
    const whisper = (white - lp) * Math.min(1, t / 0.03) * Math.exp(-t / 0.09);
    out[i] = 0.55 * swish + 0.45 * knock + 0.16 * whisper;
  }
  return buffer;
}

/** Key-down mechanics heard on a close mic: a short, bright tick of the key and hammer flange (unfiltered by the felt). */
function renderClick(ctx: Ctx): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.012);
  const buffer = ctx.createBuffer(1, len, sr);
  const out = buffer.getChannelData(0);
  let seed = 90127;
  let a = 0;
  let b = 0;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const white = (seed / 0x7fffffff) * 2 - 1;
    a += 0.55 * (white - a); // low-pass near 5 kHz
    b += 0.2 * (a - b); // minus a low-pass near 1.5 kHz: a 2-5 kHz band
    const t = i / sr;
    out[i] = (a - b) * Math.min(1, t / 0.0008) * Math.exp(-t / 0.0028);
  }
  return buffer;
}

/** Most bytes of felt keys kept on a computer (a phone keeps at most 15 MB). */
const FELT_CACHE_BYTES = 40_000_000;

const isLive = (ctx: Ctx): boolean => typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;

function storeFelt(s: FeltState, base: number, buffer: AudioBuffer): void {
  s.notes.set(base, buffer);
  s.bytes += bufferBytes(buffer);
  const cap = cacheCapBytes(FELT_CACHE_BYTES);
  for (const [k, b] of s.notes) {
    if (s.bytes <= cap) break;
    if (k === base) continue;
    s.notes.delete(k);
    s.bytes -= bufferBytes(b);
    FELT_EVICTED.set(s, (FELT_EVICTED.get(s) ?? 0) + 1);
  }
}

const FELT_EVICTED = new WeakMap<FeltState, number>();

/** Bytes held and the cap, for the audit's mobile check. */
export function feltCacheStats(ctx: Ctx): { bytes: number; cap: number; keys: number; evicted: number } {
  const s = state(ctx);
  return { bytes: s.bytes, cap: cacheCapBytes(FELT_CACHE_BYTES), keys: s.notes.size, evicted: FELT_EVICTED.get(s) ?? 0 };
}

function* feltWorker(ctx: Ctx, s: FeltState): SliceJob {
  try {
    for (;;) {
      const base = s.queue.shift();
      if (base === undefined) break;
      if (s.notes.has(base)) continue;
      const steps = renderFeltSteps(ctx, base);
      for (;;) {
        const r = steps.next();
        if (r.done) {
          if (!s.notes.has(base)) storeFelt(s, base, r.value);
          break;
        }
        yield;
      }
    }
  } finally {
    s.working = false;
  }
}

function wantFelt(ctx: Ctx, s: FeltState, base: number): void {
  if (!s.queue.includes(base)) s.queue.unshift(base);
  if (!s.working) {
    s.working = true;
    runSliced(feltWorker(ctx, s), { urgent: () => 1 });
  } else slicesChanged();
}

/**
 * The buffer for a key: one per semitone. On a live context a key not rendered yet borrows the
 * nearest one that is (up to three semitones away, repitched) and is rendered in the background;
 * only with nothing near (the first notes) is it rendered on the spot. Offline renders on first use.
 */
function feltBuffer(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  const s = state(ctx);
  const base = Math.max(21, Math.min(108, Math.round(midi)));
  let buffer = s.notes.get(base);
  if (buffer) {
    s.notes.delete(base);
    s.notes.set(base, buffer);
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }
  if (isLive(ctx)) {
    for (const d of [1, -1, 2, -2, 3, -3]) {
      const near = s.notes.get(base + d);
      if (near) {
        wantFelt(ctx, s, base);
        return { buffer: near, rate: Math.pow(2, (midi - base - d) / 12) };
      }
    }
  }
  buffer = runNow(renderFeltSteps(ctx, base));
  storeFelt(s, base, buffer);
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/** The left hand's root for a chord: F2..E3, low enough to be the bottom of the piano, high enough to stay clear. */
const lhRoot = (rootMidi: number): number => {
  const r = rootMidi < 36 ? rootMidi + 12 : rootMidi;
  return r < 41 ? r + 12 : r;
};

/* -------------------------------------------------------------------------
 * Voices
 * ----------------------------------------------------------------------- */

/** Close-miked stereo: bass strings to the left, treble to the right. */
const pitchPan = (midi: number): number => Math.max(-0.6, Math.min(0.6, (midi - 62) * 0.024));

/**
 * One felt-piano note. `dur` is how long the key (or the pedal) holds the dampers off;
 * the note then dies on the damper over ~0.15 s, a little slowly, as an upright's dampers do.
 * `halo` sends some of the note to the room input, standing in for the open strings that
 * ring along while the pedal is down.
 */
export function playFelt(
  ctx: Ctx, out: AudioNode, wet: AudioNode | null, midi: number, time: number, dur: number,
  velocity: number, pan = pitchPan(midi), halo = 0, pedalled = false
): void {
  const s = state(ctx);
  const { buffer, rate } = feltBuffer(ctx, midi);
  const vel = Math.max(0.05, Math.min(1.2, velocity));
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // Harder touch drives the felt into the string: brighter as well as louder.
  lp.frequency.value = 1400 + vel * vel * 4200;
  lp.Q.value = 0.5;
  const amp = ctx.createGain();
  const level = 0.62 * (0.2 + vel * 0.8) * voiceGainNow();
  const ringFor = buffer.duration / rate;
  const end = time + Math.max(0.08, dur);
  amp.gain.setValueAtTime(level, time);
  if (end < time + ringFor) amp.gain.setTargetAtTime(0, end, 0.15);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  src.connect(lp);
  lp.connect(amp);
  if (!s.click) s.click = renderClick(ctx);
  const click = ctx.createBufferSource();
  click.buffer = s.click;
  click.playbackRate.value = 0.8 + Math.random() * 0.4;
  const cg = ctx.createGain();
  cg.gain.value = 0.14 + vel * 0.12;
  click.connect(cg);
  cg.connect(amp);
  click.onended = () => cg.disconnect();
  click.start(time);
  amp.connect(p);
  p.connect(out);
  let send: GainNode | null = null;
  if (wet && halo > 0.01) {
    send = ctx.createGain();
    send.gain.value = halo;
    p.connect(send);
    send.connect(wet);
  }
  const stop = Math.min(time + ringFor, end + 0.9);
  if (pedalled && end < stop) s.held.push({ start: time, gain: amp.gain, stop });
  src.onended = () => {
    p.disconnect();
    send?.disconnect();
  };
  src.start(time);
  src.stop(stop);
}

/**
 * The pedal changes at `time` (a new chord): it comes up just after the new chord sounds, so
 * every note it was holding is damped then, however long rubato made the bar. Notes struck with
 * the new chord itself are caught by the pedal going back down.
 */
function pedalChange(ctx: Ctx, time: number): void {
  const s = state(ctx);
  const keep: FeltState['held'] = [];
  for (const h of s.held) {
    if (h.start >= time - 0.03) keep.push(h);
    else if (h.stop > time + 0.06) h.gain.setTargetAtTime(0, time + 0.06, 0.15);
  }
  s.held = keep;
}

function playPedal(ctx: Ctx, out: AudioNode, time: number, level: number): void {
  const s = state(ctx);
  if (!s.pedalNoise) s.pedalNoise = renderPedal(ctx);
  const src = ctx.createBufferSource();
  src.buffer = s.pedalNoise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const g = ctx.createGain();
  g.gain.value = level * voiceGainNow();
  src.connect(g);
  g.connect(out);
  src.onended = () => g.disconnect();
  src.start(time);
}

/** Melody (and anything else played through the generic tone path): held by the pedal if it is down. */
export function playFeltTone(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number, pan: number
): void {
  if (grandOn(ctx)) return grandTone(ctx, out, midi, time, dur, velocity);
  const s = state(ctx);
  const held = s.pedalUp > time ? Math.max(dur, Math.min(s.pedalUp - time, dur * 2.5)) : dur;
  playFelt(ctx, out, null, midi, time, held, velocity * 0.9, pitchPan(midi) * 0.7 + pan * 0.3, 0, held > dur);
}

/**
 * The bass layer: the octave below the left hand's root (29..40), struck at the chord change and
 * held by the pedal until the next change. It runs before the left hand moves the pedal, so it
 * holds for its own length plus the rubato allowance (40%) and lets `pedalChange` damp it on time.
 */
export function playFeltBass(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number): void {
  if (grandOn(ctx)) return grandBass(ctx, out, lhRoot(midi) - 12, time + 0.012, dur * 1.4, 0.75 * velocity);
  const low = lhRoot(midi) - 12;
  playFelt(ctx, out, null, low, time + 0.012, dur * 1.4, 0.75 * velocity, -0.4, 0, true);
}

/* -------------------------------------------------------------------------
 * The left hand (chords layer, mode 'felt')
 * ----------------------------------------------------------------------- */

/** Indices into the open spread: 0 root, 1 fifth, 2 octave, 3 tenth, 4 ninth/colour, 5 fifth above the octave. */
const FIGURES: number[][] = [
  [0, 1, 2, 3, 4, 3, 2, 1], // rise and fall
  [0, 1, 3, 1, 2, 1, 3, 1], // rocking
  [0, 1, 3, 0, 1, 3, 2, 1], // 3+3+2 against the bar
  [0, 2, 3, 5, 4, 3, 2, 1], // wide sweep
];

export interface FeltBar {
  chord: ChordStep;
  isChordStart: boolean;
  chordBarsLeft: number;
  /** Bars of breath right after this chord: the pedal stays down across them (optional for older callers). */
  breathAfter?: number;
  barInPhrase: number;
  phraseBars: number;
  barInSection: number;
  sectionBars: number;
  sectionType: string;
  /** Identifies the phrase (chapter, section, phrase number), so its rubato can vary but stays consistent within it. */
  phraseKey: number;
}

function nearestPc(pcs: number[], target: number, below = false): number {
  let best = target;
  let bestD = 99;
  for (let m = target - 6; m <= target + 6; m++) {
    if (!pcs.includes(((m % 12) + 12) % 12)) continue;
    if (below && m > target) continue;
    const d = Math.abs(m - target);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/** An open left-hand spread built on `low` from the chord's own pitch classes. */
function spread(chord: ChordStep, low: number): number[] {
  const root = low;
  const r = chord.rootPc;
  const has = (iv: number): boolean => chord.pcs.includes((r + iv) % 12);
  const fifth = has(7) ? root + 7 : nearestPc(chord.pcs, root + 7);
  const third = has(4) ? 4 : has(3) ? 3 : has(2) ? 2 : has(5) ? 5 : 7;
  const tenth = root + 12 + third;
  const colour = has(2) ? root + 14 : has(11) ? root + 11 : has(10) ? root + 10 : has(9) ? root + 9 : root + 19;
  return [root, fifth, root + 12, tenth, colour, root + 19];
}

/**
 * One 16th of the left hand. Called from the sequencer for chord layers of mode 'felt'.
 * `intensity` is the chords layer intensity; `bassOn` says whether the bass layer is
 * playing the low octave this bar (if not, the left hand leans a little more on its root).
 */
export function feltLeftHand(
  ctx: Ctx, out: AudioNode, wet: AudioNode, step: number, time: number, six: number, b: FeltBar,
  intensity: number, gain: number, bassOn: boolean, figure: number
): void {
  const s = state(ctx);
  const grand = grandOn(ctx);
  const strike = grand ? grandLeftHand : playFelt;
  const barSec = six * 16;
  const chordSec = b.chordBarsLeft * barSec;
  // On the grand the pedal itself changes in `pianoBar`; only its sound belongs to the left hand.
  if (grand && step === 0 && b.isChordStart) grandPedalSound(ctx, out, time + 0.035, 0.03 + intensity * 0.02);
  if (!grand && step === 0 && b.isChordStart) {
    // Legato pedalling: lift just after the next chord sounds, so changes overlap without blurring.
    if (s.pedalUp > time - 0.2) playPedal(ctx, out, time + 0.035, 0.05 + intensity * 0.03);
    pedalChange(ctx, time);
    // Ceiling only: rubato can stretch the chord by up to ~5 sixteenths; the next change damps for real.
    s.pedalUp = time + chordSec + (b.breathAfter ?? 0) * barSec + six * 6 + 0.06;
  }
  if (step % 2 === 1) return;

  // Bass line: the root, but low enough to sound like the bottom of a piano (C2..B2).
  // The bass layer plays the octave below this root; the spread is folded so it stays under the melody.
  const notes = spread(b.chord, lhRoot(b.chord.rootMidi)).map((n) => (n > 67 ? n - 12 : n));
  const lastBar = b.barInSection === b.sectionBars - 1;
  const phraseEnd = b.barInPhrase === b.phraseBars - 1;
  // A phrase-long hairpin: swell toward the middle of the phrase, settle at its end.
  const pos = (b.barInPhrase + step / 16) / b.phraseBars;
  const hairpin = 0.84 + 0.22 * Math.sin(Math.PI * pos);
  const touch = (accent: number): number =>
    accent * gain * hairpin * (0.9 + Math.random() * 0.16) * (0.78 + intensity * 0.3);
  const held = (t: number): number => Math.max(six * 2, (grand ? grandPedalUp(ctx) : s.pedalUp) - t);
  const play = (idx: number, accent: number): void => {
    const n = notes[idx];
    if (idx === 0 && !bassOn) accent *= 1.15;
    const t = time + (Math.random() * 0.012);
    strike(ctx, out, wet, n, t, held(t), touch(accent), pitchPan(n), 0.18, true);
  };

  // Section ends and quiet sections: an open chord, rolled, left to ring.
  if (intensity < 0.45 || lastBar) {
    if (step === 0) {
      play(0, 0.62);
      play(1, 0.44);
    } else if (step === 4 && intensity >= 0.45) play(3, 0.4);
    else if (step === 8 && !lastBar) play(2, 0.42);
    else if (step === 12 && intensity >= 0.45 && !phraseEnd) play(4, 0.36);
    return;
  }

  const fig = FIGURES[figure % FIGURES.length];
  const idx = fig[step / 2];
  const accent = step === 0 ? 0.64 : step === 8 ? 0.5 : step % 4 === 0 ? 0.44 : 0.38;
  // The bar before a phrase ends thins out so the cadence can breathe.
  if (phraseEnd && step >= 10 && step % 4 !== 0) return;
  // Below the flowing tier the figure moves in quarter notes.
  if (intensity < 0.5 && step % 4 !== 0) return;
  play(idx, accent);

  // At the top of the arc the right hand joins with a soft rolled chord in the middle register.
  if (intensity > 0.78 && (step === 0 || (step === 8 && b.barInPhrase % 2 === 1))) {
    const upper = b.chord.voicing.slice(-3).map((m) => (m < 60 ? m + 12 : m));
    // Rolled upward 5-18 ms apart, the top voice sung out a little over the inner ones.
    const roll = 0.005 + Math.random() * 0.006;
    upper.forEach((m, i) => {
      const t = time + 0.03 + i * roll + Math.random() * 0.002;
      strike(ctx, out, wet, m, t, held(t), touch(i === upper.length - 1 ? 0.33 : 0.29), pitchPan(m), 0.18, true);
    });
  }
}

/* -------------------------------------------------------------------------
 * Rubato
 * ----------------------------------------------------------------------- */

/**
 * Length multiplier for this 16th. The phrase leans on its first downbeat, settles over the
 * last two beats of the phrase (more at a section end) and pushes on very slightly in between,
 * so the average tempo stays where the Tempo slider put it.
 */
export function feltRubato(b: FeltBar, step: number, depth: number): number {
  const steps = b.phraseBars * 16;
  const at = b.barInPhrase * 16 + step;
  const sectionEnd = b.barInSection === b.sectionBars - 1;
  // Every phrase breathes a little differently: deeper or shallower settling, a longer or a
  // shorter final slowing, and now and then no lean on the downbeat at all.
  const h1 = keyDetune(b.phraseKey * 3 + 101) * 0.5 + 0.5;
  const h2 = keyDetune(b.phraseKey * 5 + 211) * 0.5 + 0.5;
  const ritSteps = Math.min(steps >> 2, h2 < 0.35 ? 6 : h2 > 0.75 ? 12 : 8);
  const ritAmount = (sectionEnd ? 0.75 : 0.32) * (0.6 + 0.7 * h1);
  // Extra time spent: a tenuto on the downbeat, and a ritardando that grows quadratically.
  const ritTotal = ritAmount * (ritSteps + 1) * (2 * ritSteps + 1) / (6 * ritSteps);
  const tenuto = h2 < 0.2 ? 0 : 0.18 * (0.6 + 0.7 * h2);
  const push = (ritTotal + tenuto) / (steps - ritSteps - 1);
  let m: number;
  if (at === 0) m = 1 + tenuto;
  else if (at >= steps - ritSteps) {
    const k = at - (steps - ritSteps) + 1;
    m = 1 + ritAmount * (k / ritSteps) * (k / ritSteps);
  } else m = 1 - push;
  return 1 + (m - 1) * depth;
}

/* -------------------------------------------------------------------------
 * Grand: "Piano: Grand" plays the same music on the shared concert grand
 * ----------------------------------------------------------------------- */

/*
 * Same composition, harmony, rubato, left hand, bass octave and melody as the felt upright; the
 * voice is the concert grand (src/audio/grandPiano.ts). Dropped with the felt: the close-mic key
 * tick, the woody key-bed thud and the knock of the pedal trapwork. Kept: the room the left hand
 * rings into (a little less of it, since the grand's buffers carry their own sympathetic halo).
 *
 * The sustain pedal is real: one pedal for the whole keyboard, lifted and pressed again at every
 * chord change (`pianoBar`), just after the new chord sounds. Every note struck while it is down
 * is held through one gain node per layer (a "pedal group"); lifting the pedal damps that group,
 * so the harmony is clean at each change instead of one long blur. Every note uses the grand's
 * pedal-down buffers (open dampers, sympathetic resonance).
 *
 * Switching mid-piece happens at the next bar line, once the keys that bar needs are rendered;
 * the rest of the range is rendered in idle moments (the bass keys take ~60-90 ms each).
 */

export type PianoVoice = 'felt' | 'grand';

/** Output trims per layer (linear) so the grand lands at the felt's loudness, measured with the audit. */
const GRAND_GAIN = { bass: 2.34, chords: 2.09, melody: 2.79 };
/** Keyboard stereo spread (bass left, treble right), 0..1: modest, a piano heard from the room. */
const GRAND_SPREAD = 0.42;
/** Left-hand send into the room (the felt sends 0.18). */
const GRAND_ROOM = 0.12;
/** Keys the station can reach: the bass octave (29-40) to the melody's peak octave (93). */
const GRAND_LO = 30;
const GRAND_HI = 94;
/** Melody and right-hand register, rendered first: cheap keys that any bar may need. */
const GRAND_TOP_LO = 60;
/**
 * Keys that are ever struck hard enough for the grand's hard hammer layer: the bass octave and the
 * melody. The tenor left hand stays soft (renders measured over three cable codes at two energies),
 * so its hard layer is not rendered ahead (a stray one borrows the soft layer and is rendered in the background).
 */
const hardKey = (m: number): boolean => m <= 40 || m >= 66;

interface PedalGroup { gain: GainNode; send: GainNode | null }

interface GrandState {
  /** What the listener picked, and what is playing (it follows at a bar line). */
  want: PianoVoice;
  now: PianoVoice;
  /** Latest time the pedal can still be down (a ceiling; the real lift is at the next chord). */
  pedalUp: number;
  /** Notes held by the pedal, one group per output layer. */
  groups: Map<AudioNode, PedalGroup>;
  /** A live context renders ahead in the background (the shared queue in grandPiano.ts); an offline one (the audit) renders on first use. */
  live: boolean;
  pedalNoise?: AudioBuffer;
}

const GRAND = new WeakMap<Ctx, GrandState>();

function grandState(ctx: Ctx): GrandState {
  let g = GRAND.get(ctx);
  if (!g) {
    const live = typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;
    g = { want: 'felt', now: 'felt', pedalUp: -1, groups: new Map(), live };
    GRAND.set(ctx, g);
  }
  return g;
}

function grandOn(ctx: Ctx): boolean {
  return GRAND.get(ctx)?.now === 'grand';
}

function grandPedalUp(ctx: Ctx): number {
  return grandState(ctx).pedalUp;
}

/** The pedal group for `out`: notes struck while the pedal is down ring through it until it lifts. */
function pedalGroup(ctx: Ctx, g: GrandState, out: AudioNode, wet: AudioNode | null, room: number): AudioNode {
  let grp = g.groups.get(out);
  if (!grp) {
    const gain = ctx.createGain();
    gain.connect(out);
    let send: GainNode | null = null;
    if (wet && room > 0) {
      send = ctx.createGain();
      send.gain.value = room;
      gain.connect(send);
      send.connect(wet);
    }
    grp = { gain, send };
    g.groups.set(out, grp);
  }
  return grp.gain;
}

/** Lifts the pedal at `time`: just after the new chord sounds, the dampers fall on everything it held. */
function grandPedalChange(ctx: Ctx, g: GrandState, time: number): void {
  for (const grp of g.groups.values()) {
    grp.gain.gain.setTargetAtTime(0, time + 0.06, 0.09);
    if (g.live) {
      window.setTimeout(() => {
        grp.gain.disconnect();
        grp.send?.disconnect();
      }, Math.max(0, time + 2 - ctx.currentTime) * 1000);
    }
  }
  g.groups.clear();
}

/** One key on the grand, held by the pedal. Brightness follows touch (and the grand's own velocity filter). */
function grandNote(
  ctx: Ctx, out: AudioNode, wet: AudioNode | null, room: number, midi: number, time: number, dur: number,
  velocity: number, gain: number, bright: number
): void {
  const g = grandState(ctx);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const pedal = g.pedalUp > time;
  const dest = pedal ? pedalGroup(ctx, g, out, wet, room) : out;
  playGrand(ctx, dest, midi, time, pedal ? Math.max(dur, g.pedalUp - time) : dur, vel, {
    pedal, gain, bright: Math.min(1, bright + vel * 0.3), pan: grandPan(midi, GRAND_SPREAD),
    // Held notes are stopped by the pedal group, so their own damper brush would land on silence.
    damperNoise: pedal ? 0 : 0.5,
  });
}

/** Left hand (same arguments as `playFelt`; the grand places each key by its position on the keyboard). */
function grandLeftHand(
  ctx: Ctx, out: AudioNode, wet: AudioNode | null, midi: number, time: number, dur: number,
  velocity: number, _pan?: number, _halo?: number, _pedalled?: boolean
): void {
  grandNote(ctx, out, wet, GRAND_ROOM, midi, time, dur, velocity, GRAND_GAIN.chords, 0.28);
}

function grandTone(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number): void {
  grandNote(ctx, out, null, 0, midi, time, dur, velocity * 0.9, GRAND_GAIN.melody, 0.36);
}

function grandBass(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number): void {
  grandNote(ctx, out, null, 0, midi, time, dur, velocity, GRAND_GAIN.bass, 0.26);
}

/** The dampers settling back on the strings when the pedal comes up: a soft brush of felt, no knock. */
function renderGrandPedal(ctx: Ctx): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.22);
  const buffer = ctx.createBuffer(1, len, sr);
  const out = buffer.getChannelData(0);
  let seed = 5150;
  let lp = 0;
  let bp = 0;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const white = (seed / 0x7fffffff) * 2 - 1;
    const t = i / sr;
    lp += 0.18 * (white - lp);
    bp += 0.45 * (lp - bp);
    out[i] = (lp - bp) * Math.min(1, t / 0.015) * Math.exp(-t / 0.05) + 0.25 * lp * Math.min(1, t / 0.01) * Math.exp(-t / 0.03);
  }
  return buffer;
}

function grandPedalSound(ctx: Ctx, out: AudioNode, time: number, level: number): void {
  const g = grandState(ctx);
  if (!g.pedalNoise) g.pedalNoise = renderGrandPedal(ctx);
  const src = ctx.createBufferSource();
  src.buffer = g.pedalNoise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const gain = ctx.createGain();
  gain.gain.value = level * voiceGainNow();
  src.connect(gain);
  gain.connect(out);
  src.onended = () => gain.disconnect();
  src.start(time);
}

/* ---- Rendering ahead ---------------------------------------------------- */

/** The keys a chord asks of the bass octave and the left hand (the right hand's register is rendered first). */
function chordKeys(chord: ChordStep): number[] {
  const low = lhRoot(chord.rootMidi);
  return [low - 12, ...spread(chord, low).map((n) => (n > 67 ? n - 12 : n))];
}

/** The key's soft layer, and its hard layer where that is ever used, are rendered. */
const keyCached = (ctx: Ctx, m: number): boolean => grandCached(ctx, m, false, true) && (!hardKey(m) || grandCached(ctx, m, true, true));

/** True once a bar on this chord can be played on the grand without rendering anything in the scheduler. */
function grandReady(ctx: Ctx, g: GrandState, chord: ChordStep): boolean {
  if (!g.live) return true;
  // (A phone warms the treble's soft strikes only, A9.)
  const phone = isMobileDevice();
  for (let m = GRAND_TOP_LO; m <= (phone ? 84 : GRAND_HI); m += grandGridStep(m)) if (!(phone ? grandCached(ctx, m, false, true) : keyCached(ctx, m))) return false;
  return chordKeys(chord).every((m) => keyCached(ctx, m));
}

/** Everything the station can play that is not rendered yet (always pedal-down buffers): the right hand's register first, then the bass and tenor. */
function wantAll(ctx: Ctx): void {
  const keys: GrandKey[] = [];
  const add = (m: number, hard: boolean): void => {
    if ((!hard || hardKey(m)) && !grandCached(ctx, m, hard, true)) keys.push({ midi: m, hard, pedal: true });
  };
  // Every key that has its own buffer (M4: a semitone apart inside C2-C6). A phone, within its 15 MB,
  // warms the right hand's soft strikes only; the rest come as the chords need them (A9).
  const phone = isMobileDevice();
  for (let m = GRAND_TOP_LO; m <= (phone ? 84 : GRAND_HI); m += grandGridStep(m)) {
    add(m, false);
    if (!phone) add(m, true);
  }
  if (!phone) for (const hard of [false, true]) for (let m = GRAND_LO; m < GRAND_TOP_LO; m += grandGridStep(m)) add(m, hard);
  // Rendered a few milliseconds at a time by the shared queue; the engine schedules further ahead meanwhile.
  grandWant(ctx, keys, { replace: true });
}

/** The piano playing right now on this context (it follows the listener's choice at a bar line). */
export function pianoVoiceNow(ctx: Ctx): PianoVoice {
  return GRAND.get(ctx)?.now ?? 'felt';
}

/**
 * The listener's choice of piano, from the sequencer. With `firstChord` (a new piece is starting,
 * nothing is playing yet) it takes effect at once, and the first chord's keys are rendered right
 * away; without it (a change mid-piece) it waits for the next bar line (see `pianoBar`).
 */
export function pianoVoice(ctx: Ctx, voice: PianoVoice, firstChord: ChordStep | null): void {
  const g = grandState(ctx);
  g.want = voice;
  if (firstChord) {
    g.now = voice;
    g.groups.clear();
    g.pedalUp = -1;
  }
  if (voice === 'felt') {
    grandForget(ctx);
    return;
  }
  if (!g.live) return;
  if (firstChord) {
    // Before the clock starts: the first bar's bass and left-hand keys, so the opening is the grand.
    for (const m of chordKeys(firstChord)) prewarmGrand(ctx, [m], { pedal: true, hard: hardKey(m) ? [false, true] : [false] });
  }
  wantAll(ctx);
}

export interface PianoBar {
  /** A bar of ringing silence (V4-26): the pedal stays down and nothing changes. */
  breath?: boolean;
  isChordStart: boolean;
  chordBarsLeft: number;
  /** Bars of breath right after this chord: the pedal stays down across them. */
  breathAfter?: number;
  chord: ChordStep;
  nextChord: ChordStep;
}

/**
 * Every bar line of the Felt Piano station, before any of its notes: keeps the grand's pedal (it
 * comes up at each chord change) and hands over between the pianos when the listener switched.
 */
export function pianoBar(ctx: Ctx, time: number, six: number, b: PianoBar): void {
  // A breath (A4): no pedal lift and no change of piano, so what was played rings on.
  if (b.breath) return;
  const g = grandState(ctx);
  if (b.isChordStart) g.pedalUp = time + (b.chordBarsLeft + (b.breathAfter ?? 0)) * six * 16 + six * 6 + 0.06;
  if (g.want === g.now) {
    if (g.now === 'grand' && b.isChordStart) grandPedalChange(ctx, g, time);
    return;
  }
  if (g.want === 'felt') {
    // Back to the upright: the grand's pedal comes up, and the upright's pedal is down for the rest of the chord.
    grandPedalChange(ctx, g, time);
    state(ctx).pedalUp = g.pedalUp;
    g.now = 'felt';
    return;
  }
  if (grandReady(ctx, g, b.chord)) {
    // The upright's pedal comes up as the grand takes over.
    pedalChange(ctx, time);
    grandPedalChange(ctx, g, time);
    g.now = 'grand';
    return;
  }
  // Not rendered yet: this chord's and the next chord's keys jump the queue.
  const urgent = [...chordKeys(b.chord), ...chordKeys(b.nextChord)]
    .flatMap((m): GrandKey[] => (hardKey(m) ? [{ midi: m, hard: false, pedal: true }, { midi: m, hard: true, pedal: true }] : [{ midi: m, hard: false, pedal: true }]))
    .filter((k) => !grandCached(ctx, k.midi, k.hard, true));
  grandWant(ctx, urgent, { first: true });
}
