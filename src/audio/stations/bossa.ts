import { addMode, filterInPlace, noiseGen, playNylonString } from '../acoustic';
import type { Intensities } from '../arrangement';
import type { Mix } from '../effects';
import type { NoiseBuffers } from '../instruments';
import type { DipLoFiConfig } from '../../state';
import type { SectionType } from '../arrangement';
import type { ChordStep } from '../theory';
import { bodyIR, convolver } from '../roomIR';
import type { Tone } from '../styles';

/**
 * Bossa Nova station voices (procedural, no samples).
 *
 * Grid convention: the app's 16-step bar is counted here as sixteen EIGHTH notes, i.e. two bars of
 * bossa in cut time. At the station's 60-82 "BPM" that is the genre's usual 120-164 feel, and the
 * step pairs below are beats of that feel. Everything time-critical lives here so the shared drum
 * grid only has to carry the soft kick ("surdo" figure).
 *
 *  - Guitar: thumb on 1 and 3 of each feel bar (root / fifth, alternating), fingers pinch a rootless
 *    close voicing on a syncopated figure; a figure whose last pluck falls on the final eighths of
 *    the bar anticipates the next chord, as players do. A bar may hold two chords (a ii-V, one feel
 *    bar each, ChordStep.half). The nylon strings are dry, the thumb darker and rounder than the
 *    fingers, and all of them go through one nylon guitar body (V4-21).
 *  - Percussion: tier 1 is the guitar and a soft cross-stick on the bossa timeline; from tier 2 a
 *    gentle shaker and a brush stroking eighths on the snare head, leaning into 2 & 4; from tier 3
 *    the shaker in sixteenths with its accent on the "and" and a hi-hat foot on 2 & 4.
 */

/** What the sequencer hands a station's per-step hook. */
export interface StationStep {
  ctx: BaseAudioContext;
  mix: Mix;
  buffers: NoiseBuffers;
  cfg: DipLoFiConfig;
  time: number;
  six: number;
  step: number;
  absBar: number;
  chapterIndex: number;
  variant: number;
  /** The chords' own bar variant (the guitar's finger figures follow it, not the Beat). */
  chordVariant?: number;
  I: Intensities;
  tier: number;
  chord: ChordStep;
  nextChord: ChordStep;
  section: SectionType;
  barInSection: number;
  tone: (tone: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan?: number, damp?: boolean) => void;
  /** v6 (the new stations read these): where the bar sits against its chord and phrase, and the codes it is composed from. */
  isChordStart?: boolean;
  chordBarsLeft?: number;
  barInPhrase?: number;
  phraseBars?: number;
  sectionBars?: number;
  seeds?: { chords: string; drums: string; melody: string };
  key?: number;
  scale?: number[];
}

/* ---------------------------------------------------------------------------
 * Guitar: thumb + fingers
 * ------------------------------------------------------------------------- */

/** Finger figures over two feel bars (16 eighths), x = pluck, o = softer pluck (V4-23). The last is the busy peak figure. */
const FINGERS: string[] = [
  'x..x..x...x..x..', // on the timeline, last pluck pushes the next chord
  'x.x..x...x.x..x.', // one, two, and-of-three / and-of-one, and-of-two, four
  '..x..x.x..x..x..', // off the thumb entirely, floating
  '.x..x..x.x..x...', // the batida's off-beats, leaning into each beat
  'x..x...x..x..x..', // the timeline with a held breath in the middle
  'x...x.x...x...x.', // sparer, on the and-of-two
  '.x.x..x..x.x..x.', // a little conversation of pinches
  'x..x..x..x..x.x.', // three-three-three, then home
  'x.x...x.x.x...x.', // pairs, and a push into the next bar
  'x.o..x.o.x.o..x.', // busier peak figure
];
/** Sparse figures for intros, breakdowns and outros. */
const FINGERS_SPARSE: string[] = ['x.....x.........', '..x.......x..x..', 'x.......x.....x.'];

/**
 * Which finger figure a bar plays: one per four bars, stepping by one (A1). A step of 1 shares no
 * factor with any bank size, so a section reaches every figure of its bank (the busy figure only
 * when busy).
 */
export function bossaFigure(barInSection: number, chapterIndex: number, variant: number, quiet: boolean, busy: boolean): number {
  const bank = quiet ? FINGERS_SPARSE : FINGERS;
  const n = busy ? bank.length : bank.length - (quiet ? 0 : 1);
  return (Math.floor(barInSection / 4) + chapterIndex + variant) % n;
}

const fold = (m: number, lo: number, hi: number): number => {
  let n = m;
  while (n < lo) n += 12;
  while (n > hi) n -= 12;
  return n;
};

