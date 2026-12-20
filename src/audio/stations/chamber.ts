import { StationVoice as Voice } from '../instruments';
import { midiToFreq } from '../theory';
import type { StationHooks, Tone } from '../styles';
import type { StationStep } from './bossa';
import type { StationModule } from './lazy';
import { pick, placeIn } from './v6kit';

/**
 * Neo-Classical (v6): a small chamber group for long reading, procedural, no samples.
 *
 *  - Bowed strings: a saw and a triangle a few cents apart, a slow bow attack, a vibrato that only
 *    arrives once the note has settled, a low-pass that opens with the bow and closes again, and a body
 *    resonance (210 Hz for cello and bass, 480 Hz for viola). Each chord brings a cello and two viola
 *    voices swelling on it; a bowed bass holds the root (the Bass slider).
 *  - Felt piano: eighth-note arpeggios on the chord (quarters in the quiet sections), a soft triangle with a
 *    little second harmonic, a felt hammer thump, the off-eighths a touch late.
 *  - The line: the viola (Chamber Quartet) or the cello an octave down (Solo Cello & Piano, where the
 *    viola swells are left out and the highs are quieter). Now and then in a peak, a high viola grace note.
 * The stock 2.4 s hall (routing) is the concert hall. Everything is placed from the cable code (v6kit.pick).
 */

type Ctx = BaseAudioContext;

/** Solo Cello & Piano, per audio context (StationHooks.layers). */
const duo = new WeakMap<Ctx, boolean>();

function playBowed(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, body: 'low' | 'high', swell = false): void {
  if (vel <= 0.005 || dur <= 0.05) return;
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const attack = Math.min(swell ? 1.6 : 0.42, dur * 0.42);
  const release = swell ? 1.1 : 0.55;
  const stop = time + dur + release * 3;

  const amp = ctx.createGain();
  const peak = 0.16 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + attack);
  amp.gain.setTargetAtTime(peak * 0.82, time + attack, Math.max(0.2, dur * 0.3));
  amp.gain.setTargetAtTime(0.0001, time + dur, release);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.8;
  const lo = Math.max(420, f * 1.6);
  const hi = Math.max(1050, f * 3.4);
  lp.frequency.setValueAtTime(lo, time);
  lp.frequency.linearRampToValueAtTime(hi, time + Math.max(attack, Math.min(dur * 0.5, 1.2)));
  lp.frequency.setTargetAtTime(Math.max(480, f * 2), time + dur * 0.6, Math.max(0.3, dur * 0.3));

  const bodyEq = ctx.createBiquadFilter();
  bodyEq.type = 'peaking';
  bodyEq.frequency.value = body === 'low' ? 210 : 480;
  bodyEq.Q.value = 1.4;
  bodyEq.gain.value = 3.5;

  lp.connect(bodyEq).connect(amp).connect(v.to(out, pan));

  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 5.2;
  const depth = ctx.createGain();
  const vibIn = Math.min(1.6, dur * 0.45);
  depth.gain.setValueAtTime(0, time);
  depth.gain.setValueAtTime(0, time + vibIn * 0.5);
  depth.gain.linearRampToValueAtTime(9, time + vibIn); // cents
  vib.connect(depth);
  vib.start(time);
  vib.stop(stop);

  for (const [type, cents, g] of [['sawtooth', -5, 0.55], ['triangle', 5, 0.7]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = type;
    o.frequency.value = f;
    o.detune.value = cents;
    depth.connect(o.detune);
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(lp);
    o.start(time);
    o.stop(stop);
  }
}

function playFelt(ctx: Ctx, out: AudioNode, brown: AudioBuffer, midi: number, time: number, vel: number, pan: number): void {
  if (vel <= 0.005) return;
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const ring = 1.9;
  const dest = v.to(out, pan);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.setValueAtTime(Math.min(1600, f * 4.2), time);
  lp.frequency.exponentialRampToValueAtTime(Math.max(240, f * 1.3), time + 1.4);
  const amp = ctx.createGain();
  const peak = 0.2 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.006);
  amp.gain.setTargetAtTime(0.0001, time + 0.02, 0.55);
  lp.connect(amp).connect(dest);
  for (const [mult, g] of [[1, 1], [2, 0.14]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = mult === 1 ? 'triangle' : 'sine';
    o.frequency.value = f * mult;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(lp);
    o.start(time);
    o.stop(time + ring);
  }
  // the felt hammer: a 45 ms thump of brown noise, low-passed
  const n = v.src(ctx.createBufferSource());
  n.buffer = brown;
  const nlp = ctx.createBiquadFilter();
  nlp.type = 'lowpass';
  nlp.frequency.value = 340;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.35 * vel, time);
  ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
  n.connect(nlp).connect(ng).connect(dest);
  n.start(time, (midi * 0.173) % Math.max(0.1, brown.duration - 0.2));
  n.stop(time + 0.08);
}

