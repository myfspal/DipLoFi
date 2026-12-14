import { playGrand, type GrandKey } from '../grandPiano';
import type { SectionType } from '../arrangement';
import type { Mix } from '../effects';
import { playHat } from '../instruments';
import type { ChopOptions, NoiseBuffers, SampleBank, Vowel } from '../instruments';
import { foldInto } from '../theory';
import type { ChordStep } from '../theory';

/**
 * Stutter Electronic: the future-bass / chillstep side of the house.
 *
 * What makes it this station rather than a generic pop beat:
 *  - half-time at 136–164 BPM: kick on the one, one big layered snare + clap on beat three;
 *  - a supersaw chord stack (two detuned ensembles per note, split hard left/right, octave sparkle)
 *    with a pitch envelope scooping into each hit, a quarter-note volume pump and, on the drop,
 *    a triplet volume wobble;
 *  - pitched-up, formant-shifted vocal chops that stutter and accelerate;
 *  - builds that roll a rising snare from quarters to 32nds, then a beat of silence and a shouted
 *    chop before the drop lands.
 * Everything is synthesized here; no samples.
 */

type Ctx = BaseAudioContext;

/** Minimal note lifetime: unplugs the note's nodes once its last source has ended. */
class Note {
  private pending = 0;
  private readonly sinks: AudioNode[] = [];
  constructor(readonly ctx: Ctx) {}
  sink<T extends AudioNode>(n: T): T {
    this.sinks.push(n);
    return n;
  }
  src<T extends AudioScheduledSourceNode>(n: T): T {
    this.pending++;
    n.onended = () => {
      if (--this.pending > 0) return;
      for (const s of this.sinks) s.disconnect();
      this.sinks.length = 0;
    };
    return n;
  }
}

function filt(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate fallback */
  }
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/* -------------------------------------------------------------------------
 * Supersaw chord stack
 * ----------------------------------------------------------------------- */

interface SawOpts {
  bright: number;      // 0..1
  /** Pitch scoop into the hit, in semitones below (0 = none). */
  bend: number;
  /** Seconds per wobble cycle (0 = none) and depth 0..1. */
  wobble: number;
  wobbleDepth: number;
  /** Seconds per pump cycle (a beat); 0 = none. First dip lands `pumpAt` s after the hit. */
  pump: number;
  pumpAt?: number;
  /** Chop gate: fraction of `dur` held before a hard release (0 = soft release at `dur`). */
  gate?: number;
  /** Filter pluck: 0 = held open, 1 = closes quickly like a stab. */
  pluck: number;
  octave: boolean;
  /** Pad use: slow attack and release (s). */
  attack?: number;
  release?: number;
}

