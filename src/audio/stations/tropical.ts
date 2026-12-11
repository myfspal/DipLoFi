import { playAcousticWind, playFingerSnap } from '../acoustic';
import type { NoiseBuffers } from '../instruments';
import type { StationStep } from './bossa';

/**
 * Tropical House voices: shaped-bore bamboo pan flute, warm lyrical alto saxophone
 * (replacing raw saw+square synth reeds), and crisp finger snaps in intro/breakdown.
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

/** Crisp finger snaps on beats 2 & 4 during intros and breakdowns when the main kick rests. */
export function tropicalStep(s: StationStep): void {
  if (s.cfg.drumPattern !== 'auto' || s.I.drums <= 0.02) return;
  const quiet = s.section === 'intro' || s.section === 'breakdown' || s.section === 'outro';
  if (!quiet || (s.step !== 4 && s.step !== 12)) return;
  const level = (0.55 + s.I.drums * 0.45) * (s.step === 4 ? 0.95 : 1.0);
  playFingerSnap(s.ctx, s.mix.drums, s.mix.wet.drums, s.time + Math.random() * 0.005, level, s.step === 4 ? -0.18 : 0.18);
}
