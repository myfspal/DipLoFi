import type { Intensities, SectionType } from '../arrangement';
import type { Mix } from '../effects';
import { playVocalChop, StationVoice as Voice, type NoiseBuffers, type SampleBank } from '../instruments';
import { SeededRng } from '../prng';
import { midiToFreq, type ChordStep, type Progression } from '../theory';
import type { DipLoFiConfig } from '../../state';
import { isBlues, jazzInfo, type JazzChordInfo } from './jazzChart';

/**
 * Café Jazz: a vibraphone quartet in the corner of a reception room (procedural, no samples).
 *
 * The station plays every part itself (StyleSpec.combo): the stock drum grid, bass lanes, chord
 * layers and motifs stay silent. Each bar is planned on its downbeat and scheduled at real
 * swing-eighth positions, because jazz swings the eighth note against a triplet, which the app's
 * straight 16-step grid cannot express.
 *
 *  - Drums: ride cymbal "spang-a-lang" (quarters, with the skip note on the swung "and" of 2 and 4)
 *    as the time-keeper, hi-hat foot on 2 and 4, soft snare comping drops, a feathered bass drum,
 *    triplet fills at phrase ends. Brushes (stirring sweeps plus the ride pattern tapped on the
 *    snare) in the intro, breakdown and outro. In the last peak the band trades fours with the drums.
 *  - Bass: a walking upright in quarter notes (chord tones on the strong beats, chromatic, scale or
 *    dominant approach notes into each new chord), and a two-feel in half notes for the quiet sections.
 *  - Piano: rootless 3-7-9-13 voicings in short Charleston and anticipation rhythms, never a pad.
 *    It takes the solo in the breakdown.
 *  - Vibraphone: a bar-modal voice with resonator bloom and a motor tremolo locked to one running
 *    motor. It states each tune's head, then improvises target-note lines with bebop enclosures,
 *    phrased in breaths.
 *  - Voices: if the Voices slider is raised, a soft wordless "oo" doubles the head an octave down.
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
  /** Per-sequencer memory (the audit renders several sequencers at once, so no module state). */
  mem: Record<string, unknown>;
}

/* =========================================================================
 * Small helpers
 * ========================================================================= */