export function playSupersaw(
  ctx: Ctx, out: AudioNode, bank: SampleBank, notes: number[], time: number, dur: number, vel: number, o: SawOpts
): void {
  const n = new Note(ctx);
  const stop = time + dur + 0.25 + 5 * (o.release ?? 0);
  const top = 900 + o.bright * 6200;
  const amp = n.sink(ctx.createGain());
  const peak = (0.42 / Math.sqrt(Math.max(1, notes.length))) * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + (o.attack ?? 0.006));
  if (o.pluck > 0) amp.gain.setTargetAtTime(peak * (1 - 0.45 * o.pluck), time + 0.03, 0.12);
  // A drop chop holds, then slams shut well before the next hit, so the 3-3-2 rhythm reads as
  // hits and holes (sidechain-style, ~25 dB down between hits) instead of a held wash.
  if (o.gate) amp.gain.setTargetAtTime(0.0001, time + dur * o.gate, 0.012);
  else amp.gain.setTargetAtTime(0.0001, time + dur, o.release ?? 0.05);

  // Volume shaping: a deep quarter-note pump (kick-sidechain curve) or a triplet wobble that runs
  // for the whole of a held drop chord.
  let dest: AudioNode = amp;
  if (o.pump > 0 || o.wobble > 0) {
    const shape = n.sink(ctx.createGain());
    shape.gain.setValueAtTime(1, time);
    const cycle = o.wobble > 0 ? o.wobble : o.pump;
    const depth = o.wobble > 0 ? o.wobbleDepth : 0.88;
    const end = time + dur * (o.gate ?? 1) - 0.02;
    for (let t = o.wobble > 0 ? time + cycle * 0.5 : time + (o.pumpAt ?? cycle); t < end; t += cycle) {
      if (o.wobble > 0) {
        // Smooth-ish wobble: fall to the trough, rise back by the next cycle.
        shape.gain.linearRampToValueAtTime(1 - depth, t);
        shape.gain.linearRampToValueAtTime(1, t + cycle * 0.5);
      } else {
        shape.gain.setValueAtTime(1, t - 0.004);
        shape.gain.linearRampToValueAtTime(1 - depth, t);
        shape.gain.setTargetAtTime(1, t + 0.02, cycle * 0.26);
      }
    }
    shape.connect(amp);
    dest = shape;
  }
  amp.connect(out);

  const hp = n.sink(filt(ctx, 'highpass', 170));
  hp.connect(dest);
  const sides: AudioNode[] = [-0.75, 0.75].map((pan) => {
    const lp = n.sink(filt(ctx, 'lowpass', top, 0.8));
    lp.frequency.setValueAtTime(top, time);
    lp.frequency.setTargetAtTime(top * (1 - 0.7 * o.pluck), time + 0.02, 0.09 + 0.3 * (1 - o.pluck));
    const p = n.sink(ctx.createStereoPanner());
    p.pan.value = pan;
    lp.connect(p);
    p.connect(hp);
    return lp;
  });

  const voices = o.octave ? [...notes, ...notes.slice(-2).map((m) => m + 12)] : notes;
  voices.forEach((midi, i) => {
    const sparkle = i >= notes.length;
    for (let side = 0; side < 2; side++) {
      const { buffer, rate } = bank.ensemble('saw3', midi);
      const src = n.src(ctx.createBufferSource());
      src.buffer = buffer;
      src.loop = true;
      const r = rate * (side === 0 ? 0.9958 : 1.0042);
      if (o.bend > 0) {
        src.playbackRate.setValueAtTime(r * Math.pow(2, -o.bend / 12), time);
        src.playbackRate.exponentialRampToValueAtTime(r, time + 0.075);
      } else {
        src.playbackRate.value = r;
      }
      let node: AudioNode = src;
      if (sparkle) {
        const g = n.sink(ctx.createGain());
        g.gain.value = 0.55;
        src.connect(g);
        node = g;
      }
      node.connect(sides[side]);
      src.start(time, Math.random() * buffer.duration);
      src.stop(stop);
    }
  });
}

/** Drop chord rhythm: dotted-eighth groupings (3-3-2-3-3-2), and a sparser answer bar. */
const DROP = ['X..X..X.X..X..X.', 'X..X..X...X.x...'];
const GROOVE = ['X.....x...x.....', 'X.....x..x...x..'];

export interface FutureChordArgs {
  ctx: Ctx;
  out: AudioNode;
  bank: SampleBank;
  chord: ChordStep;
  step: number;
  time: number;
  six: number;
  section: SectionType;
  progress: number;
  laneBar: number;
  intensity: number;
  bright: number;
  gain: number;
  isChordStart: boolean;
  chordSec: number;
}

/**
 * The grand piano keys the quiet sections play on a chord, so they can be rendered ahead of the
 * music: always pedal down, and always the soft hammer (the velocities below stay under 0.35).
 */
export function futureGrandKeys(voicing: number[]): GrandKey[] {
  return voicing.map((midi) => ({ midi, hard: false, pedal: true }));
}

