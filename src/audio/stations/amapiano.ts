import { StationVoice as Voice } from '../instruments';
import { midiToFreq } from '../theory';
import type { StationHooks } from '../styles';
import type { StationStep } from './bossa';
import type { StationModule } from './lazy';
import { pick } from './v6kit';

/**
 * Amapiano Chill (v6): a compound veranda at 112 BPM, procedural, no samples.
 *
 *  - The log drum is the bass (the Bass slider): a sine with a quarter of triangle whose pitch drops from
 *    2.65 times the note to the note in 68 ms, soft-clipped (tanh) and low-passed at 420 Hz. It plays a
 *    syncopated figure on the 16ths 0, 3, 6, 10, 13 and 14 (fewer in the quiet sections), roots, fifths and
 *    octaves, the figure and its accents picked per phrase from the cable code.
 *  - Drums: a feathered four-on-the-floor kick (118 to 48 Hz) that sits under the log drum, a shaker in
 *    16ths swung 22 ms late on the off-16ths and leaning on the "and", and from the busier tiers a soft rim.
 *  - Keys: warm tremolo electric-piano ninths, a 2:1 FM pair whose brightness falls away in 350 ms, rolled
 *    upwards over 18 ms, panned by a 3.6 Hz tremolo, on a syncopated comp each bar.
 *  - The lead and the voices are the stock flute, vibes or electric piano and the stock choir and chops.
 */

type Ctx = BaseAudioContext;

/** tanh(2.5x) / tanh(2.5): the log drum's soft clip, made once per context. */
const curves = new WeakMap<Ctx, Float32Array<ArrayBuffer>>();
function softClip(ctx: Ctx): Float32Array<ArrayBuffer> {
  let c = curves.get(ctx);
  if (!c) {
    c = new Float32Array(new ArrayBuffer(1024 * 4));
    const k = Math.tanh(2.5);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      c[i] = Math.tanh(x * 2.5) / k;
    }
    curves.set(ctx, c);
  }
  return c;
}

function logDrum(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number): void {
  if (vel <= 0.005) return;
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const ws = ctx.createWaveShaper();
  ws.curve = softClip(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  lp.Q.value = 0.8;
  const amp = ctx.createGain();
  const peak = 0.5 * vel;
  const len = Math.max(0.18, Math.min(0.9, dur));
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.004);
  amp.gain.setTargetAtTime(peak * 0.55, time + 0.03, 0.08);
  amp.gain.setTargetAtTime(0.0001, time + len, 0.06);
  const drive = ctx.createGain();
  drive.gain.value = 0.9;
  drive.connect(ws).connect(lp).connect(amp).connect(v.to(out, 0));
  for (const [type, g] of [['sine', 1], ['triangle', 0.25]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = type;
    o.frequency.setValueAtTime(f * 2.65, time);
    o.frequency.exponentialRampToValueAtTime(f, time + 0.068);
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(drive);
    o.start(time);
    o.stop(time + len + 0.4);
  }
}

function kick(ctx: Ctx, out: AudioNode, time: number, level: number): void {
  const v = new Voice(ctx);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(118, time);
  o.frequency.exponentialRampToValueAtTime(48, time + 0.09);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.85 * level, time + 0.003);
  amp.gain.setTargetAtTime(0.0001, time + 0.01, 0.24 / 4);
  o.connect(amp).connect(v.to(out, 0));
  o.start(time);
  o.stop(time + 0.3);
}

function shaker(ctx: Ctx, out: AudioNode, white: AudioBuffer, time: number, level: number, pan: number, offset: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = white;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 6400;
  bp.Q.value = 1.8;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.5 * level, time + 0.006);
  amp.gain.setTargetAtTime(0.0001, time + 0.008, 0.045 / 4);
  src.connect(bp).connect(amp).connect(v.to(out, pan));
  src.start(time, offset % Math.max(0.1, white.duration - 0.1));
  src.stop(time + 0.07);
}

function rim(ctx: Ctx, out: AudioNode, time: number, level: number): void {
  const v = new Voice(ctx);
  const o = v.src(ctx.createOscillator());
  o.type = 'triangle';
  o.frequency.value = 1650;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1900;
  bp.Q.value = 4;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.22 * level, time + 0.001);
  amp.gain.setTargetAtTime(0.0001, time + 0.003, 0.012);
  o.connect(bp).connect(amp).connect(v.to(out, 0.18));
  o.start(time);
  o.stop(time + 0.08);
}

