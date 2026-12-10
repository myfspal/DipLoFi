/**
 * Synthwave ("Night Cable '84") station voices.
 *
 * Everything here is procedural and only used by the synthwave station:
 *  - a gated-reverb snare: tuned body + crack + a flat, dense, stereo "room" block that is cut
 *    hard after a tempo-synced hold (the reverb itself is gated, not just the dry hit);
 *  - a vintage-polysynth chorus pad: detuned saws through one slow low-pass, then a stereo
 *    modulated-delay (BBD-style) chorus, L and R swept in opposite directions;
 *  - two leads: a wide detuned saw lead (with short glides) and a polysynth brass with a swelling filter;
 *  - electronic toms: pitch-swept "pew" drums with the same gated envelope, for fills and peak pickups;
 *  - a drum grid: rock backbeat in the grooves and builds, four-on-the-floor drive at the peaks.
 */
import type { DrumGrid } from '../styles';
import type { NoiseBuffers, SampleBank } from '../instruments';
import { midiToFreq } from '../theory';

type Ctx = BaseAudioContext;

/** Disconnects `sink` once every source registered with it has ended (keeps long sessions light). */
function lifetime(...sinks: AudioNode[]): (s: AudioScheduledSourceNode) => void {
  let pending = 0;
  return (s) => {
    pending++;
    s.onended = () => {
      if (--pending === 0) for (const n of sinks) n.disconnect();
    };
  };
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

function noise(ctx: Ctx, buffer: AudioBuffer, time: number, seconds: number, reg: (s: AudioScheduledSourceNode) => void): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  reg(src);
  src.start(time, Math.random() * Math.max(0, buffer.duration - seconds - 0.1));
  src.stop(time + seconds + 0.05);
  return src;
}

/* -------------------------------------------------------------------------
 * DRUMS
 * ----------------------------------------------------------------------- */

/** Current sixteenth length, set by the sequencer each step (the gate times follow the tempo). */
let neonSix = 0.144;
export function setNeonSixteenth(six: number): void {
  neonSix = six;
}

/**
 * Gated-reverb snare. The gate holds for a little over an eighth note so the burst ends
 * before the next beat at any tempo.
 */
export function playNeonSnare(
  ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number, six = neonSix
): void {
  if (level <= 0.01) return;
  const sink = ctx.createGain();
  sink.connect(out);
  // A touch of the station's hall behind it so it sits in the same space as the pads.
  const send = ctx.createGain();
  send.gain.value = 0.08;
  send.connect(wet);
  const reg = lifetime(sink, send);
  const hold = Math.max(0.24, Math.min(0.4, six * 2.3));

  // Tuned shell: two triangles, fat ~190 Hz fundamental plus an upper mode.
  for (const [f0, f1, g, d] of [[250, 188, 0.5, 0.15], [360, 330, 0.2, 0.08]] as const) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, time);
    o.frequency.exponentialRampToValueAtTime(f1, time + 0.045);
    const a = ctx.createGain();
    a.gain.setValueAtTime(g * level, time);
    a.gain.exponentialRampToValueAtTime(0.0001, time + d);
    o.connect(a);
    a.connect(sink);
    reg(o);
    o.start(time);
    o.stop(time + d + 0.03);
  }

  // Crack: bright noise snap.
  const crack = noise(ctx, buffers.white, time, 0.14, reg);
  const cHp = filt(ctx, 'highpass', 1700);
  const cLp = filt(ctx, 'lowpass', 9500);
  const cA = ctx.createGain();
  cA.gain.setValueAtTime(0.0001, time);
  cA.gain.linearRampToValueAtTime(0.42 * level, time + 0.002);
  cA.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
  crack.connect(cHp);
  cHp.connect(cLp);
  cLp.connect(cA);
  cA.connect(sink);

  // The gated room: two decorrelated noise streams (L/R), darker than the crack,
  // swelling in over ~15 ms, holding nearly flat, then slammed shut.
  const merge = ctx.createChannelMerger(2);
  for (let ch = 0; ch < 2; ch++) noise(ctx, buffers.white, time, hold + 0.06, reg).connect(merge, 0, ch);
  const rHp = filt(ctx, 'highpass', 420);
  const rLp = filt(ctx, 'lowpass', 7600);
  const rA = ctx.createGain();
  rA.gain.setValueAtTime(0.0001, time);
  rA.gain.linearRampToValueAtTime(0.46 * level, time + 0.016);
  rA.gain.linearRampToValueAtTime(0.36 * level, time + hold);
  rA.gain.setTargetAtTime(0.0001, time + hold, 0.007);
  merge.connect(rHp);
  rHp.connect(rLp);
  rLp.connect(rA);
  rA.connect(sink);

  cA.connect(send);
  rA.connect(send);
}

