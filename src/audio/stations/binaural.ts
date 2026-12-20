import type { DipLoFiConfig } from '../../state';
import type { Mix } from '../effects';
import type { NoiseBuffers } from '../instruments';
import type { StationHooks } from '../styles';
import type { StationStep } from './bossa';
import type { StationModule } from './lazy';

/**
 * Deep Focus (v6): zero melody, zero rhythm, zero section impacts, for dense reading.
 *
 * One bed per piece, built on its first bar and left running:
 *  - Noise (the Bass slider): seamless brown noise (low-passed at 520 Hz) and a little pink (1.45 kHz),
 *    gently amplitude-modulated at the band's rate (7 Hz alpha, 14 Hz beta) at about 15 % depth.
 *  - The binaural pair (the Chords slider): a 140 Hz sine in the left ear and 147 Hz (alpha) or 154 Hz
 *    (beta) in the right, through a ChannelMerger so each ear hears only its own; a very quiet 210 Hz
 *    triangle fifth, warm-filtered, sits in the middle. Best with headphones.
 * The sliders steer it without a click: Warmth darkens or opens the noise, Energy sets the modulation's
 * depth (5 % to 22 %), the Focus band glides the right ear and the modulation to the other rate, and
 * Tempo sets a slow breath in the noise (one rise and fall every sixteen beats, about 8 % deep).
 * Every change is a ramp of two seconds or more; the sequencer's sections do not touch the bed.
 * It has no random choices at all: every cable code sounds the same, as a focus tool should.
 */

type Ctx = BaseAudioContext;

interface Bed {
  noiseBus: GainNode;
  amLfo: OscillatorNode;
  amDepth: GainNode;
  breath: OscillatorNode;
  brownLp: BiquadFilterNode;
  pinkLp: BiquadFilterNode;
  right: OscillatorNode;
  out: GainNode[];
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
}

const beds = new WeakMap<Ctx, Bed>();
const last = new WeakMap<Ctx, DipLoFiConfig>();
const LEFT_HZ = 140;
const ALPHA_HZ = 7;
const BETA_HZ = 14;
/** Ramps (time constants, s): three of them is about 95 % of the way, so every move takes two seconds or more. */
const TC = 0.8;

const band = (cfg: DipLoFiConfig | undefined): number => (cfg?.stationStyle === 'alt' ? BETA_HZ : ALPHA_HZ);
const depthFor = (cfg: DipLoFiConfig | undefined): number => 0.05 + 0.17 * Math.max(0, Math.min(1, cfg?.energy ?? 0.5));
const brownCut = (cfg: DipLoFiConfig | undefined): number => 300 + 440 * (cfg?.warmth ?? 0.6);
const pinkCut = (cfg: DipLoFiConfig | undefined): number => 900 + 1000 * (cfg?.warmth ?? 0.6);
/** One breath of the noise bed every sixteen beats (Hz). */
const breathHz = (cfg: DipLoFiConfig | undefined): number => (cfg?.bpm ?? 60) / 60 / 16;