function tone(ctx: Ctx, t: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): boolean {
  if (t !== 'viola' && t !== 'cello') return false;
  const cello = t === 'cello' || duo.get(ctx) === true;
  playBowed(ctx, out, cello ? midi - 12 : midi, time, Math.max(0.4, dur), vel * (cello ? 1.05 : 0.95), cello ? -0.1 : pan * 0.6 + 0.12, cello ? 'low' : 'high');
  return true;
}

const QUIET = new Set(['intro', 'breakdown', 'outro']);

export function step(s: StationStep): void {
  const { ctx, mix, I, step: st, time, six, chord } = s;
  const seed = s.seeds?.chords ?? s.cfg.seed;
  const barSec = six * 16;
  const isDuo = s.cfg.stationStyle === 'alt';
  const chordSec = (s.chordBarsLeft ?? 1) * barSec;

  // Strings swell on each chord: the cello on the root, two violas on its upper tones (not in the duo).
  if (st === 0 && s.isChordStart && I.chords > 0.02) {
    const level = 0.45 + I.chords * 0.5;
    const root = placeIn(chord.rootPc, 48);
    playBowed(ctx, mix.chords, root, time, chordSec * 0.96, level * 0.8, -0.1, 'low', true);
    if (!isDuo) {
      const top = chord.voicing.slice(-2).map((n) => placeIn(((n % 12) + 12) % 12, 60));
      top.forEach((n, i) => playBowed(ctx, mix.chords, n, time + 0.08 + i * 0.11, chordSec * 0.94, level * 0.55, 0.35 - i * 0.08, 'high', true));
    }
  }

  // A bowed bass on the root, held through the chord.
  if (st === 0 && s.isChordStart && I.bass >= 0.2 && s.cfg.bass >= 0.02) {
    playBowed(ctx, mix.bass, chord.rootMidi, time, chordSec * 0.97, 0.6 + I.bass * 0.35, -0.35, 'low', true);
  }

  // Felt piano: eighths in the grooves and peaks, quarters in the quiet sections, none below a whisper.
  if (I.chords > 0.12 && st % 2 === 0) {
    const quiet = QUIET.has(s.section);
    if (quiet && st % 4 !== 0) return;
    const v = chord.voicing;
    const up = [...v, v[0] + 12];
    const cycle = [...up, ...up.slice(1, -1).reverse()];
    const pos = s.absBar * 8 + st / 2;
    let n = cycle[pos % cycle.length];
    if ((s.section === 'peak' || s.section === 'peak2') && pos % cycle.length === up.length - 1 && !isDuo) n += 12;
    const late = st % 4 === 2 ? 0.012 : 0;
    const accent = st === 0 ? 1 : st % 4 === 0 ? 0.82 : 0.66;
    const human = 0.9 + 0.2 * pick(seed, s.absBar, st, 3);
    const vel = accent * human * (0.4 + I.chords * 0.45) * (isDuo ? 0.85 : 1);
    playFelt(ctx, mix.chords, s.buffers.brown, n, time + late, vel, ((pos % 4) - 1.5) * 0.22);
  }

  // Once in a while in a peak: a high viola grace note over the line.
  if (!isDuo && st === 14 && (s.section === 'peak' || s.section === 'peak2') && I.melody > 0.4 && s.absBar % 4 === 3 && pick(seed, s.absBar, 7) < 0.3) {
    const n = placeIn(chord.pcs[Math.floor(pick(seed, s.absBar, 9) * chord.pcs.length)], 74);
    playBowed(ctx, mix.melody, n, time, six * 6, 0.45, 0.28, 'high');
  }
}

export const hooks: StationHooks = {
  tone,
  layers: (ctx, cfg) => { duo.set(ctx, cfg.stationStyle === 'alt'); },
  ownSectionFx: true,
};

/** Checked by the compiler: this module is a StationModule (stations/lazy.ts). */
export const _module: StationModule = { hooks, step };