const pc = (m: number): number => ((m % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** Swung eighth: where the "and" falls inside the beat. Near a triplet at medium tempo, flatter when fast. */
export function swingFraction(bpm: number): number {
  return clamp(0.675 - (bpm - 112) * 0.0014, 0.6, 0.675);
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

/* =========================================================================
 * Rendered sources (one cache per audio context)
 * ========================================================================= */

const CACHES = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function cached(ctx: BaseAudioContext, key: string, make: () => AudioBuffer): AudioBuffer {
  let m = CACHES.get(ctx);
  if (!m) {
    m = new Map();
    CACHES.set(ctx, m);
  }
  let b = m.get(key);
  if (!b) {
    b = make();
    m.set(key, b);
  }
  return b;
}

/** Adds an exponentially decaying sine (a resonator rotated sample by sample, no Math.sin per sample). */
function addMode(out: Float32Array, sr: number, freq: number, amp: number, tau: number, phase = 0): void {
  if (freq >= sr * 0.45 || amp === 0) return;
  const w = (2 * Math.PI * freq) / sr;
  const r = Math.exp(-1 / (tau * sr));
  const cr = Math.cos(w) * r;
  const sn = Math.sin(w) * r;
  // A random starting phase keeps dozens of modes from all peaking together on the first sample.
  let re = amp * Math.sin(phase);
  let im = amp * Math.cos(phase);
  const n = Math.min(out.length, Math.ceil(tau * sr * 7));
  for (let i = 0; i < n; i++) {
    const nre = re * cr - im * sn;
    im = re * sn + im * cr;
    re = nre;
    out[i] += re;
  }
}

function normalise(out: Float32Array, to: number): void {
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= to / peak;
}

/** Ride cymbal: dozens of inharmonic modes centred in the upper mids, a stick "ping" and a slow wash. */
function rideBuffer(ctx: BaseAudioContext, variant: number): AudioBuffer {
  return cached(ctx, `ride:${variant}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.6);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const rng = new SeededRng(`jazz:ride:${variant}`);
    for (let k = 0; k < 180; k++) {
      const f = 420 * Math.pow(9500 / 420, rng.next());
      const centre = Math.log(f / 3200);
      const amp = Math.exp(-(centre * centre) / 1.1) * (0.4 + rng.next() * 0.6) * (rng.chance(0.5) ? 1 : -1);
      const tau = clamp(1.5 * Math.pow(1000 / f, 0.5), 0.16, 1.7) * (0.7 + rng.next() * 0.6);
      addMode(out, sr, f, amp * 0.065, tau, rng.next() * 6.283);
    }
    // The "ping": a few strong, slightly lower modes that give the stick its pitch.
    for (const [f, a, tau] of [[612, 0.22, 0.5], [1480, 0.26, 0.42], [2630, 0.2, 0.3], [3910, 0.12, 0.2]] as const) {
      addMode(out, sr, f * (1 + variant * 0.013), a, tau, rng.next() * 6.283);
    }
    // Stick tip: a short, soft click, then a slow wash of filtered noise.
    let lp = 0;
    let lp2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const w = rng.next() * 2 - 1;
      lp += 0.5 * (w - lp);
      lp2 += 0.08 * (lp - lp2);
      // Band-limited hiss (roughly 1-8 kHz) for the wash, and a rounded tip click.
      const click = t < 0.005 ? Math.sin((Math.PI * t) / 0.005) * 0.3 : 0;
      out[i] += (lp - lp2) * (0.06 * Math.exp(-t / 0.7) + click);
    }
    // Soft start so the stick never cracks.
    const fade = Math.floor(sr * 0.0015);
    for (let i = 0; i < fade; i++) out[i] *= i / fade;
    normalise(out, 0.9);
    return buffer;
  });
}

/** Upright bass: a plucked string with a finger thump, one buffer per note. */
function bassBuffer(ctx: BaseAudioContext, midi: number): AudioBuffer {
  return cached(ctx, `bass:${midi}`, () => {
    const sr = ctx.sampleRate;
    const f0 = midiToFreq(midi);
    const len = Math.floor(sr * 2.4);
    const buffer = ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const tau0 = 1.05 * Math.pow(55 / f0, 0.25);
    const pluckAt = 0.21;
    for (let k = 1; k <= 18 && k * f0 < 3600; k++) {
      const amp = (Math.abs(Math.sin(Math.PI * k * pluckAt)) / Math.pow(k, 1.05)) * (k === 1 ? 1.15 : 1);
      const fk = k * f0 * Math.sqrt(1 + 0.00025 * k * k);
      addMode(out, sr, fk, amp, tau0 / (1 + 0.55 * (k - 1)), k === 1 ? 0 : k * 2.39);
    }
    // Finger on the string: a dull thump and a little string noise, gone in 30 ms.
    let lp = 0;
    let lp2 = 0;
    const thump = Math.floor(sr * 0.03);
    for (let i = 0; i < thump; i++) {
      const w = Math.random() * 2 - 1;
      lp += 0.05 * (w - lp);
      lp2 += 0.3 * (w - lp2);
      const e = Math.sin((Math.PI * i) / thump) * (1 - i / thump);
      out[i] += lp * 2.2 * e + lp2 * 0.07 * e;
    }
    for (let i = 0, f = Math.floor(sr * 0.002); i < f; i++) out[i] *= i / f;
    normalise(out, 0.9);
    return buffer;
  });
}

/** Club grand: a brighter hammer than the felt piano, two strings per note on the low partials. */
function pianoBuffer(ctx: BaseAudioContext, midi: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cached(ctx, `piano:${base}`, () => {
    const sr = ctx.sampleRate;
    const f0 = midiToFreq(base);
    const len = Math.floor(sr * clamp(2.6 * Math.pow(220 / f0, 0.3), 1.4, 3));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const tau0 = clamp(1.9 * Math.pow(220 / f0, 0.45), 0.6, 2.6);
    const count = Math.max(4, Math.min(16, Math.floor(6500 / f0)));
    for (let k = 1; k <= count; k++) {
      const fk = k * f0 * Math.sqrt(1 + 0.0004 * k * k);
      const amp = (1 / Math.pow(k, 1.1)) * Math.exp(-k / 11) * (0.4 + 0.6 * Math.abs(Math.sin((Math.PI * k) / 7)));
      const tau = tau0 / (1 + 0.35 * (k - 1));
      addMode(out, sr, fk, amp * 0.55, tau * 0.3, k * 2.39);
      addMode(out, sr, fk * (k <= 6 ? 1.0007 : 1), amp * 0.45, tau, k * 1.71);
    }
    let lp = 0;
    const thump = Math.floor(sr * 0.015);
    for (let i = 0; i < thump; i++) {
      lp += 0.12 * (Math.random() * 2 - 1 - lp);
      out[i] += lp * 0.35 * Math.sin((Math.PI * i) / thump);
    }
    for (let i = 0, f = Math.floor(sr * 0.0015); i < f; i++) out[i] *= i / f;
    normalise(out, 0.9);
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/**
 * Vibraphone bar: the fundamental (swelling for a few ms as the resonator tube speaks), the bar's
 * second mode tuned to four times it, and a faint third mode near ten times; a soft cord-mallet tap.
 */
function vibeBuffer(ctx: BaseAudioContext, midi: number, hard: number): { buffer: AudioBuffer; rate: number } {
  const base = Math.round(midi / 2) * 2;
  const buffer = cached(ctx, `vibe:${base}:${hard}`, () => {
    const sr = ctx.sampleRate;
    const f = midiToFreq(base);
    const tau1 = clamp(2.6 * Math.pow(262 / f, 0.4), 1.2, 3.6);
    const len = Math.floor(sr * Math.min(5, tau1 * 1.7));
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    addMode(out, sr, f, 1, tau1);
    // The resonator takes a moment to speak: subtract a fast-decaying copy of the fundamental.
    addMode(out, sr, f, -0.4, 0.018);
    addMode(out, sr, f * 3.99, 0.1 + 0.16 * hard, clamp(0.5 * Math.pow(262 / f, 0.3), 0.15, 0.7));
    addMode(out, sr, f * 9.92, 0.02 + 0.05 * hard, 0.06);
    let lp = 0;
    const tap = Math.floor(sr * 0.008);
    for (let i = 0; i < tap; i++) {
      lp += (0.08 + 0.12 * hard) * (Math.random() * 2 - 1 - lp);
      out[i] += lp * (0.2 + 0.25 * hard) * Math.sin((Math.PI * i) / tap);
    }
    normalise(out, 0.9);
    return buf;
  });
  return { buffer, rate: Math.pow(2, (midi - base) / 12) };
}

/* =========================================================================
 * Voices
 * ========================================================================= */

function noise(v: Voice, ctx: BaseAudioContext, buf: AudioBuffer, time: number, seconds: number): AudioBufferSourceNode {
  const src = v.src(ctx.createBufferSource());
  src.buffer = buf;
  src.start(time, Math.random() * Math.max(0, buf.duration - seconds - 0.05));
  src.stop(time + seconds + 0.03);
  return src;
}

function filt(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

/** Ride cymbal hit. `bell` leans on the ping for accents. */
function ride(ctx: BaseAudioContext, out: AudioNode, time: number, level: number, variant: number, bell = 0): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = rideBuffer(ctx, variant);
  src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.004;
  const lp = filt(ctx, 'lowpass', 6200 + level * 2600 + bell * 1500, 0.5);
  const hp = filt(ctx, 'highpass', 380, 0.5);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.3 * level, time + 0.0015);
  amp.gain.setTargetAtTime(0.13 * level, time + 0.02, 0.05);
  amp.gain.setTargetAtTime(0.0001, time + 1.1, 0.35);
  src.connect(hp).connect(lp).connect(amp).connect(v.to(out, 0.28));
  src.start(time);
  src.stop(time + 2.3);
}

/** Hi-hat closed with the foot: two cymbals meeting, a soft "chick". */
function hatFoot(ctx: BaseAudioContext, out: AudioNode, buffers: NoiseBuffers, time: number, level: number): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const src = noise(v, ctx, buffers.white, time, 0.09);
  const bp = filt(ctx, 'bandpass', 1500, 0.9);
  const hp = filt(ctx, 'highpass', 650, 0.5);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.42 * level, time + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
  src.connect(hp).connect(bp).connect(amp).connect(v.to(out, -0.22));
}

/** Brush stirring on the snare head: one circle per beat. */
function brushSweep(ctx: BaseAudioContext, out: AudioNode, buffers: NoiseBuffers, time: number, dur: number, level: number, pan: number): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const src = noise(v, ctx, buffers.pink, time, dur + 0.05);
  const hp = filt(ctx, 'highpass', 1100, 0.5);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.55;
  bp.frequency.setValueAtTime(2400, time);
  bp.frequency.linearRampToValueAtTime(4200, time + dur * 0.5);
  bp.frequency.linearRampToValueAtTime(2700, time + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.5 * level, time + dur * 0.35);
  amp.gain.linearRampToValueAtTime(0.28 * level, time + dur * 0.8);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  src.connect(hp).connect(bp).connect(amp).connect(v.to(out, pan));
}

/** Brush tapped on the snare: a soft, papery slap. */
function brushTap(ctx: BaseAudioContext, out: AudioNode, buffers: NoiseBuffers, time: number, level: number): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const src = noise(v, ctx, buffers.white, time, 0.16);
  const hp = filt(ctx, 'highpass', 1300, 0.5);
  const lp = filt(ctx, 'lowpass', 6500, 0.5);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.5 * level, time + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
  src.connect(hp).connect(lp).connect(amp).connect(v.to(out, 0.05));
}

/** Snare with sticks, played softly: loose wires and a high-tuned head. */
function snare(ctx: BaseAudioContext, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const src = noise(v, ctx, buffers.white, time, 0.22);
  const hp = filt(ctx, 'highpass', 1000, 0.5);
  const lp = filt(ctx, 'lowpass', 6800, 0.5);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.42 * level, time + 0.0025);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);
  src.connect(hp).connect(lp).connect(amp);
  amp.connect(v.to(out, 0.04));
  const w = ctx.createGain();
  w.gain.value = 0.25;
  amp.connect(w).connect(v.to(wet));
  const body = v.src(ctx.createOscillator());
  body.type = 'triangle';
  body.frequency.setValueAtTime(285, time);
  body.frequency.exponentialRampToValueAtTime(235, time + 0.06);
  const ba = ctx.createGain();
  ba.gain.setValueAtTime(0.0001, time);
  ba.gain.linearRampToValueAtTime(0.22 * level, time + 0.002);
  ba.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
  body.connect(ba).connect(v.to(out, 0.04));
  body.start(time);
  body.stop(time + 0.12);
}

/** An 18-inch bass drum, open and round: feathered almost to nothing, or a soft "bomb". */
function kick(ctx: BaseAudioContext, out: AudioNode, time: number, level: number): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const o = v.src(ctx.createOscillator());
  o.type = 'sine';
  o.frequency.setValueAtTime(92, time);
  o.frequency.exponentialRampToValueAtTime(60, time + 0.05);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.55 * level, time + 0.006);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
  // A little second harmonic so laptop speakers hear the drum, not just feel it.
  const o2 = v.src(ctx.createOscillator());
  o2.type = 'sine';
  o2.frequency.setValueAtTime(176, time);
  o2.frequency.exponentialRampToValueAtTime(124, time + 0.05);
  const a2 = ctx.createGain();
  a2.gain.setValueAtTime(0.0001, time);
  a2.gain.linearRampToValueAtTime(0.22 * level, time + 0.004);
  a2.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
  const dest = v.to(out);
  o.connect(amp).connect(dest);
  o2.connect(a2).connect(dest);
  o.start(time);
  o.stop(time + 0.45);
  o2.start(time);
  o2.stop(time + 0.18);
}

/** Small jazz toms, tuned high and left ringing. */
function tom(ctx: BaseAudioContext, out: AudioNode, time: number, level: number, high: boolean): void {
  if (level <= 0.005) return;
  const v = new Voice(ctx);
  const f = high ? 205 : 138;
  const o = v.src(ctx.createOscillator());
  o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.18, time);
  o.frequency.exponentialRampToValueAtTime(f, time + 0.06);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.62 * level, time + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + (high ? 0.32 : 0.42));
  o.connect(amp).connect(v.to(out, high ? -0.15 : 0.25));
  o.start(time);
  o.stop(time + 0.45);
}

function playBass(ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = bassBuffer(ctx, midi);
  // The string is stretched by the pluck and settles a few cents down.
  src.playbackRate.setValueAtTime(1.008, time);
  src.playbackRate.exponentialRampToValueAtTime(1, time + 0.05);
  const lp = filt(ctx, 'lowpass', 650 + vel * 1500, 0.6);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.62 * vel, time + 0.005);
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.045);
  src.connect(lp).connect(amp).connect(v.to(out));
  src.start(time);
  src.stop(time + Math.min(dur + 0.3, 2.35));
}

function playKeys(ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const { buffer, rate } = pianoBuffer(ctx, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = filt(ctx, 'lowpass', 1500 + vel * vel * 4200, 0.4);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.5 * (0.3 + 0.7 * vel), time);
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.07);
  src.connect(lp).connect(amp).connect(v.to(out, pan));
  src.start(time);
  src.stop(Math.min(time + dur + 0.45, time + buffer.duration / rate - 0.01));
}

/** Motor speed (Hz) and depth for a chapter; the vibraphone's discs all turn on one shaft. */
interface Motor { rate: number; depth: number; }

function playVibe(
  ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number,
  motor: Motor, ring = 0.12
): void {
  const v = new Voice(ctx);
  const hard = vel > 0.78 ? 1 : 0;
  const { buffer, rate } = vibeBuffer(ctx, midi, hard);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = filt(ctx, 'lowpass', 2600 + vel * 3800, 0.5);
  const amp = ctx.createGain();
  // The damper pad comes down `ring` seconds after the next note is due, so lines stay legato.
  const end = Math.min(time + dur + ring, time + buffer.duration / rate - 0.02);
  amp.gain.setValueAtTime(0.34 * vel, time);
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
 * The band's memory
 * ========================================================================= */

interface LineState {
  last: number;
  dir: number;
  phraseLeft: number;
  restLeft: number;
  next: number | null;
}

interface HeadNote { at: number; dur: number; midi: number; vel: number; }

interface Band {
  chapter: number;
  motor: Motor;
  rideVariant: number;
  bassLast: number;
  vibes: LineState;
  piano: LineState;
  pianoTied: boolean;
  lastComp: number;
  accentNext: boolean;
  heads: Map<string, HeadNote[][]>;
}

function band(s: ComboStep): Band {
  let b = s.mem.jazz as Band | undefined;
  if (!b) {
    b = {
      chapter: -1, motor: { rate: 4.6, depth: 0.3 }, rideVariant: 0, bassLast: 38,
      vibes: { last: 72, dir: 1, phraseLeft: 0, restLeft: 2, next: null },
      piano: { last: 70, dir: 1, phraseLeft: 0, restLeft: 2, next: null },
      pianoTied: false, lastComp: -1, accentNext: false, heads: new Map(),
    };
    s.mem.jazz = b;
  }
  if (b.chapter !== s.chapterIndex) {
    b.chapter = s.chapterIndex;
    const r = new SeededRng(`${s.seeds.melody}:jazz:motor:${s.chapterIndex}`);
    b.motor = { rate: r.range(3.6, 5.4), depth: r.range(0.22, 0.36) };
    b.rideVariant = new SeededRng(`${s.seeds.drums}:jazz:ride:${s.chapterIndex}`).int(0, 1);
    b.heads.clear();
  }
  return b;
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
/** Cadence cells: a long note to close a section. */
const CADENCE_CELLS: Array<Array<[number, number]>> = [
  [[0, 2], [2, 2], [4, 10]],
  [[1, 1], [2, 1], [3, 12]],
  [[0, 6], [6, 9]],
  [[0, 1], [1, 1], [2, 1], [3, 11]],
];

interface Phrase { cell: Array<[number, number]>; steps: number[]; anchor: number; }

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
    if (strong) cur = nearestIn(info.targets, cur, HEAD_LO, HEAD_HI);
    cur = clamp(cur, HEAD_LO, HEAD_HI);
    out[b].push({ at: (slot % 8) / 2, dur: len / 2, midi: cur, vel: slot % 2 === 1 ? 0.82 : 0.74 });
  });
}

/** The head for bank A (bank B plays it transposed). */
function composeHead(prog: Progression, seed: string, chapter: number): HeadNote[][] {
  const rng = new SeededRng(`${seed}:jazz:head:${chapter}`);
  const chords = prog.chords;
  const out: HeadNote[][] = chords.map(() => []);
  const anchor = rng.int(70, 77);
  if (isBlues(prog)) {
    // A riff stated three ways: over I, again over IV, then an answer over the ii-V and a closing figure.
    const riff = makePhrase(rng, HEAD_CELLS, anchor);
    const answer = makePhrase(rng, HEAD_CELLS, anchor + rng.int(-2, 3));
    fitPhrase(riff, chords, 0, out);
    if (rng.chance(0.5)) fitPhrase(riff, chords, 2, out);
    fitPhrase(riff, chords, 4, out);
    fitPhrase(answer, chords, 8, out);
    fitPhrase(makePhrase(rng, CADENCE_CELLS, anchor - 2), chords, 10, out);
    return out;
  }
  // AABA: statement, sequence a step higher, variation, cadence; the bridge gets its own idea.
  const a1 = makePhrase(rng, HEAD_CELLS, anchor);
  const a2 = { ...a1, anchor: anchor + rng.pick([2, 3, -2]) };
  const a3 = makePhrase(rng, HEAD_CELLS, anchor + 1);
  const cad = makePhrase(rng, CADENCE_CELLS, anchor - 1);
  const bridge = makePhrase(rng, HEAD_CELLS, anchor + rng.pick([-3, 4]));
  const bridgeCad = makePhrase(rng, CADENCE_CELLS, anchor + 2);
  for (const start of [0, 8, 24]) {
    fitPhrase(a1, chords, start, out);
    fitPhrase(a2, chords, start + 2, out);
    fitPhrase(a3, chords, start + 4, out);
    fitPhrase(cad, chords, start + 6, out);
  }
  fitPhrase(bridge, chords, 16, out);
  fitPhrase({ ...bridge, anchor: bridge.anchor + 2 }, chords, 18, out);
  fitPhrase(makePhrase(rng, HEAD_CELLS, bridge.anchor - 1), chords, 20, out);
  fitPhrase(bridgeCad, chords, 22, out);
  return out;
}

function headFor(s: ComboStep, b: Band): HeadNote[][] {
  const key = `${s.chartBank}`;
  let head = b.heads.get(key);
  if (!head) {
    const base = composeHead(s.progA, s.seeds.melody, s.chapterIndex);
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
      st.next = null;
    }
    const target = st.next !== null && info.scale.concat(info.targets).includes(pc(st.next)) ? st.next : pickTarget(info, st.last);
    st.next = null;
    const lastBeat = st.phraseLeft === 1;
    const arc = (target - (lo + hi) / 2) / 24;
    const base = 0.6 + 0.22 * I + arc * 0.15;
    if (lastBeat) {
      // End of a breath: a long chord tone, or a short accented "bop" on the "and".
      if (rng.chance(0.35)) notes.push({ at: beat + 0.5, dur: 0.4, midi: target, vel: base + 0.12 });
      else notes.push({ at: beat, dur: rng.pick([1, 1.5, 2, 2.5]), midi: target, vel: base });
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
    const pPair = 0.3 + 0.5 * I;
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
      const ghost = rng.chance(0.1);
      notes.push({ at: beat, dur: 0.62, midi: target, vel: base });
      notes.push({ at: beat + 0.5, dur: 0.45, midi: clamp(app, lo, hi), vel: (base + 0.06) * (ghost ? 0.6 : 1) });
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
  return notes;
}

/* =========================================================================
 * Walking bass
 * ========================================================================= */

const BASS_LO = 31;
const BASS_HI = 50;

/** One bar of quarter notes (or a two-feel), as [beat, midi, length in beats, velocity]. */
function bassBar(
  rng: SeededRng, b: Band, chord: ChordStep, next: ChordStep, walking: boolean, extraSkip: boolean
): Array<[number, number, number, number]> {
  const notes: Array<[number, number, number, number]> = [];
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
  const i1 = infoOf(c1);
  let last = b.bassLast;
  const r1 = rootNear(c1, last);
  if (!walking) {
    // Two-feel: root on one, the fifth (or the next chord) on three, a swung pickup now and then.
    const third = c2 ? rootNear(c2, r1) : near([i1.tones[2] ?? i1.tones[0]], r1);
    notes.push([0, r1, 1.9, 0.95]);
    notes.push([2, third, rng.chance(0.35) ? 1.4 : 1.9, 0.85]);
    if (notes[1][2] < 1.5) notes.push([3.5, approach(rootNear(next, third), third), 0.4, 0.62]);
    b.bassLast = third;
    return notes;
  }
  notes.push([0, r1, 0.94, 0.95]);
  last = r1;
  const nextRoot = rootNear(next, last);
  if (c2) {
    const r2 = rootNear(c2, last);
    const mid = rng.chance(0.55) ? approach(r2, last) : near(i1.tones.slice(1), last, r2 > last ? 1 : -1);
    notes.push([1, mid, 0.94, 0.86]);
    notes.push([2, r2, 0.94, 0.92]);
    notes.push([3, approach(rootNear(next, r2), r2), 0.94, 0.86]);
    b.bassLast = notes[3][1];
  } else {
    // Walk up or down through the chord, then approach the next root.
    const dir = last > 42 ? -1 : last < 36 ? 1 : nextRoot >= last ? 1 : -1;
    const n2 = rng.chance(0.3) ? near(i1.scale, last + dir * 2, dir) : near(i1.tones.slice(1), last, dir);
    const n3 = near(rng.chance(0.65) ? i1.tones : i1.scale, n2, dir);
    const target = rootNear(next, n3);
    let n4 = approach(target, n3);
    if (n4 === n3) n4 = target + 1;
    notes.push([1, n2, 0.94, 0.84]);
    notes.push([2, n3, 0.94, 0.9]);
    notes.push([3, n4, 0.94, 0.86]);
    b.bassLast = n4;
  }
  if (extraSkip && rng.chance(0.3)) {
    // A skip: a ghosted triplet note just before a beat, the way the right hand "drops" the string.
    const beat = rng.pick([1, 3]);
    const target = notes.find((n) => n[0] === beat);
    if (target) notes.push([beat - 1 / 3, target[1], 0.3, 0.45]);
  }
  return notes;
}

/* =========================================================================
 * Piano comping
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

/* =========================================================================
 * Drums: triplet cells for the drummer's fours
 * ========================================================================= */

/** Three triplet partials per beat. S snare, s ghost, H/L toms, K bass drum, C ride accent. */
const SOLO_CELLS = ['S..', 'S.s', 's.S', 'SsS', 'K.S', 'S.H', 'H.L', 'L..', '.sS', 'S.K', 'HHL', 'sss', 'K..', 'C..'];
const SOLO_BUILD = ['SsS', 'HHL', 'SSS', 'S.L', 'sSS', 'LLK'];

/* =========================================================================
 * The bar
 * ========================================================================= */

/** The station's hook (StyleSpec.combo). Plans and schedules a whole bar on its downbeat. */
export function jazzStep(s: ComboStep): void {
  if (s.step !== 0) return;
  const b = band(s);
  const { ctx, mix, buffers, cfg, I } = s;
  const beat = s.six * 4;
  const sw = swingFraction(cfg.bpm);
  const t0 = s.time;
  const at = (beats: number): number => {
    const whole = Math.floor(beats + 1e-6);
    const frac = beats - whole;
    // Half-beat positions are the swung "and"; triplet and other positions are taken literally.
    const f = Math.abs(frac - 0.5) < 1e-6 ? sw : frac;
    return t0 + beat * (whole + f);
  };
  const chordAt = (bt: number): ChordStep => (bt >= 4 ? s.nextChord : bt >= 2 && s.chord.half ? s.chord.half : s.chord);
  const infoAt = (bt: number): JazzChordInfo => infoOf(chordAt(bt));

  const bars = s.phraseBars;
  const blues = bars === 12;
  const barInChorus = s.barInPhrase;
  const choruses = Math.max(1, Math.round(s.sectionBars / bars));
  const chorus = Math.floor(s.barInSection / bars);
  const sec = s.section;
  const quiet = sec === 'intro' || sec === 'breakdown' || sec === 'outro';
  const auto = cfg.drumPattern === 'auto';
  const lastBarOfSection = s.barInSection === s.sectionBars - 1;
  const ending = sec === 'outro' && lastBarOfSection;
  const phraseEnd = blues ? barInChorus % 4 === 3 : barInChorus % 8 === 7;

  let lead: 'head' | 'solo' | 'trade' | 'comp' =
    sec === 'intro' || sec === 'grooveA' || sec === 'outro' ? 'head'
      : sec === 'breakdown' ? 'comp'
        : sec === 'peak2' ? (choruses >= 2 && chorus === choruses - 1 ? 'head' : 'trade')
          : 'solo';
  if (lead === 'trade' && (!auto || s.tier === 0)) lead = 'solo';
  // A 32-bar tune is not stated twice by the same voice: the piano plays the first chorus of the
  // head (in two, over its own left hand), and the vibraphone takes the tune when the band starts walking.
  const pianoHead = sec === 'intro' && !blues;
  const drumBreak = lead === 'trade' && Math.floor(barInChorus / 4) % 2 === 1;

  const rng = (part: string): SeededRng => new SeededRng(`${part}:jazz:${s.chapterIndex}:${s.absBar}`);
  const rD = rng(s.seeds.drums);
  const rB = rng(`${s.seeds.chords}:bass`);
  const rC = rng(`${s.seeds.chords}:comp`);
  const rM = rng(s.seeds.melody);
  const human = (ms: number): number => (Math.random() - 0.5) * ms * 0.002;

  /* ---------------- Ending: one held chord ---------------- */
  if (ending) {
    const key = s.progA.rootKey;
    const minorTune = infoOf(s.progA.chords[0]).quality.startsWith('m');
    const shape = minorTune ? [3, 7, 9, 14] : [4, 7, 9, 14];
    let bottom = 48 + ((key + shape[0]) % 12);
    if (bottom < 52) bottom += 12;
    const voicing = shape.map((iv) => bottom + iv - shape[0]);
    if (I.chords > 0.02) voicing.forEach((n, i) => playKeys(ctx, mix.chords, n, t0 + 0.01 + i * 0.012, beat * 3.6, 0.5, (n - 62) * 0.02));
    if (I.bass > 0.02) {
      let root = 36 + key;
      if (root > 43) root -= 12;
      playBass(ctx, mix.bass, root, t0, beat * 3.8, 0.9);
    }
    if (I.melody > 0.02) {
      const top = voicing.map((n) => n + 12);
      top.forEach((n, i) => playVibe(ctx, mix.melody, n, t0 + i * beat / 6, beat * 3.6 - i * beat / 6, 0.55 - i * 0.04, (i - 1.5) * 0.15, b.motor, 0.4));
    }
    if (auto && s.tier > 0) {
      ride(ctx, mix.drums, t0, 0.7, b.rideVariant, 1);
      kick(ctx, mix.drums, t0, 0.3);
    }
    b.pianoTied = false;
    return;
  }

  /* ---------------- Drums ---------------- */
  if (auto && s.tier > 0) {
    const out = mix.drums;
    const dyn = (0.86 + I.drums * 0.14) * (0.94 + Math.random() * 0.12);
    const tier = s.tier;
    const brushes = quiet || I.drums < 0.45;
    const fill = !drumBreak && tier >= 2 && (lastBarOfSection ? !quiet : phraseEnd && rD.chance(0.5));
    if (drumBreak) {
      // Trading fours: four bars of drums alone, built from triplet cells, rising to the band's return.
      const barOf4 = barInChorus % 4;
      for (let bt = 0; bt < 4; bt++) {
        const cell = barOf4 === 3 && bt >= 2 ? rD.pick(SOLO_BUILD) : barOf4 === 0 && bt === 0 ? rD.pick(['C..', 'K.S', 'S..']) : rD.pick(SOLO_CELLS);
        const lift = 0.78 + barOf4 * 0.06 + bt * 0.015;
        for (let k = 0; k < 3; k++) {
          const ch = cell[k];
          const tt = at(bt + k / 3) + human(6);
          const v = lift * dyn;
          if (ch === 'S') snare(ctx, out, mix.wet.drums, buffers, tt, 0.62 * v);
          else if (ch === 's') snare(ctx, out, mix.wet.drums, buffers, tt, 0.24 * v);
          else if (ch === 'H') tom(ctx, out, tt, 0.62 * v, true);
          else if (ch === 'L') tom(ctx, out, tt, 0.62 * v, false);
          else if (ch === 'K') kick(ctx, out, tt, 0.34 * v);
          else if (ch === 'C') ride(ctx, out, tt, 0.62 * v, b.rideVariant, 1);
        }
        if (bt % 2 === 1) hatFoot(ctx, out, buffers, at(bt), 0.4 * dyn);
      }
      b.accentNext = barOf4 === 3;
    } else if (brushes) {
      // Brushes: the left hand stirs a circle each beat, the right taps the ride pattern on the head.
      for (let bt = 0; bt < 4; bt++) {
        brushSweep(ctx, out, buffers, at(bt), beat * 0.98, 0.3 * dyn, bt % 2 ? 0.12 : -0.12);
        brushTap(ctx, out, buffers, at(bt) + human(5), (bt % 2 ? 0.4 : 0.2) * dyn);
        if (bt % 2 === 1) {
          if (rD.chance(0.85)) brushTap(ctx, out, buffers, at(bt + 0.5) + human(5), 0.24 * dyn);
          hatFoot(ctx, out, buffers, at(bt), 0.3 * dyn);
        }
      }
      if (phraseEnd && rD.chance(0.5)) {
        brushTap(ctx, out, buffers, at(3 + 1 / 3), 0.28 * dyn);
        brushTap(ctx, out, buffers, at(3 + 2 / 3), 0.34 * dyn);
      }
    } else {
      // Sticks: the ride's spang-a-lang, hi-hat foot on 2 and 4, a feathered bass drum, comping drops.
      const accent = b.accentNext || (s.barInSection === 0 && (sec === 'peak' || sec === 'peak2' || sec === 'build') && tier >= 3);
      b.accentNext = false;
      const rideBase = tier >= 4 ? 0.8 : tier >= 3 ? 0.72 : 0.62;
      for (let bt = 0; bt < 4; bt++) {
        if (fill && bt === 3) continue;
        const v = (bt % 2 ? 0.95 : 0.8) * rideBase * dyn * (accent && bt === 0 ? 1.25 : 1);
        ride(ctx, out, at(bt) - 0.003 + human(4), v, b.rideVariant, accent && bt === 0 ? 1 : 0);
        const skip = bt % 2 === 1 ? rD.chance(0.9) : rD.chance(0.05);
        if (skip && !(fill && bt === 2)) ride(ctx, out, at(bt + 0.5) - 0.003 + human(4), 0.62 * rideBase * dyn, b.rideVariant);
        if (bt % 2 === 1) hatFoot(ctx, out, buffers, at(bt) + human(3), 0.46 * dyn);
        kick(ctx, out, at(bt) + human(4), 0.045 * dyn);
      }
      if (accent) kick(ctx, out, at(0), 0.24 * dyn);
      const drops = tier >= 4 ? 2 + (rD.chance(0.4) ? 1 : 0) : tier >= 3 ? 1 + (rD.chance(0.4) ? 1 : 0) : rD.chance(0.35) ? 1 : 0;
      for (let k = 0; k < drops; k++) {
        const pos = rD.weighted([1.5, 3.5, 2, 0.5, 2.5, 1 + 2 / 3, 3 + 1 / 3], [3, 3, 1.5, 1.5, 2, 1, 1]);
        if (fill && pos >= 3) continue;
        snare(ctx, out, mix.wet.drums, buffers, at(pos) + human(5), (0.2 + rD.next() * 0.16) * dyn);
        if (rD.chance(0.2)) snare(ctx, out, mix.wet.drums, buffers, at(pos + 0.5 > 3.9 ? pos : Math.floor(pos) + 1), 0.18 * dyn);
      }
      if (tier >= 3 && rD.chance(0.12) && !fill) kick(ctx, out, at(3.5), 0.2 * dyn);
      if (fill) {
        // A triplet on beat four into the next phrase, snare or snare-to-toms.
        const toms = rD.chance(0.4);
        const lv = [0.28, 0.36, 0.44];
        for (let k = 0; k < 3; k++) {
          const tt = at(3 + k / 3) + human(4);
          if (toms && k > 0) tom(ctx, out, tt, lv[k] * dyn, k === 1);
          else snare(ctx, out, mix.wet.drums, buffers, tt, lv[k] * dyn);
        }
        b.accentNext = true;
      }
    }
  }

  /* ---------------- Bass ---------------- */
  const introWait = sec === 'intro' && chorus === 0 && barInChorus < (blues ? 4 : 8);
  if (I.bass > 0.02 && !drumBreak && !introWait) {
    const walking = !quiet && I.bass >= 0.25;
    const notes = bassBar(rB, b, s.chord, s.nextChord, walking, s.tier >= 3);
    const vel = 0.78 + I.bass * 0.22;
    for (const [bt, midi, len, v] of notes) {
      playBass(ctx, mix.bass, midi, at(bt) + human(4), len * beat, v * vel);
    }
  } else if (drumBreak) {
    b.bassLast = clamp(b.bassLast, BASS_LO, BASS_HI);
  }

  /* ---------------- Piano ---------------- */
  if (I.chords > 0.02 && !drumBreak) {
    const out = mix.chords;
    const soloing = lead === 'comp';
    const ic = soloing || pianoHead ? Math.min(I.chords, 0.35) : I.chords;
    const bank = ic < 0.42 ? COMP_SPARSE : ic < 0.72 || rC.chance(0.5) ? COMP_MED : COMP_BUSY;
    let idx = rC.int(0, bank.length - 1);
    if (idx === b.lastComp && rC.chance(0.7)) idx = (idx + 1) % bank.length;
    b.lastComp = idx;
    let comp: Comp = bank[idx].map(([sl, d]) => [sl, d] as [number, number]);
    if (b.pianoTied) comp = comp.filter(([sl]) => sl > 1);
    // A bar with two chords needs a hit on (or pushing) the second one.
    if (s.chord.half && !comp.some(([sl]) => sl >= 3 && sl <= 6)) comp.push([4, 0.6]);
    const tiedOver = comp.some(([, d]) => d < 0);
    const vel0 = (0.4 + 0.22 * ic) * (lead === 'solo' || lead === 'trade' ? 0.9 : 1);
    for (const [slot, len] of comp) {
      const anticip = len < 0 || (slot === 3 && !!s.chord.half);
      const chord = len < 0 ? s.nextChord : anticip ? (s.chord.half as ChordStep) : chordAt(Math.floor(slot / 2));
      const voicing = ic < 0.3 || pianoHead ? chord.voicing.slice(0, 3) : chord.voicing;
      const dur = (len < 0 ? 1.1 : len) * beat;
      const tt = at(slot / 2) + 0.008 + human(6);
      const v = (vel0 + (slot % 2 ? 0.05 : 0)) * (0.92 + rC.next() * 0.16);
      voicing.forEach((n, i) => playKeys(ctx, out, n, tt + i * 0.005, dur, v, (n - 60) * 0.025 - 0.1));
    }
    b.pianoTied = tiedOver;

    if (soloing) {
      // The piano's solo: a right-hand line over its own sparse left hand.
      const line = improviseBar(rM, b.piano, infoAt, I.chords * 0.85, 62, 82);
      for (const n of line) playKeys(ctx, out, n.midi, at(n.at) + 0.006 + human(5), n.dur * beat * 0.95, clamp(n.vel * 0.95, 0.3, 0.95), 0.12);
    } else if (pianoHead) {
      // The tune in the right hand, a little behind the beat, the way a pianist sings it.
      for (const n of headFor(s, b)[barInChorus] ?? []) {
        playKeys(ctx, out, n.midi, at(n.at) + 0.012 + human(6), n.dur * beat * 0.95, clamp(n.vel * 0.9, 0.3, 0.9), 0.12);
      }
    }
  } else {
    b.pianoTied = false;
  }

  /* ---------------- Vibraphone ---------------- */
  if (I.melody > 0.02 && !drumBreak) {
    const out = mix.melody;
    const lvl = 0.72 + 0.28 * I.melody;
    const pan = 0.18;
    if (pianoHead) {
      // The vibraphone waits for the walking chorus; it only answers the piano's last A with soft chords.
      if (barInChorus >= 24 && barInChorus % 2 === 0) {
        const notes = s.chord.voicing.map((n) => (n < 62 ? n + 12 : n)).sort((x, y) => x - y).slice(-3);
        notes.forEach((n, i) => playVibe(ctx, out, n, at(0) + 0.012 + i * 0.02, beat * 3.4, 0.3 * lvl, pan + (i - 1) * 0.12, b.motor, 0.3));
      }
    } else if (lead === 'head') {
      const head = headFor(s, b)[barInChorus] ?? [];
      const soft = sec === 'outro' ? 0.85 : 1;
      head.forEach((n, i) => {
        const ring = i === head.length - 1 || n.dur >= 1.5 ? 0.35 : 0.1;
        playVibe(ctx, out, n.midi, at(n.at) + human(5), n.dur * beat, clamp(n.vel * lvl * soft, 0.2, 1), pan, b.motor, ring);
        if (I.vocals > 0.02) {
          playVocalChop(ctx, mix.vocals, s.bank, buffers, n.midi - 12, at(n.at) + 0.02, Math.max(0.18, n.dur * beat * 0.92), clamp(n.vel * (0.5 + 0.4 * I.vocals), 0.2, 0.9), {
            from: 'oo', to: n.dur >= 1 ? 'oh' : 'oo', stutter: 1, scoop: 0.12, pan: -0.2,
          });
        }
      });
    } else if (lead === 'comp') {
      // Four mallets, softly, behind the piano solo.
      if (barInChorus % 2 === 0 || s.chord.half) {
        const chord = s.chord.half && barInChorus % 2 === 1 ? s.chord.half : s.chord;
        const start = s.chord.half && barInChorus % 2 === 1 ? 2 : 0;
        const notes = chord.voicing.map((n) => (n < 60 ? n + 12 : n)).sort((x, y) => x - y).slice(-3);
        notes.forEach((n, i) => playVibe(ctx, out, n, at(start) + 0.012 + i * 0.018, beat * (start ? 1.8 : 3.4), 0.36 * lvl, pan + (i - 1) * 0.12, b.motor, 0.3));
      }
    } else {
      const intensity = lead === 'trade' ? Math.min(1, I.melody + 0.15) : I.melody;
      const line = improviseBar(rM, b.vibes, infoAt, intensity, 60, 86);
      for (const n of line) {
        playVibe(ctx, out, n.midi, at(n.at) + human(5), n.dur * beat, clamp(n.vel * lvl, 0.2, 1), pan, b.motor, n.dur >= 1 ? 0.3 : 0.06);
      }
    }
  } else if (drumBreak) {
    // While the drums play, the soloist breathes and picks up where the line can restart.
    b.vibes.phraseLeft = 0;
    b.vibes.restLeft = 0;
  }
}