function build(ctx: Ctx, mix: Mix, buffers: NoiseBuffers, time: number): Bed {
  const cfg = last.get(ctx);
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const out: GainNode[] = [];

  // Noise bed, on the Bass layer
  const noiseOut = ctx.createGain();
  noiseOut.gain.setValueAtTime(0.0001, time);
  noiseOut.gain.setTargetAtTime(1, time, 1.2);
  noiseOut.connect(mix.bass);
  const breathG = ctx.createGain();
  breathG.connect(noiseOut);
  const breath = ctx.createOscillator();
  breath.frequency.value = breathHz(cfg);
  const breathDepth = ctx.createGain();
  breathDepth.gain.value = 0.08;
  breath.connect(breathDepth).connect(breathG.gain);
  const noiseBus = ctx.createGain();
  const depth = depthFor(cfg);
  noiseBus.gain.value = 1 - depth;
  noiseBus.connect(breathG);
  const brown = ctx.createBufferSource();
  brown.buffer = buffers.brown;
  brown.loop = true;
  const brownLp = ctx.createBiquadFilter();
  brownLp.type = 'lowpass';
  brownLp.frequency.value = brownCut(cfg);
  const brownG = ctx.createGain();
  brownG.gain.value = 0.38;
  brown.connect(brownLp).connect(brownG).connect(noiseBus);
  const pink = ctx.createBufferSource();
  pink.buffer = buffers.pink;
  pink.loop = true;
  const pinkLp = ctx.createBiquadFilter();
  pinkLp.type = 'lowpass';
  pinkLp.frequency.value = pinkCut(cfg);
  const pinkG = ctx.createGain();
  pinkG.gain.value = 0.12;
  pink.connect(pinkLp).connect(pinkG).connect(noiseBus);
  const amLfo = ctx.createOscillator();
  amLfo.frequency.value = band(cfg);
  const amDepth = ctx.createGain();
  amDepth.gain.value = depth;
  amLfo.connect(amDepth).connect(noiseBus.gain);

  // The binaural pair, on the Chords layer
  const droneOut = ctx.createGain();
  droneOut.gain.setValueAtTime(0.0001, time);
  droneOut.gain.setTargetAtTime(1, time, 1.2);
  droneOut.connect(mix.chords);
  const merger = ctx.createChannelMerger(2);
  merger.connect(droneOut);
  const left = ctx.createOscillator();
  left.frequency.value = LEFT_HZ;
  const right = ctx.createOscillator();
  right.frequency.value = LEFT_HZ + band(cfg);
  const lg = ctx.createGain();
  const rg = ctx.createGain();
  lg.gain.value = 0.16;
  rg.gain.value = 0.16;
  left.connect(lg).connect(merger, 0, 0);
  right.connect(rg).connect(merger, 0, 1);
  const fifth = ctx.createOscillator();
  fifth.type = 'triangle';
  fifth.frequency.value = 210;
  const fifthLp = ctx.createBiquadFilter();
  fifthLp.type = 'lowpass';
  fifthLp.frequency.value = 620;
  const fifthG = ctx.createGain();
  fifthG.gain.value = 0.045;
  fifth.connect(fifthLp).connect(fifthG).connect(droneOut);

  for (const src of [brown, pink, amLfo, breath, left, right, fifth]) {
    src.start(time, src instanceof AudioBufferSourceNode ? (src === brown ? 0.37 : 1.21) : 0);
    sources.push(src);
  }
  nodes.push(noiseOut, breathG, breathDepth, breath, noiseBus, brownLp, brownG, pinkLp, pinkG, amDepth, droneOut, merger, lg, rg, fifthLp, fifthG, brown, pink, amLfo, left, right, fifth);
  out.push(noiseOut, droneOut);
  return { noiseBus, amLfo, amDepth, breath, brownLp, pinkLp, right, out, sources, nodes };
}

/** The listener moved a slider or the Focus band: glide there. */
function layers(ctx: Ctx, cfg: DipLoFiConfig): void {
  last.set(ctx, cfg);
  const bed = beds.get(ctx);
  if (!bed) return;
  const now = ctx.currentTime;
  const glide = (p: AudioParam, v: number): void => {
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.setTargetAtTime(v, now, TC);
  };
  const d = depthFor(cfg);
  glide(bed.amDepth.gain, d);
  glide(bed.noiseBus.gain, 1 - d);
  glide(bed.amLfo.frequency, band(cfg));
  glide(bed.breath.frequency, breathHz(cfg));
  glide(bed.right.frequency, LEFT_HZ + band(cfg));
  glide(bed.brownLp.frequency, brownCut(cfg));
  glide(bed.pinkLp.frequency, pinkCut(cfg));
}

/** The piece ends: the bed fades over about three seconds and is then stopped and unplugged. */
function teardown(ctx: Ctx): void {
  const bed = beds.get(ctx);
  if (!bed) return;
  beds.delete(ctx);
  const now = ctx.currentTime;
  for (const g of bed.out) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.setTargetAtTime(0, now, 0.7);
  }
  const end = now + 3.5;
  for (const s of bed.sources) {
    try { s.stop(end); } catch { /* stopped */ }
  }
  bed.sources[bed.sources.length - 1].onended = () => { for (const n of bed.nodes) n.disconnect(); };
}

export function step(s: StationStep): void {
  if (s.step !== 0 || beds.has(s.ctx)) return;
  if (!last.has(s.ctx)) last.set(s.ctx, s.cfg);
  beds.set(s.ctx, build(s.ctx, s.mix, s.buffers, s.time));
}

/** Development and tests: whether a bed is running in this context. */
export function binauralLive(ctx: Ctx): boolean {
  return beds.has(ctx);
}

export const hooks: StationHooks = { layers, teardown, ownSectionFx: true };

/** Checked by the compiler: this module is a StationModule (stations/lazy.ts). */
export const _module: StationModule = { hooks, step };
