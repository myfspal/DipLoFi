import type { SectionType } from '../arrangement';
import type { NoiseBuffers, SampleBank } from '../instruments';
import { midiToFreq } from '../theory';

/**
 * Melodic House station voices.
 *
 * What makes the style is movement over time, not any single sound: a 16th-note
 * arpeggio whose resonant filter opens and closes over 16-bar spans and with the
 * arrangement, a rolling bassline that sits between the kicks, pads that breathe
 * under a slow filter, and long builds that end in a snare roll. Everything here
 * is synthesized; no samples.
 */

type Ctx = BaseAudioContext;

/** Per-note sink that unplugs itself once every source it tracks has ended. */
function noteSink(ctx: Ctx, out: AudioNode, pan = 0): { input: AudioNode; track: (s: AudioScheduledSourceNode) => void } {
  const g = ctx.createGain();
  const nodes: AudioNode[] = [g];
  if (Math.abs(pan) > 0.02) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    g.connect(p);
    p.connect(out);
    nodes.push(p);
  } else {
    g.connect(out);
  }
  let pending = 0;
  return {
    input: g,
    track(s) {
      pending++;
      s.onended = () => {
        if (--pending > 0) return;
        for (const n of nodes) n.disconnect();
      };
    },
  };
}

function lowpass(ctx: Ctx, q: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = q;
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate fallback */
  }
  return f;
}

/* -------------------------------------------------------------------------
 * Arrangement-aware filter sweep (0 = closed, 1 = open)
 * ----------------------------------------------------------------------- */

const SWEEP_BASE: Record<SectionType, [number, number]> = {
  // [value at section start, value at section end]
  intro: [0.12, 0.3], grooveA: [0.32, 0.5], build: [0.15, 0.97], peak: [0.95, 1], breakdown: [0.08, 0.6],
  grooveB: [0.4, 0.56], build2: [0.2, 1], peak2: [0.97, 1], outro: [0.55, 0.15],
};

/** Depth of the 16-bar breath per section: none in builds, so the ramp alone carries them. */
const BREATH: Record<SectionType, number> = {
  intro: 0.2, grooveA: 0.28, build: 0, peak: 0.08, breakdown: 0.12, grooveB: 0.28, build2: 0, peak2: 0.06, outro: 0.2,
};

/** Where the arp/pad filters sit: follows the form, plus a slow 16-bar breath so long sections keep moving. */
export function houseSweep(section: SectionType, progress: number, absBar: number, step: number): number {
  const [a, b] = SWEEP_BASE[section];
  const build = section === 'build' || section === 'build2';
  // Builds open on an accelerating curve, so the last bars before the drop do most of the work.
  const p = build ? Math.pow(progress, 1.6) : progress;
  const lfo = 0.5 - 0.5 * Math.cos((2 * Math.PI * (absBar + step / 16)) / 16);
  return Math.max(0, Math.min(1, a + (b - a) * Math.min(1, p) + (lfo - 0.5) * BREATH[section]));
}

/** Pad high-pass over a build: lifts from 170 Hz to about 520 Hz so the drop lands with the low end back. */
export function houseLift(section: SectionType, progress: number): number {
  return section === 'build' || section === 'build2' ? 170 * Math.pow(2, Math.pow(progress, 1.5) * 1.6) : 170;
}

/* -------------------------------------------------------------------------
 * Hypnotic arpeggio
 * ----------------------------------------------------------------------- */

/**
 * Note orders over a two-octave chord ladder. Odd cycle lengths (3, 5, 6, 7)
 * against the 16-step bar make the accents drift across the beat, the
 * phasing that keeps a repeated arp hypnotic rather than mechanical.
 */
const CYCLES: number[][] = [
  [0, 2, 4],
  [0, 1, 2, 4, 3],
  [0, 2, 1, 3, 2, 4],
  [0, 3, 1, 4, 2, 5, 3],
];