/** Rootless close voicing in the guitar's middle strings (G3..C5), three or four notes. */
function fingerVoicing(chord: ChordStep, four: boolean): number[] {
  let notes = chord.voicing.filter((n) => chord.voicing.length < 4 || ((n % 12) + 12) % 12 !== chord.rootPc);
  notes = Array.from(new Set(notes.map((n) => fold(n, 55, 72)))).sort((a, b) => a - b);
  return notes.slice(-(four ? 4 : 3));
}

function thumbNote(chord: ChordStep, fifth: boolean): number {
  const root = fold(chord.rootMidi, 40, 51);
  if (!fifth) return root;
  const hasFlat5 = chord.pcs.includes((chord.rootPc + 6) % 12) && !chord.pcs.includes((chord.rootPc + 7) % 12);
  const up = root + (hasFlat5 ? 6 : 7);
  return up > 52 ? up - 12 : up;
}

/** The chord at an eighth of the bar: the bar's second chord from the middle on, if it has one. */
const chordAt = (s: StationStep, step: number): ChordStep => (s.chord.half && step >= 8 ? s.chord.half : s.chord);

const NYLON_BUS = new WeakMap<AudioNode, AudioNode>();

/**
 * One classical guitar body for every nylon note (V4-21): the warmer nylon body IR (V4-02), then a
 * little gentle compression. Stable per `out`.
 */
export function nylonBus(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const known = NYLON_BUS.get(out);
  if (known) return known;
  const input = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 10;
  comp.ratio.value = 2;
  comp.attack.value = 0.015;
  comp.release.value = 0.25;
  const makeup = ctx.createGain();
  makeup.gain.value = 1.1;
  input.connect(convolver(ctx, bodyIR(ctx, 'nylon'))).connect(comp).connect(makeup).connect(out);
  NYLON_BUS.set(out, input);
  return input;
}

/** A nylon lead (StyleSpec.station.tone): through the same guitar body, by the fingers. */
export function bossaTone(ctx: BaseAudioContext, tone: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, damp: boolean): boolean {
  if (tone !== 'nylon') return false;
  playNylonString(ctx, nylonBus(ctx, out), midi, time, damp ? dur : 1.4, vel, pan, damp, 'finger');
  return true;
}

function guitar(s: StationStep): void {
  const I = s.I.chords;
  if (I <= 0.02) return;
  const { step, six, mix } = s;
  const gain = 0.66 + I * 0.34;
  const quiet = s.section === 'intro' || s.section === 'outro' || s.section === 'breakdown';
  const compTone: Tone = s.cfg.stationStyle === 'alt' ? 'rhodes' : 'nylon';
  const epComp = compTone === 'rhodes';

  const gtr = epComp ? null : nylonBus(s.ctx, mix.chords);
  // Thumb: half notes of the feel (steps 0, 4, 8, 12), root then fifth (the second chord's from the middle on).
  if (step % 4 === 0 && !(quiet && step % 8 !== 0 && I < 0.5)) {
    const n = thumbNote(chordAt(s, step), step % 8 === 4);
    // With the upright in, the thumb steps back ~3 dB so the two don't stack into one thick low line.
    const under = s.I.bass >= 0.2 ? 0.7 : 1;
    const v = (step === 0 || step === 8 ? 0.78 : 0.66) * gain * under;
    if (gtr) playNylonString(s.ctx, gtr, n, s.time, six * 3.6, v, -0.06, true, 'thumb');
    else s.tone(compTone, mix.chords, n + 12, s.time, six * 3.6, v * 0.72, -0.06, true);
  }

  // Fingers: one figure per four bars, chosen per chapter so a long session drifts between them.
  const bank = quiet ? FINGERS_SPARSE : FINGERS;
  const busy = I > 0.82 && !quiet;
  const fig = bank[bossaFigure(s.barInSection, s.chapterIndex, s.chordVariant ?? s.variant, quiet, busy)];
  const ch = fig[step];
  if (ch === '.' || ch === undefined) return;
  let gap = 1;
  while (step + gap < 16 && fig[step + gap] === '.') gap++;
  // Plucks on the last three eighths push the next chord in early; the eighth before the middle, the bar's second chord.
  const target = step >= 13 ? s.nextChord : chordAt(s, step === 7 ? 8 : step);
  const notes = fingerVoicing(target, I > 0.45);
  const vel = (ch === 'x' ? 0.56 : 0.4) * (step >= 13 ? 1.08 : 1) * gain * (epComp ? 0.88 : 1);
  const dur = Math.min(gap, 3) * six * (epComp ? 1.08 : 0.86);
  const t0 = s.time + 0.004 + Math.random() * 0.006;
  notes.forEach((n, i) => {
    const t = t0 + i * (epComp ? 0.009 : 0.0035);
    const v = (vel * 1.5) / Math.sqrt(notes.length);
    const pan = 0.04 + (n - 62) * 0.008;
    if (gtr) playNylonString(s.ctx, gtr, n, t, dur, v, pan, true, 'finger');
    else s.tone(compTone, mix.chords, n, t, dur, v, pan, false);
  });
}