/** One electronic tom: pitch-swept sine/triangle, a short noise stick, a flat gated body. */
function neonTom(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, f: number, level: number, pan: number): void {
  const sink = ctx.createStereoPanner();
  sink.pan.value = pan;
  sink.connect(out);
  const send = ctx.createGain();
  send.gain.value = 0.08;
  send.connect(wet);
  const reg = lifetime(sink, send);
  const hold = Math.max(0.12, Math.min(0.22, neonSix * 1.3));
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.62 * level, time + 0.003);
  amp.gain.exponentialRampToValueAtTime(0.3 * level, time + hold);
  amp.gain.setTargetAtTime(0.0001, time + hold, 0.012);
  amp.connect(sink);
  amp.connect(send);
  for (const [wave, mult, g] of [['sine', 1, 1], ['triangle', 1.5, 0.22]] as const) {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f * mult * 2.1, time);
    o.frequency.exponentialRampToValueAtTime(f * mult, time + 0.07);
    o.frequency.exponentialRampToValueAtTime(f * mult * 0.82, time + hold);
    const a = ctx.createGain();
    a.gain.value = g;
    o.connect(a);
    a.connect(amp);
    reg(o);
    o.start(time);
    o.stop(time + hold + 0.08);
  }
  const n = noise(ctx, buffers.white, time, 0.05, reg);
  const bp = filt(ctx, 'bandpass', 2400, 0.8);
  const na = ctx.createGain();
  na.gain.setValueAtTime(0.32 * level, time);
  na.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
  n.connect(bp);
  bp.connect(na);
  na.connect(sink);
}

const FILL_TOMS: Record<number, [number, number]> = { 10: [262, 0.62], 11: [233, 0.66], 12: [196, 0.72], 13: [165, 0.78], 14: [139, 0.86], 15: [110, 0.95] };
const PICKUP_TOMS: Record<number, [number, number]> = { 10: [220, 0.5], 12: [165, 0.56], 14: [123, 0.64] };

/**
 * Tom part, called every sixteenth: a descending six-hit roll in fill bars and, at the peaks
 * (tier 4), a three-tom pickup into every other bar.
 */
export function playNeonToms(
  ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number,
  step: number, tier: number, bar: number, fillBar: boolean, dyn: number
): void {
  const hit = fillBar && tier >= 2 ? FILL_TOMS[step] : tier === 4 && bar % 2 === 1 ? PICKUP_TOMS[step] : undefined;
  if (hit) neonTom(ctx, out, wet, buffers, time, hit[0], hit[1] * dyn, (step - 12.5) * 0.16);
}

/**
 * Drum grid. Tier 1 (intro, breakdown, outro): 8th hats. Tier 2 (low drum/energy settings):
 * a plain rock backbeat. Tier 3 (grooves, builds at default settings): the rock backbeat with
 * kick pickups and 16th hats that leave the snare beats clear. Tier 4 (peaks): four-on-the-floor
 * drive with a clap doubling the snare and open hats on the offbeats; toms come from playNeonToms.
 */