export function houseArpNote(voicing: number[], pos: number, chapter: number): number {
  const ladder = [...voicing, ...voicing.map((n) => n + 12)].filter((n) => n >= 55 && n <= 84);
  const lad = ladder.length >= 3 ? ladder : [...voicing, voicing[0] + 12];
  const cycle = CYCLES[chapter % CYCLES.length];
  return lad[cycle[pos % cycle.length] % lad.length];
}

/** Resonant saw/square pluck; `sweep` sets where its filter sits, the envelope adds the "blip". */
export function playHouseArp(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number, sweep: number, pan = 0
): void {
  const s = noteSink(ctx, out, pan);
  const f = midiToFreq(midi);
  const saw = ctx.createOscillator();
  saw.type = 'sawtooth';
  saw.frequency.value = f;
  saw.detune.value = -6;
  const sq = ctx.createOscillator();
  sq.type = 'square';
  sq.frequency.value = f;
  sq.detune.value = 7;
  const sqG = ctx.createGain();
  sqG.gain.value = 0.3;
  const cut = 220 * Math.pow(2, sweep * 5.2);
  const filter = lowpass(ctx, 4.5 + sweep * 3);
  filter.frequency.setValueAtTime(Math.min(16000, cut * 3.2), time);
  filter.frequency.exponentialRampToValueAtTime(cut, time + 0.11);
  const amp = ctx.createGain();
  // The resonance thins the sound when the filter is shut; compensate a little.
  const peak = 0.85 * velocity * (1.25 - sweep * 0.35);
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.003);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.05);
  saw.connect(filter);
  sq.connect(sqG);
  sqG.connect(filter);
  filter.connect(amp);
  amp.connect(s.input);
  const stop = time + duration + 0.08;
  for (const o of [saw, sq]) {
    s.track(o);
    o.start(time);
    o.stop(stop);
  }
}

/* -------------------------------------------------------------------------
 * Breathing pad
 * ----------------------------------------------------------------------- */

/**
 * Detuned saw pad with its own slow filter LFO and a low cut, so it fills the
 * middle without clouding the kick and the bass. Notes are spread across the
 * stereo field.
 */
export function playHousePad(
  ctx: Ctx, out: AudioNode, bank: SampleBank, voicing: number[], time: number, duration: number, velocity: number,
  sweep: number, attack = 1.4, hpFrom = 170, hpTo = 170
): void {
  const s = noteSink(ctx, out);
  const atk = Math.min(attack, duration * 0.5);
  const release = 1.1;
  const stop = time + duration + release + 0.4;
  const cut = 460 * Math.pow(2, sweep * 2.9);
  const filter = lowpass(ctx, 1.6);
  filter.frequency.setValueAtTime(cut * 0.55, time);
  filter.frequency.exponentialRampToValueAtTime(cut, time + atk * 1.4);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.11;
  const depth = ctx.createGain();
  depth.gain.value = cut * 0.38;
  lfo.connect(depth);
  depth.connect(filter.frequency);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(hpFrom, time);
  if (hpTo !== hpFrom) hp.frequency.linearRampToValueAtTime(hpTo, time + duration);
  const amp = ctx.createGain();
  const peak = (0.42 / Math.sqrt(Math.max(1, voicing.length))) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + atk);
  amp.gain.setTargetAtTime(0.0001, time + duration, release / 3);
  filter.connect(hp);
  hp.connect(amp);
  amp.connect(s.input);
  voicing.forEach((midi, i) => {
    const { buffer, rate } = bank.ensemble('saw2', midi);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    // Deterministic per-note drift and start phase (same cable code, same render).
    const h = Math.abs(Math.sin(midi * 12.9898 + i * 78.233) * 43758.5453) % 1;
    src.playbackRate.value = rate * (1 + (h - 0.5) * 0.004);
    const p = ctx.createStereoPanner();
    p.pan.value = (i % 2 === 0 ? -1 : 1) * (0.2 + 0.35 * (i / Math.max(1, voicing.length - 1)));
    src.connect(p);
    p.connect(filter);
    s.track(src);
    src.start(time, ((h * 7.31) % 1) * buffer.duration);
    src.stop(stop);
  });
  s.track(lfo);
  lfo.start(time);
  lfo.stop(stop);
}