/* ---------------------------------------------------------------------------
 * Percussion
 * ------------------------------------------------------------------------- */

/** This station's own percussion sounds, rendered once per context (about six seconds of audio in all). */
const PERC = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function percBuf(ctx: BaseAudioContext, key: string, sec: number, fill: (out: Float32Array, sr: number) => void): AudioBuffer {
  let kit = PERC.get(ctx);
  if (!kit) PERC.set(ctx, (kit = new Map()));
  let buf = kit.get(key);
  if (!buf) {
    const len = Math.floor(ctx.sampleRate * sec);
    buf = ctx.createBuffer(1, len, ctx.sampleRate);
    fill(buf.getChannelData(0), ctx.sampleRate);
    kit.set(key, buf);
  }
  return buf;
}

/** Short fades at both ends and a peak of 0.9. */
function finish(out: Float32Array, sr: number, fadeOut: number): void {
  const n = Math.floor(sr * fadeOut);
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;
}

/** How many takes each struck sound has, so no two neighbouring strokes are the same recording. */
const TAKES = 5;
const LAST_TAKE = new WeakMap<BaseAudioContext, Record<string, number>>();

/** A take of `voice` other than the one just played. */
function nextTake(ctx: BaseAudioContext, voice: string): number {
  let last = LAST_TAKE.get(ctx);
  if (!last) LAST_TAKE.set(ctx, (last = {}));
  const prev = last[voice] ?? 0;
  return (last[voice] = (prev + 1 + Math.floor(Math.random() * (TAKES - 1))) % TAKES);
}

/** Plays a buffer once and unplugs its nodes when it ends. */
function strike(ctx: BaseAudioContext, out: AudioNode, buf: AudioBuffer, time: number, gain: number, pan: number, detune = 0.012): void {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 1 + (Math.random() * 2 - 1) * detune;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  src.connect(amp).connect(p).connect(out);
  src.onended = () => {
    src.disconnect();
    amp.disconnect();
    p.disconnect();
  };
  src.start(Math.max(0, time));
}

/** Cross-stick: the stick's shoulder on the rim. A dry wooden "tock" over the damped head and shell. */
function crossStick(ctx: BaseAudioContext, out: AudioNode, time: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const take = nextTake(ctx, 'stick');
  const buf = percBuf(ctx, `stick:${take}`, 0.16, (d, sr) => {
    const rnd = noiseGen(1201 + take * 877);
    const vary = (): number => 1 + rnd() * 0.012;
    // The hand lies on the head, so the drum answers low and short; the stick and rim ring above it.
    addMode(d, sr, 212 * vary(), 0.2, 0.02, 0.2);
    addMode(d, sr, 455 * vary(), 0.52, 0.021, 0.1);
    addMode(d, sr, 870 * vary(), 0.36 + rnd() * 0.05, 0.015, 0.8);
    addMode(d, sr, 1390 * vary(), 0.3 + rnd() * 0.06, 0.011, 1.7);
    addMode(d, sr, 2260 * vary(), 0.13 + rnd() * 0.03, 0.006, 0.4);
    const tick = new Float32Array(Math.floor(sr * 0.02));
    for (let i = 0; i < tick.length; i++) tick[i] = rnd() * Math.min(1, i / (sr * 0.0006)) * Math.exp(-i / (sr * 0.0026));
    filterInPlace(tick, sr, 'bp', 1900, 0.8);
    for (let i = 0; i < tick.length; i++) d[i] += tick[i] * 0.8;
    // Wood on metal, softened: no edge above the "tock".
    filterInPlace(d, sr, 'lp', 5200, 0.6);
    finish(d, sr, 0.03);
  });
  strike(ctx, out, buf, time, 0.92 * level, pan);
}

/**
 * Ganza: a small tube of seeds. The seeds are thrown across the tube and land over some tens of
 * milliseconds, so a stroke gathers, lands and trails off instead of starting like a hi-hat. Each
 * seed is its own tiny click; the push lands tighter and brighter, the pull back is looser.
 */
