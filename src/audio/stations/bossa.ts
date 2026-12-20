import { playNylonString } from '../acoustic';
import type { Intensities } from '../arrangement';
import type { Mix } from '../effects';
import { playHat, type NoiseBuffers } from '../instruments';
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
 *    gentle shaker and a brush circling on the snare head (one sweep per half note); from tier 3 the
 *    shaker in sixteenths with its accent on the "and" and a hi-hat foot on 2 & 4.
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

function kRate(f: BiquadFilterNode): BiquadFilterNode {
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate fallback */
  }
  return f;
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

/** Unplugs a note's node chain once its last source has ended. */
function sinkFor(ctx: BaseAudioContext, out: AudioNode, pan: number): { to: AudioNode; done: (n: AudioScheduledSourceNode) => void } {
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(out);
  const nodes: AudioNode[] = [p];
  let pending = 0;
  return {
    to: p,
    done: (n) => {
      pending++;
      n.onended = () => {
        if (--pending > 0) return;
        for (const x of nodes) x.disconnect();
      };
    },
  };
}

/** Cross-stick: stick shoulder on the rim, a dry wooden "tock" with a short snare-shell ring. */
function crossStick(ctx: BaseAudioContext, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const sink = sinkFor(ctx, out, pan);
  const click = ctx.createBufferSource();
  click.buffer = buffers.white;
  const bp = kRate(ctx.createBiquadFilter());
  bp.type = 'bandpass';
  bp.frequency.value = 2300;
  bp.Q.value = 1.4;
  const ca = ctx.createGain();
  ca.gain.setValueAtTime(0.0001, time);
  ca.gain.linearRampToValueAtTime(0.9 * level, time + 0.0015);
  ca.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);
  click.connect(bp).connect(ca).connect(sink.to);
  click.start(time, Math.random() * 1.5);
  click.stop(time + 0.04);
  sink.done(click);
  // Two shell modes, slightly inharmonic, falling a hair in pitch as the stick lifts.
  for (const [f, amt, dec] of [[480, 0.55, 0.075], [1270, 0.3, 0.04]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.04, time);
    o.frequency.exponentialRampToValueAtTime(f, time + 0.02);
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, time);
    a.gain.linearRampToValueAtTime(amt * level, time + 0.001);
    a.gain.exponentialRampToValueAtTime(0.0001, time + dec);
    o.connect(a).connect(sink.to);
    o.start(time);
    o.stop(time + dec + 0.02);
    sink.done(o);
  }
}

/** Brush circling on the snare head: a soft swell of filtered noise with a tiny drag at the turn. */
function brushSweep(ctx: BaseAudioContext, out: AudioNode, buffers: NoiseBuffers, time: number, dur: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const sink = sinkFor(ctx, out, pan);
  const src = ctx.createBufferSource();
  src.buffer = buffers.pink;
  const hp = kRate(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  const bp = kRate(ctx.createBiquadFilter());
  bp.type = 'bandpass';
  bp.Q.value = 0.7;
  bp.frequency.setValueAtTime(3200, time);
  bp.frequency.linearRampToValueAtTime(5200, time + dur * 0.55);
  bp.frequency.linearRampToValueAtTime(3600, time + dur);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, time);
  a.gain.linearRampToValueAtTime(0.55 * level, time + dur * 0.12);
  a.gain.linearRampToValueAtTime(0.8 * level, time + dur * 0.55);
  a.gain.linearRampToValueAtTime(0.0001, time + dur);
  src.connect(hp).connect(bp).connect(a).connect(sink.to);
  src.start(time, Math.random() * 3);
  src.stop(time + dur + 0.02);
  sink.done(src);
}

/** Bossa timeline (3-2) for the cross-stick; at peaks every other bar ends with a pickup (and-of-3, ghost on 4) into the next. */
const CLAVE = ['x..x..x...x..x..', 'x..x..x...x..x..'];
const CLAVE_PEAK = ['x..x..x...x..x..', 'x..x..x...x.x..o'];
/** Shaker accents per beat of the feel: four sixteenths, the "and" leaning. */
const SHAKE = [0.42, 0.2, 0.62, 0.3];

function percussion(s: StationStep): void {
  const { ctx, mix, buffers, step, six, time, tier } = s;
  if (tier === 0 || s.cfg.drumPattern !== 'auto') return;
  const out = mix.drums;
  const dyn = (0.84 + s.I.drums * 0.16) * (0.93 + Math.random() * 0.14);
  const peak = s.section === 'peak' || s.section === 'peak2';

  // Tier 1 is the guitar and a soft cross-stick (V4-21); the brushes and a gentle shaker come in at tier 2.
  if (tier >= 2) {
    // Brush sweep, one circle per half note of the feel (4 eighths), alternating direction.
    // (M1: with the whole band in, the brushes, shaker and hat stay about where they sat before v4, under the guitar.)
    if (step % 4 === 0) brushSweep(ctx, out, buffers, time, six * 4.05, (tier === 2 ? 0.26 : 0.24) * dyn, step % 8 === 0 ? -0.18 : 0.08);
    // Shaker: eighths, softly, at tier 2; sixteenths of the feel from tier 3.
    const sub = tier >= 3 ? 2 : 1;
    for (let k = 0; k < sub; k++) {
      const idx = (step % 2) * 2 + (sub === 2 ? k : 0);
      const v = SHAKE[idx] * (tier === 2 ? 0.52 : 0.62) * dyn;
      playHat(ctx, out, buffers, time + (k * six) / 2 + Math.random() * 0.004, v, 'shaker', 0.32);
    }
  }

  // Cross-stick on the timeline, from tier 1.
  const lanes = peak ? CLAVE_PEAK : CLAVE;
  const ch = lanes[(s.absBar + s.variant) % 2][step];
  if (ch !== '.') crossStick(ctx, out, buffers, time + Math.random() * 0.004, (ch === 'x' ? 0.62 : 0.4) * (tier === 1 ? 0.75 : 0.85) * dyn, -0.2);

  // Hi-hat foot on 2 and 4 of the feel: barely there once the groove is in, fuller with the whole band.
  if (tier >= 3 && step % 4 === 2) playHat(ctx, out, buffers, time, (tier >= 4 ? 0.22 : 0.14) * dyn, 'closed', 0.18);
}

/** The station's per-step hook (wired up through StyleSpec.stepHook). */
export function bossaStep(s: StationStep): void {
  percussion(s);
  guitar(s);
}