export const NEON_GRID: DrumGrid = [
  { h: 'x.o.x.o.x.o.x.o.' },
  { k: ['X.......X.......', 'X.......X.....x.'], s: '....X.......X...', h: 'x.o.x.o.x.o.x.o.' },
  {
    k: ['X.......X.x.....', 'X.x.....X.....x.'], s: ['....X.......X...', '....X.......X..-'],
    h: 'xoxo.oxoxoxo.oxo', o: ['................', '..............o.'],
  },
  {
    k: 'X...X...X...X...', s: '....X.......X...', c: '....x.......x...', h: 'xoxo.oxoxoxo.oxo',
    o: '..o...o...o...o.',
  },
];

/* -------------------------------------------------------------------------
 * PAD
 * ----------------------------------------------------------------------- */

/** Vintage-polysynth pad: detuned saws, one slow low-pass, stereo BBD-style chorus (two swept short delays). */
export function playNeonPad(
  ctx: Ctx, out: AudioNode, bank: SampleBank, voicing: number[], time: number, duration: number, velocity: number,
  brightness = 0.5, attack = 0.3
): void {
  const sink = ctx.createGain();
  sink.connect(out);
  const reg = lifetime(sink);
  const release = 0.9;
  const atk = Math.min(attack, duration * 0.5);
  const stop = time + duration + release + 0.4;

  const lp = filt(ctx, 'lowpass', 1000, 1.1);
  const base = 800 + brightness * 3400;
  lp.frequency.setValueAtTime(base * 0.55, time);
  lp.frequency.exponentialRampToValueAtTime(base * 1.15, time + atk + Math.min(0.8, duration * 0.4));
  lp.frequency.exponentialRampToValueAtTime(base * 0.75, time + duration + release * 0.5);

  const amp = ctx.createGain();
  const peak = (0.42 / Math.sqrt(Math.max(1, voicing.length))) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + atk);
  amp.gain.setTargetAtTime(peak * 0.85, time + atk, 0.6);
  amp.gain.setTargetAtTime(0.0001, time + duration, release / 3);
  lp.connect(amp);

  for (const midi of voicing) {
    const { buffer, rate } = bank.ensemble('saw2', midi);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.003);
    src.connect(lp);
    reg(src);
    src.start(time, Math.random() * buffer.duration);
    src.stop(stop);
  }

  // Dry in the middle, two chorus taps hard left / right swept in opposite phase.
  const dry = ctx.createGain();
  dry.gain.value = 0.62;
  amp.connect(dry);
  dry.connect(sink);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.48 + Math.random() * 0.06;
  reg(lfo);
  for (const side of [-1, 1]) {
    const d = ctx.createDelay(0.03);
    d.delayTime.value = 0.0042;
    const depth = ctx.createGain();
    depth.gain.value = 0.0022 * side;
    lfo.connect(depth);
    depth.connect(d.delayTime);
    const g = ctx.createGain();
    g.gain.value = 0.62;
    const p = ctx.createStereoPanner();
    p.pan.value = 0.9 * side;
    amp.connect(d);
    d.connect(g);
    g.connect(p);
    p.connect(sink);
  }
  lfo.start(time);
  lfo.stop(stop);
}

/* -------------------------------------------------------------------------
 * LEADS
 * ----------------------------------------------------------------------- */

/** Delayed vibrato on detune, so every layer (sub-octave included) wobbles by the same ~10 cents. */
function vibrato(ctx: Ctx, oscs: OscillatorNode[], time: number, dur: number, stop: number, reg: (s: AudioScheduledSourceNode) => void): void {
  if (dur < 0.3) return;
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.3;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, time);
  depth.gain.setValueAtTime(0, time + Math.min(0.25, dur * 0.4));
  depth.gain.linearRampToValueAtTime(9.5, time + Math.min(0.7, dur * 0.8));
  vib.connect(depth);
  for (const o of oscs) depth.connect(o.detune);
  reg(vib);
  vib.start(time);
  vib.stop(stop);
}