/** One 16th of the station's signature chord layer. */
export function futureChordStep(a: FutureChordArgs): void {
  const { step, six, section } = a;
  const beat = six * 4;
  const voicing = a.chord.voicing;
  const drop = section === 'peak' || section === 'peak2';
  const build = section === 'build' || section === 'build2';
  const bright = Math.min(1, a.bright * (drop ? 1.05 : 0.8));
  if (a.intensity < 0.62) {
    // Intro / breakdown / outro: warm acoustic grand piano chords over a softly tucked pad
    // so the drop into the full supersaw wall has genuine musical contrast.
    if (step === 0 && a.isChordStart) {
      playSupersaw(a.ctx, a.out, a.bank, voicing, a.time, a.chordSec * 0.96, a.gain * 0.52, {
        bright: bright * 0.28, bend: 0, wobble: 0, wobbleDepth: 0, pump: 0, pluck: 0, octave: false, attack: 1.0, release: 0.55,
      });
      voicing.forEach((midi, i) => {
        playGrand(a.ctx, a.out, midi, a.time + i * 0.022, a.chordSec * 0.92, Math.min(0.82, 0.52 * a.gain), {
          pan: (midi - 62) * 0.025,
          pedal: true,
          bright: 0.52,
          gain: 0.95,
        });
      });
    } else if (step === 8 && a.chordSec > beat * 2.5) {
      const top = voicing.slice(-2);
      top.forEach((midi, i) => {
        playGrand(a.ctx, a.out, midi, a.time + i * 0.018, beat * 1.6, Math.min(0.65, 0.36 * a.gain), {
          pan: (midi - 62) * 0.025,
          pedal: true,
          bright: 0.48,
          gain: 0.85,
        });
      });
    }
    return;
  }
  if (build) {
    // Gate rate rises through the build: quarters, eighths, then sixteenths.
    const every = a.progress < 0.5 ? 4 : a.progress < 0.8 ? 2 : 1;
    if (step % every !== 0) return;
    const swell = 0.55 + 0.45 * a.progress;
    playSupersaw(a.ctx, a.out, a.bank, voicing, a.time, every * six * 0.8, a.gain * swell * 0.9, {
      bright: bright * (0.6 + 0.4 * a.progress), bend: 0, wobble: 0, wobbleDepth: 0, pump: 0, pluck: 0.6, octave: a.progress > 0.5,
    });
    return;
  }
  const lane = (drop ? DROP : GROOVE)[a.laneBar % 2];
  const ch = lane[step];
  if (!ch || ch === '.') return;
  let gap = 1;
  while (step + gap < 16 && lane[step + gap] === '.') gap++;
  const long = gap >= 4;
  const vel = (ch === 'X' ? 1 : 0.78) * a.gain;
  playSupersaw(a.ctx, a.out, a.bank, voicing, a.time, gap * six * (drop ? 0.96 : 0.9), vel, {
    bright,
    bend: drop || (a.isChordStart && step === 0) ? 1.2 : 0,
    // Drop: short hits are hard chops; held ones wobble in 8th triplets for their whole length.
    wobble: drop && long ? beat / 3 : 0,
    wobbleDepth: 0.85,
    gate: drop ? (long ? 0.85 : 0.55) : undefined,
    // Grooves: a deep pump on every beat the chord is held through.
    pump: !drop && gap >= 4 ? beat : 0,
    pumpAt: (4 - (step % 4)) * six,
    pluck: drop ? 0.25 : 0.55,
    octave: drop,
  });
}

/* -------------------------------------------------------------------------
 * Pitched, formant-shifted vocal chops
 * ----------------------------------------------------------------------- */

/** Alto formants raised ~18 %: the "pitched-up sample" colour of the genre's chops. */
const FORMANTS: Record<Vowel, [number, number, number]> = {
  ah: [920, 1390, 3200],
  oh: [560, 990, 3150],
  oo: [400, 900, 2950],
  eh: [660, 2050, 3050],
  ee: [380, 2500, 3400],
};

