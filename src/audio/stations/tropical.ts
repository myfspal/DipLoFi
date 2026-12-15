import { playAcousticWind, playFingerSnap } from '../acoustic';
import type { NoiseBuffers } from '../instruments';
import { midiToFreq } from '../theory';
import type { StationStep } from './bossa';

/**
 * Tropical House voices: shaped-bore bamboo pan flute, warm lyrical alto saxophone, a clean sine
 * sub under the bass in the drops, quiet finger snaps on 2 and 4, and a high-pass near 100 Hz on
 * the chords, lead and voices so the low end belongs to the kick and the bass (V4-06). The
 * signature FM pluck lead lives with the shared voices (instruments.ts, `playTropicalPluck`).
 */

type Ctx = BaseAudioContext;

/** Breathy closed-pipe bamboo pan flute with soft chiff and delayed vibrato. */
export function playPanFlute(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, time: number, duration: number, velocity: number, pan = 0
): void {
  playAcousticWind(ctx, out, buffers, 'panflute', midi, time, Math.max(0.1, duration), velocity * 0.92, pan);
}

/** Warm lyrical island alto saxophone (shaped bore formants, scoop, delayed vibrato, zero saw+square). */
export function playIslandSax(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, time: number, duration: number, velocity: number, pan = 0
): void {
  // Lead range sits around C5–E6; alto sax sings warmly an octave below.
  playAcousticWind(ctx, out, buffers, 'alto', midi - 12, time, Math.max(0.12, duration), velocity * 1.05, pan);
}

const OUTS = new WeakMap<AudioNode, AudioNode>();

/** The chords, lead and voices go through a gentle high-pass near 100 Hz (one per layer input). */
export function tropicalOut(ctx: Ctx, _layer: 'chords' | 'melody' | 'vocals', out: AudioNode): AudioNode {
  let hp = OUTS.get(out);
  if (!hp) {
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 100;
    f.Q.value = 0.6;
    f.connect(out);
    OUTS.set(out, f);
    hp = f;
  }
  return hp;
}

/**
 * Clean sine sub under a bass root in the drops: the same pitch as the bass, round and quiet, so the
 * drop has weight without any extra growl. Soft attack, held for the bass note, a quick release.
 */
export function playTropicalSub(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number): void {
  const o = ctx.createOscillator();
  o.frequency.value = midiToFreq(midi);
  const g = ctx.createGain();
  const level = 0.24 * Math.max(0, Math.min(1.1, velocity));
  const hold = Math.max(0.06, dur);
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(level, time + 0.008);
  g.gain.setTargetAtTime(level * 0.82, time + 0.008, 0.12);
  g.gain.setTargetAtTime(0, time + hold, 0.03);
  o.connect(g).connect(out);
  o.onended = () => g.disconnect();
  o.start(time);
  o.stop(time + hold + 0.2);
}

/**
 * Finger snaps on beats 2 and 4: crisp in the intro, breakdown and outro (where the kick rests),
 * quiet in the grooves under the groove's own hats (V4-10). The peaks have their clap instead.
 */
export function tropicalStep(s: StationStep): void {
  if (s.cfg.drumPattern !== 'auto' || s.I.drums <= 0.02) return;
  if (s.step !== 4 && s.step !== 12) return;
  const quiet = s.section === 'intro' || s.section === 'breakdown' || s.section === 'outro';
  const groove = s.section === 'grooveA' || s.section === 'grooveB';
  if (!quiet && !groove) return;
  const level = (quiet ? 0.55 + s.I.drums * 0.45 : 0.32 + s.I.drums * 0.12) * (s.step === 4 ? 0.95 : 1.0);
  playFingerSnap(s.ctx, s.mix.drums, s.mix.wet.drums, s.time + Math.random() * 0.005, level, s.step === 4 ? -0.18 : 0.18);
}