/** Last saw-lead note per context, for glides between close, legato-ish notes. */
let lastLead: { ctx: Ctx; midi: number; start: number; end: number } | null = null;

/**
 * `brass` = 0: wide detuned saw lead (three saws spread L-C-R, a square an octave down).
 * `brass` = 1: polysynth brass — slower attack, a pitch scoop and a filter that swells open.
 */
export function playNeonLead(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number, brass: number, pan = 0
): void {
  const sink = ctx.createGain();
  sink.connect(out);
  const reg = lifetime(sink);
  const freq = midiToFreq(midi);
  const stop = time + duration + 0.45;
  const lp = filt(ctx, 'lowpass', 3000, brass ? 1.6 : 1.1);
  const top = brass ? 900 + 2600 * Math.min(1, velocity) : 4600;
  if (brass) {
    lp.frequency.setValueAtTime(380, time);
    lp.frequency.exponentialRampToValueAtTime(top, time + 0.1);
    lp.frequency.exponentialRampToValueAtTime(top * 0.62, time + 0.1 + Math.min(0.6, duration));
  } else {
    lp.frequency.setValueAtTime(top * 1.25, time);
    lp.frequency.exponentialRampToValueAtTime(top * 0.7, time + Math.max(0.1, duration));
  }

  // Saw lead: glide in from the previous note when it is close in time and pitch (portamento).
  let from = 0;
  if (!brass) {
    const prev = lastLead;
    if (prev && prev.ctx === ctx && time > prev.start + 0.03 && time - prev.end < 0.12 && Math.abs(prev.midi - midi) <= 7 && prev.midi !== midi) {
      from = midiToFreq(prev.midi) / freq;
    }
    if (!prev || prev.ctx !== ctx || time > prev.start + 0.03) lastLead = { ctx, midi, start: time, end: time + duration };
  }
  const oscs: OscillatorNode[] = [];
  const voices: Array<[OscillatorType, number, number, number, number]> = brass
    ? [['sawtooth', 1, -7, 0.42, -0.35], ['sawtooth', 1, 7, 0.42, 0.35], ['square', 0.5, 0, 0.18, 0]]
    : [['sawtooth', 1, -12, 0.34, -0.6], ['sawtooth', 1, 0, 0.34, 0], ['sawtooth', 1, 12, 0.34, 0.6], ['square', 0.5, 0, 0.2, 0]];
  for (const [wave, mult, cents, gain, p] of voices) {
    const o = ctx.createOscillator();
    o.type = wave;
    const f = freq * mult;
    if (brass) {
      o.frequency.setValueAtTime(f * 0.99, time);
      o.frequency.exponentialRampToValueAtTime(f, time + 0.06);
    } else if (from) {
      o.frequency.setValueAtTime(f * from, time);
      o.frequency.exponentialRampToValueAtTime(f, time + 0.07);
    } else {
      o.frequency.setValueAtTime(f, time);
    }
    o.detune.value = cents;
    const g = ctx.createGain();
    g.gain.value = gain;
    const sp = ctx.createStereoPanner();
    sp.pan.value = Math.max(-0.9, Math.min(0.9, p + pan * 0.5));
    o.connect(g);
    g.connect(sp);
    sp.connect(lp);
    oscs.push(o);
    reg(o);
  }
  vibrato(ctx, oscs, time, duration, stop, reg);

  const amp = ctx.createGain();
  const peak = 0.3 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + (brass ? 0.035 : 0.008));
  amp.gain.setTargetAtTime(peak * (brass ? 0.85 : 0.75), time + 0.05, 0.15);
  amp.gain.setTargetAtTime(0.0001, time + duration, brass ? 0.1 : 0.08);
  lp.connect(amp);
  amp.connect(sink);
  for (const o of oscs) {
    o.start(time);
    o.stop(stop);
  }
}