export function playFutureChop(
  ctx: Ctx, out: AudioNode, bank: SampleBank, buffers: NoiseBuffers, midi: number, time: number, dur: number,
  vel: number, o: ChopOptions
): void {
  const slices = Math.max(1, o.stutter ?? 1);
  const n = new Note(ctx);
  const from = FORMANTS[o.from ?? 'ah'];
  const to = FORMANTS[o.to ?? o.from ?? 'ah'];
  const stop = time + dur + 0.3;
  const { buffer, rate } = bank.ensemble('saw2', midi);
  const src = n.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.loop = true;
  const scoop = o.scoop ?? 0.4;
  src.playbackRate.setValueAtTime(rate * Math.pow(2, (-1.5 * scoop) / 12), time);
  src.playbackRate.exponentialRampToValueAtTime(rate, time + 0.04);
  const tilt = n.sink(filt(ctx, 'lowpass', 5600));
  src.connect(tilt);
  const breath = n.src(ctx.createBufferSource());
  breath.buffer = buffers.white;
  breath.start(time, Math.random() * Math.max(0, buffers.white.duration - dur - 0.5));
  breath.stop(stop);
  const bg = n.sink(ctx.createGain());
  bg.gain.value = 0.12;
  breath.connect(bg);
  bg.connect(tilt);
  const sum = n.sink(ctx.createGain());
  for (let i = 0; i < 3; i++) {
    const bp = n.sink(filt(ctx, 'bandpass', from[i], [3, 4.5, 6][i]));
    if (from[i] !== to[i]) bp.frequency.exponentialRampToValueAtTime(to[i], time + Math.max(0.05, dur * 0.5));
    const g = n.sink(ctx.createGain());
    g.gain.value = [1, 0.7, 0.36][i];
    tilt.connect(bp);
    bp.connect(g);
    g.connect(sum);
  }
  const amp = n.sink(ctx.createGain());
  const peak = 1.7 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  if (slices > 1) {
    // Accelerating retrigger: each slice ~25 % shorter than the last, the last one rings a little.
    const weights = Array.from({ length: slices }, (_, s) => Math.pow(0.75, s));
    const total = weights.reduce((x, y) => x + y, 0);
    let t0 = time;
    weights.forEach((w, s) => {
      const len = (dur * w) / total;
      amp.gain.setTargetAtTime(peak * (s === 0 ? 1 : 0.85), t0, 0.003);
      amp.gain.setTargetAtTime(0.0001, t0 + len * (s === slices - 1 ? 0.9 : 0.55), 0.008);
      // Every other slice jumps up an octave on long stutters: the classic chop flip.
      if (slices >= 4 && s % 2 === 1) {
        src.playbackRate.setValueAtTime(rate * 2, t0);
        src.playbackRate.setValueAtTime(rate, t0 + len * 0.98);
      }
      t0 += len;
    });
  } else {
    amp.gain.linearRampToValueAtTime(peak, time + 0.012);
    amp.gain.setTargetAtTime(peak * 0.75, time + 0.04, 0.12);
    amp.gain.setTargetAtTime(0.0001, time + dur * 0.92, 0.03);
  }
  sum.connect(amp);
  const pan = n.sink(ctx.createStereoPanner());
  pan.pan.value = Math.max(-0.6, Math.min(0.6, o.pan ?? 0));
  amp.connect(pan);
  pan.connect(out);
  src.start(time, Math.random() * buffer.duration);
  src.stop(stop);
}

/* -------------------------------------------------------------------------
 * Per-step extras: build snare roll, the pre-drop gap, hat triplet rolls
 * ----------------------------------------------------------------------- */

export interface StationStep {
  ctx: Ctx;
  mix: Mix;
  bank: SampleBank;
  buffers: NoiseBuffers;
  step: number;
  time: number;
  six: number;
  section: SectionType;
  barInSection: number;
  sectionBars: number;
  tier: number;
  drums: number;
  vocals: number;
  chord: ChordStep;
  nextChord: ChordStep;
  laneBar: number;
  /** The listener picked "Beatless": no percussion from the hook either. */
  beatless?: boolean;
}