/** One chord of tremolo electric piano: an FM pair per note, rolled upwards, sharing one tremolo panner. */
function rhodesChord(ctx: Ctx, out: AudioNode, notes: number[], time: number, dur: number, vel: number): void {
  if (vel <= 0.005 || !notes.length) return;
  const v = new Voice(ctx);
  const pan = ctx.createStereoPanner();
  const trem = v.src(ctx.createOscillator());
  trem.frequency.value = 3.6;
  const depth = ctx.createGain();
  depth.gain.value = 0.28;
  trem.connect(depth).connect(pan.pan);
  const bus = ctx.createGain();
  bus.gain.value = 1;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  bus.connect(lp).connect(pan).connect(v.to(out, 0));
  const stop = time + dur + 0.9;
  trem.start(time);
  trem.stop(stop);
  notes.forEach((m, i) => {
    const t = time + i * (0.018 / Math.max(1, notes.length - 1)) * (notes.length - 1);
    const f = midiToFreq(m);
    const car = v.src(ctx.createOscillator());
    car.frequency.value = f;
    const mod = v.src(ctx.createOscillator());
    mod.frequency.value = f * 2;
    const idx = ctx.createGain();
    idx.gain.setValueAtTime(f * 1.15, t);
    idx.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.35);
    mod.connect(idx).connect(car.frequency);
    const amp = ctx.createGain();
    const peak = (0.11 * vel) / Math.sqrt(notes.length / 3);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.008);
    amp.gain.setTargetAtTime(peak * 0.5, t + 0.05, 0.5);
    amp.gain.setTargetAtTime(0.0001, t + dur, 0.25);
    car.connect(amp).connect(bus);
    for (const o of [car, mod]) {
      o.start(t);
      o.stop(stop);
    }
  });
}

/** The log drum's slots and, per slot, which note: R root, F fifth, O octave, r a quieter root. */
const LOG_FIGURES = ['R..F..O...r..RO.', 'R..O..F...R..rF.', 'R.....O...F..R..', 'R..F..R...O..Fr.'];
const LOG_QUIET = 'R.........r.....';
/** The keys' comp (16ths): X the chord at its fullest, x a lighter stab. */
const COMP = ['X.....x...x.....', 'X.....x.....x...', 'X.....x...x...x.'];

export function step(s: StationStep): void {
  const { ctx, mix, I, step: st, time, six, chord } = s;
  const seed = s.seeds?.drums ?? s.cfg.seed;
  const quiet = s.section === 'intro' || s.section === 'outro' || s.section === 'breakdown';
  const phrase = Math.floor(s.absBar / Math.max(1, s.phraseBars ?? 8));
  // the swing: the off-16ths 22 ms late (on top of the station's light shuffle)
  const lateOdd = st % 2 === 1 ? 0.022 : 0;

  // Drums.
  if (s.tier > 0) {
    const dyn = 0.8 + I.drums * 0.2;
    if (s.tier >= 2 && st % 4 === 0) kick(ctx, mix.drums, time, dyn * (st === 0 ? 1 : 0.9));
    const sh = st % 4 === 2 ? 1 : st % 2 === 0 ? 0.55 : 0.4;
    if (s.tier >= 2 || st % 2 === 0) shaker(ctx, mix.drums, s.buffers.white, time + lateOdd, dyn * sh * (s.tier === 1 ? 0.6 : 1), st % 4 === 2 ? 0.2 : -0.15, pick(seed, s.absBar, st) * 3);
    if (s.tier >= 3 && (st === 4 || st === 12)) rim(ctx, mix.drums, time, dyn);
  }

  // The log drum: its figure in the grooves and peaks; in the quiet sections (where the stock bass would sit
  // out) a soft call on one and the "and" of three, so the station keeps its voice from the first bar.
  const softLog = I.bass < 0.2 && quiet;
  if ((I.bass >= 0.2 || softLog) && s.cfg.bass >= 0.02) {
    const fig = quiet ? LOG_QUIET : LOG_FIGURES[Math.floor(pick(seed, s.chapterIndex, phrase, 1) * LOG_FIGURES.length)];
    const ch = fig[st];
    if (ch && ch !== '.') {
      const root = chord.rootMidi < 38 ? chord.rootMidi + 12 : chord.rootMidi; // F1..C2 voiced a little higher for small speakers
      const n = ch === 'F' ? root + 7 : ch === 'O' ? root + 12 : root;
      const accent = ch === 'R' ? 1 : ch === 'r' ? 0.55 : 0.8;
      const vel = accent * (softLog ? 0.45 : 0.75 + I.bass * 0.25) * (0.88 + 0.24 * pick(seed, s.absBar, st, 4));
      let gap = 1;
      while (st + gap < 16 && fig[st + gap] === '.') gap++;
      logDrum(ctx, mix.bass, n, time + lateOdd * 0.5, Math.min(gap, 4) * six, vel);
    }
  }

  // The keys.
  if (I.chords > 0.05) {
    const comp = quiet ? 'X...............' : COMP[Math.floor(pick(s.seeds?.chords ?? s.cfg.seed, s.chapterIndex, Math.floor(s.barInSection / 4), 2) * COMP.length)];
    const ch = comp[st];
    if (ch && ch !== '.') {
      let gap = 1;
      while (st + gap < 16 && comp[st + gap] === '.') gap++;
      const notes = ch === 'X' ? chord.voicing : chord.voicing.slice(-3);
      const vel = (ch === 'X' ? 0.9 : 0.62) * (0.55 + I.chords * 0.45);
      rhodesChord(ctx, mix.chords, notes, time + lateOdd, Math.min(gap * six * 0.95, quiet ? six * 16 * (s.chordBarsLeft ?? 1) : gap * six), vel);
    }
  }
}

export const hooks: StationHooks = { ownSectionFx: true };

/** Checked by the compiler: this module is a StationModule (stations/lazy.ts). */
export const _module: StationModule = { hooks, step };