const GANZA_LAND = 0.026;
function ganza(ctx: BaseAudioContext, out: AudioNode, time: number, level: number, pull: boolean, pan: number): void {
  if (level <= 0.01) return;
  const voice = pull ? 'pull' : 'push';
  const take = nextTake(ctx, voice);
  const buf = percBuf(ctx, `${voice}:${take}`, 0.15, (d, sr) => {
    const rnd = noiseGen((pull ? 4243 : 2657) + take * 619);
    const seeds = pull ? 300 : 380;
    for (let k = 0; k < seeds; k++) {
      // Two uniform draws give a bell of landings round the stroke; a quarter of the seeds roll on after it.
      const spread = (rnd() + rnd()) * (pull ? 0.012 : 0.009);
      const roll = k % 4 === 0 ? Math.abs(rnd()) * 0.05 : 0;
      const at = Math.floor(sr * Math.max(0, GANZA_LAND + spread + roll));
      const size = (0.25 + 0.75 * Math.abs(rnd())) * (roll ? 0.45 : 1);
      addMode(d, sr, (pull ? 4300 : 4900) * Math.pow(1.75, rnd()), size * (rnd() > 0 ? 1 : -1), 0.0009 + 0.0007 * Math.abs(rnd()), 0, at);
    }
    filterInPlace(d, sr, 'hp', 3400, 0.7);
    filterInPlace(d, sr, 'lp', 9000, 0.6);
    finish(d, sr, 0.04);
  });
  // The landing, not the start of the throw, sits on the beat.
  strike(ctx, out, buf, time - GANZA_LAND, 0.24 * level, pan, 0.03);
}

/** Hi-hat closed by the foot: two cymbals meeting, a soft low "chick" with no stick in it. */
function hatFoot(ctx: BaseAudioContext, out: AudioNode, time: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const take = nextTake(ctx, 'foot');
  const buf = percBuf(ctx, `foot:${take}`, 0.14, (d, sr) => {
    const rnd = noiseGen(919 + take * 1033);
    for (let k = 0; k < 22; k++) addMode(d, sr, 3600 * Math.pow(1.9, rnd()), rnd() * 0.06, 0.012 + 0.018 * Math.abs(rnd()), rnd() * 3);
    const chick = new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) chick[i] = rnd() * Math.min(1, i / (sr * 0.005)) * Math.exp(-i / (sr * 0.017));
    filterInPlace(chick, sr, 'bp', 1700, 0.8);
    for (let i = 0; i < d.length; i++) d[i] += chick[i] * 1.1;
    filterInPlace(d, sr, 'lp', 6400, 0.6);
    finish(d, sr, 0.04);
  });
  strike(ctx, out, buf, time, 0.34 * level, pan);
}

/** Wires dragged over a coated snare head: a dense, dark crackle of small scrapes rather than smooth hiss. */
const SWISH_SEC = 3;
function swishBuf(ctx: BaseAudioContext): AudioBuffer {
  return percBuf(ctx, 'swish', SWISH_SEC, (d, sr) => {
    const rnd = noiseGen(7741);
    let press = 0;
    let scrape = 0;
    for (let i = 0; i < d.length; i++) {
      press += 0.0009 * (rnd() - press); // the hand never presses quite evenly
      const density = 0.6 + 2 * Math.abs(press);
      if (Math.abs(rnd()) < 0.09 * density) scrape += rnd() * 1.3;
      scrape *= 0.82;
      d[i] = rnd() * 0.3 * density + scrape;
    }
    filterInPlace(d, sr, 'hp', 620, 0.7);
    filterInPlace(d, sr, 'lp', 4200, 0.6);
    filterInPlace(d, sr, 'peak', 1900, 0.9, 3);
    let sum = 0;
    for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
    const k = 0.22 / Math.sqrt(sum / d.length);
    // The loudest scrapes are rounded off so none jumps out of the texture.
    for (let i = 0; i < d.length; i++) d[i] = 0.6 * Math.tanh((d[i] * k) / 0.6);
  });
}

/**
 * The brush for one half note of the feel (four eighths): it strokes out and back in eighths without
 * leaving the head, so the sound swells and thins but never stops, and it leans into the second beat
 * (2 or 4). Neighbouring half notes overlap by `LAP` and crossfade at the same level.
 */