/* -------------------------------------------------------------------------
 * Rolling bass
 * ----------------------------------------------------------------------- */

/**
 * Short filtered saw over a sine sub. The filter opens and closes over a
 * ~38 s cycle so a long groove keeps rolling forward, and the per-note envelope
 * gives the plucky front that lets 16ths read between the kicks.
 */
export function playRollingBass(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number
): void {
  const s = noteSink(ctx, out);
  const f = midiToFreq(midi);
  const sub = ctx.createOscillator();
  sub.frequency.value = f;
  const subG = ctx.createGain();
  subG.gain.value = 0.8;
  const saw = ctx.createOscillator();
  saw.type = 'sawtooth';
  saw.frequency.value = f;
  const breathe = 0.5 + 0.5 * Math.sin((2 * Math.PI * time) / 38);
  const cut = (210 + 420 * breathe) * (0.75 + velocity * 0.35);
  const filter = lowpass(ctx, 3.2);
  filter.frequency.setValueAtTime(cut * 2.8, time);
  filter.frequency.exponentialRampToValueAtTime(cut, time + 0.09);
  const colour = ctx.createGain();
  colour.gain.value = 0.55;
  const amp = ctx.createGain();
  const peak = 0.5 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.005);
  amp.gain.setTargetAtTime(peak * 0.75, time + 0.02, 0.08);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.025);
  sub.connect(subG);
  subG.connect(amp);
  saw.connect(filter);
  filter.connect(colour);
  colour.connect(amp);
  amp.connect(s.input);
  const stop = time + duration + 0.2;
  for (const o of [sub, saw]) {
    s.track(o);
    o.start(time);
    o.stop(stop);
  }
}

/* -------------------------------------------------------------------------
 * Build snare roll
 * ----------------------------------------------------------------------- */

/**
 * Velocity of the build roll at this step (0 = no hit). Over the last four bars
 * of a build: quarters, then eighths, then sixteenths, rising in level. The
 * regular snare fill doubles the last half bar.
 */
export function houseRoll(section: SectionType, barsLeft: number, step: number): number {
  if (section !== 'build' && section !== 'build2') return 0;
  if (barsLeft > 4) return 0;
  const along = (4 - barsLeft + step / 16) / 4; // 0..1 across the roll
  const vel = 0.1 + Math.pow(along, 1.4) * 0.8; // about 18 dB of crescendo
  if (barsLeft === 4) return step % 4 === 0 ? vel : 0;
  if (barsLeft === 3) return step % 2 === 0 ? vel : 0;
  return vel * (step % 2 === 0 ? 1 : 0.8);
}

/* -------------------------------------------------------------------------
 * Top hat: the 16th-note sizzle over the grid
 * ----------------------------------------------------------------------- */

/** Velocity of the top hat at this step in the groove drum tiers (2 to 4); 0 = rest. */
export function houseTop(tier: number, step: number): number {
  if (tier < 2 || step % 4 === 2) return 0; // the open hat owns the offbeat
  const v = step % 4 === 0 ? 0.42 : step % 4 === 3 ? 0.7 : 0.55;
  return v * (tier >= 4 ? 1 : tier === 3 ? 0.85 : 0.6);
}

/** Very short, very bright noise tick (above 7.5 kHz) that adds shimmer without weight. */
export function playHouseTop(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, pan = 0): void {
  if (level <= 0.01) return;
  const s = noteSink(ctx, out, pan);
  const src = ctx.createBufferSource();
  src.buffer = buffers.white;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7500;
  hp.Q.value = 0.9;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.75 * level, time + 0.001);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.032);
  src.connect(hp);
  hp.connect(amp);
  amp.connect(s.input);
  s.track(src);
  // Offset from the time itself, so a render is repeatable.
  src.start(time, (time * 7.13) % Math.max(0.01, buffers.white.duration - 0.1));
  src.stop(time + 0.05);
}