/** Tuned roll snare: noise burst + a body whose pitch climbs with the build. */
function rollSnare(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number, pitch: number): void {
  const n = new Note(ctx);
  const src = n.src(ctx.createBufferSource());
  src.buffer = buffers.white;
  src.start(time, Math.random() * Math.max(0, buffers.white.duration - 0.3));
  src.stop(time + 0.16);
  const bp = n.sink(filt(ctx, 'bandpass', 1800 + pitch * 2400, 0.8));
  const amp = n.sink(ctx.createGain());
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.5 * level, time + 0.002);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
  src.connect(bp);
  bp.connect(amp);
  amp.connect(out);
  const w = n.sink(ctx.createGain());
  w.gain.value = 0.35;
  amp.connect(w);
  w.connect(wet);
  const body = n.src(ctx.createOscillator());
  body.type = 'triangle';
  const f = 190 * Math.pow(2, pitch * 1.25);
  body.frequency.setValueAtTime(f * 1.3, time);
  body.frequency.exponentialRampToValueAtTime(f, time + 0.04);
  const ba = n.sink(ctx.createGain());
  ba.gain.setValueAtTime(0.32 * level, time);
  ba.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
  body.connect(ba);
  ba.connect(out);
  body.start(time);
  body.stop(time + 0.1);
}

/**
 * Called once per 16th before the grid drums. Returns true to silence the grid drums on this
 * step (the held breath before a drop).
 */
export function stutterStep(s: StationStep): boolean {
  const { ctx, mix, buffers, step, time, six } = s;
  const build = s.section === 'build' || s.section === 'build2';
  const lastBar = s.barInSection === s.sectionBars - 1;
  // "Beatless": the snare rolls and hat rolls are percussion too (the build's shouted chop stays).
  const beatless = !!s.beatless;
  if (build && beatless) {
    if (lastBar && step === 12 && s.vocals > 0.02) {
      const midi = foldInto(s.nextChord.voicing[s.nextChord.voicing.length - 1], 69, 80);
      playFutureChop(ctx, mix.vocals, s.bank, buffers, midi, time, six * 3.5, 0.9, { from: 'ah', to: 'eh', scoop: 0.9 });
    }
    return false;
  }
  if (beatless) return false;
  if (build) {
    // Low tiers still get the tension arc: a quieter roll that stops at eighths, and the same gap.
    const busy = s.tier >= 2;
    const progress = (s.barInSection + step / 16) / s.sectionBars;
    if (lastBar && step >= 12) {
      // The gap: drums drop out for a beat; a single shouted chop hangs over it.
      if (step === 12 && s.vocals > 0.02) {
        const midi = foldInto(s.nextChord.voicing[s.nextChord.voicing.length - 1], 69, 80);
        playFutureChop(ctx, mix.vocals, s.bank, buffers, midi, time, six * 3.5, 0.9, { from: 'ah', to: 'eh', scoop: 0.9 });
      }
      return true;
    }
    const every = progress < 0.4 ? 4 : progress < 0.7 || !busy ? 2 : 1;
    if (step % every === 0 && s.drums > 0.02) {
      const lvl = (0.25 + 0.6 * progress) * (0.85 + s.drums * 0.15) * (busy ? 1 : 0.6);
      rollSnare(ctx, mix.drums, mix.wet.drums, buffers, time, lvl, progress);
      if (busy && progress > 0.88) rollSnare(ctx, mix.drums, mix.wet.drums, buffers, time + six / 2, lvl * 0.9, progress);
    }
    return false;
  }
  // Trap-style 16th-triplet hat roll across the last beat of every other bar on the busier tiers.
  if (s.tier >= 3 && step === 12 && s.laneBar % 2 === 1 && (s.section === 'peak' || s.section === 'peak2' || s.section === 'grooveB')) {
    const t = (six * 4) / 6;
    for (let i = 0; i < 6; i++) playHat(ctx, mix.drums, buffers, time + i * t, (0.45 + i * 0.07) * (0.8 + s.drums * 0.2), 'closed', -0.3 + i * 0.12);
  }
  return false;
}