const BRUSH_LEAN = [0.62, 0.5, 1, 0.56];
const LAP = 0.05;
function brushStrokes(ctx: BaseAudioContext, out: AudioNode, time: number, six: number, level: number): void {
  if (level <= 0.01) return;
  const dur = six * 4 + LAP;
  const n = Math.ceil(dur * 160);
  const env = new Float32Array(n);
  const tone = new Float32Array(n);
  const pan = new Float32Array(n);
  const lean = BRUSH_LEAN.map((v) => v * (0.92 + Math.random() * 0.16));
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * dur;
    const pos = t / six;
    const k = Math.min(3, Math.floor(pos));
    const x = Math.min(1, pos - k);
    const next = k === 3 ? BRUSH_LEAN[0] : lean[k + 1];
    // Quick into the stroke, easing off towards the turn; the floor under it is the brush still touching the head.
    const shape = x < 0.22 ? Math.sin((x / 0.22) * Math.PI * 0.5) : Math.pow(Math.cos(((x - 0.22) / 0.78) * Math.PI * 0.5), 1.2);
    const floor = 0.2 + 0.06 * (lean[k] * (1 - x) + next * x);
    const press = floor + (lean[k] - floor) * shape;
    const outward = k % 2 === 0;
    const lap = Math.min(1, t / LAP, Math.max(0, dur - t) / LAP);
    env[i] = level * press * Math.sin(lap * Math.PI * 0.5);
    tone[i] = (outward ? 2300 : 1800) + 1700 * press;
    pan[i] = -0.1 + 0.14 * (outward ? -Math.cos(Math.PI * x) : Math.cos(Math.PI * x));
  }
  const src = ctx.createBufferSource();
  src.buffer = swishBuf(ctx);
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.setValueCurveAtTime(tone, time, dur);
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueCurveAtTime(env, time, dur);
  const p = ctx.createStereoPanner();
  p.pan.setValueCurveAtTime(pan, time, dur);
  src.connect(lp).connect(amp).connect(p).connect(out);
  src.onended = () => {
    src.disconnect();
    lp.disconnect();
    amp.disconnect();
    p.disconnect();
  };
  src.start(time, Math.random() * SWISH_SEC);
  src.stop(time + dur);
}

/** Bossa timeline (3-2) for the cross-stick; at peaks every other bar ends with a pickup (and-of-3, ghost on 4) into the next. */
const CLAVE = ['x..x..x...x..x..', 'x..x..x...x..x..'];
const CLAVE_PEAK = ['x..x..x...x..x..', 'x..x..x...x.x..o'];
/** Shaker accents per beat of the feel: four sixteenths, the "and" leaning, the ones between barely touched. */
const SHAKE = [0.5, 0.17, 0.68, 0.24];
/** The shaker breathes over a half note of the feel instead of repeating one beat. */
const SHAKE_BEAT = [0.9, 1.06];

function percussion(s: StationStep): void {
  const { ctx, mix, step, six, time, tier } = s;
  if (tier === 0 || s.cfg.drumPattern !== 'auto') return;
  const out = mix.drums;
  const dyn = (0.84 + s.I.drums * 0.16) * (0.93 + Math.random() * 0.14);
  const peak = s.section === 'peak' || s.section === 'peak2';

  // Tier 1 is the guitar and a soft cross-stick (V4-21); the brush and a gentle shaker come in at tier 2.
  if (tier >= 2) {
    if (step % 4 === 0) brushStrokes(ctx, out, time, six, (tier === 2 ? 0.105 : 0.095) * dyn);
    // Shaker: eighths, softly, at tier 2; sixteenths of the feel from tier 3.
    const sub = tier >= 3 ? 2 : 1;
    for (let k = 0; k < sub; k++) {
      const idx = (step % 2) * 2 + k;
      const v = SHAKE[idx] * SHAKE_BEAT[(step >> 1) % 2] * (tier === 2 ? 0.52 : 0.6) * dyn;
      // In eighths the hand pushes on the beat and pulls on the "and"; in sixteenths it goes twice as fast.
      const pull = sub === 2 ? k === 1 : step % 2 === 1;
      ganza(ctx, out, time + (k * six) / 2 + Math.random() * 0.005, v, pull, 0.32);
    }
  }

  // Cross-stick on the timeline, from tier 1.
  const lanes = peak ? CLAVE_PEAK : CLAVE;
  const ch = lanes[(s.absBar + s.variant) % 2][step];
  if (ch !== '.') crossStick(ctx, out, time + Math.random() * 0.004, (ch === 'x' ? 0.62 : 0.36) * (tier === 1 ? 0.75 : 0.85) * dyn, -0.2);

  // Hi-hat foot on 2 and 4 of the feel: barely there once the groove is in, fuller with the whole band.
  if (tier >= 3 && step % 4 === 2) hatFoot(ctx, out, time, (tier >= 4 ? 0.26 : 0.18) * dyn, 0.18);
}

/** The station's per-step hook (wired up through StyleSpec.stepHook). */
export function bossaStep(s: StationStep): void {
  percussion(s);
  guitar(s);
}
